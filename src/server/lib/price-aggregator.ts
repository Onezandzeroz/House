/**
 * price-aggregator.ts — the multi-source price orchestrator.
 *
 * House is non-custody and serves a family trust. Price accuracy matters
 * — a wrong NAV misleads the advisory engine and the trustee. So instead
 * of relying on a single source (CoinGecko-only, as v1 did), this module
 * orchestrates FOUR sources in priority order and surfaces per-asset
 * provenance + confidence so the UI can warn when data quality degrades.
 *
 * The four sources, in authority order per asset:
 *
 *   1. FTSO (on-chain oracle)     — canonical for FLR; cross-check for
 *      BTC/ETH/XRP/XLM/SOL/USDC/USDT. Free, censorship-resistant, no key.
 *      Read twice: straight off the chain, and through Flare's MCP server
 *      (flare-mcp-client.ts). The chain read is the one that counts; the
 *      other covers more assets when the chain read is missing, and is a
 *      cross-check when it is not.
 *   2. CCXT (exchange direct)     — executable bid/ask + quote volume.
 *      Used for the executable-mark path (slippage estimation) + as a
 *      cross-check on the reference price.
 *   3. CoinGecko (aggregator)     — cross-venue reference. The v1 primary;
 *      now one of several sources. Good for assets CCXT doesn't list.
 *   4. Reference prices (hardcoded) — last-resort fallback. Static values
 *      from October 2026. Clearly flagged as low-confidence.
 *
 * Per-asset resolution rule:
 *   - FLR: FTSO primary (canonical). If FTSO down → CoinGecko. If both
 *     down → reference.
 *   - BTC/ETH/XRP/XLM/SOL/USDC/USDT: CoinGecko primary (already working
 *     in v1). FTSO + CCXT run as cross-checks; if CoinGecko is down,
 *     fall to CCXT mid, then to reference.
 *   - RLUSD/stETH/other: CoinGecko primary. If down → reference.
 *   - Unknown custom assets: no price. The aggregator does not invent
 *     one — `resolveAssetPrice` returns null and callers leave the asset
 *     out of NAV and say so.
 *
 * Cross-check divergence detection:
 *   - When 2+ sources return a price for the same asset, the aggregator
 *     computes the max divergence in basis points. If > 200 bps (2%),
 *     a warning is surfaced — the trustee should investigate.
 *
 * Output shape:
 *   - `prices: Record<string, number>`  — backward-compatible with v1
 *     (callers that only need the number map keep working).
 *   - `source: "live" | "fallback"`     — backward-compatible binary flag.
 *   - `details: Record<string, AssetPriceDetail>` — new per-asset rich
 *     metadata (source, confidence, isFallback, divergenceBps, sources[]).
 *   - `summary: { sourcesUsed, fallbackCount, divergenceWarnings }` —
 *     new aggregate for the UI's data-quality badge.
 *
 * Cache: 60s TTL (same as v1). Dedup via pendingPromise. Never throws.
 */

import { REFERENCE_PRICES, referencePrice } from "./reference-prices";
import {
  fetchLivePrices as fetchCoingeckoPrices,
  type LivePriceResult,
} from "./coingecko-client";
import {
  fetchFtsoPrices,
  type FtsoPriceResult,
} from "./flare-ftso-client";
import { getFlareMcpClient, type FtsoPrices } from "./flare-mcp-client";
import { fetchTickers, type CcxtTicker } from "./ccxt-client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The tier that provided an asset's price. */
export type PriceSourceTier =
  | "ftso" // Flare on-chain oracle
  | "ccxt" // Exchange direct (Bybit/OKX/...)
  | "coingecko" // CoinGecko aggregator
  | "reference-fallback" // CoinGecko down, using reference
  | "reference-prices-v0" // Asset not on any live source
  | "unpriced"; // No source covers the asset. Never produced by the
  //              // aggregator itself — attached by callers via
  //              // `resolveAssetPrice` returning null.

/** Confidence classification for UI display. */
export type PriceConfidence =
  | "high" // Primary live source succeeded
  | "medium" // Cross-check divergence > 50 bps but < 200 bps
  | "low" // Cross-check divergence > 200 bps (warning)
  | "fallback"; // Using hardcoded reference prices

/** Per-asset price detail. */
export interface AssetPriceDetail {
  /** The primary source that provided the price. */
  source: PriceSourceTier;
  /** Confidence level. */
  confidence: PriceConfidence;
  /** True if this asset fell back to hardcoded reference prices. */
  isFallback: boolean;
  /** Max divergence (bps) between available sources. Undefined if only 1 source. */
  divergenceBps: number | null;
  /** All sources that returned a price for this asset (for the UI chip). */
  sources: PriceSourceTier[];
  /** Human-readable label for display. */
  sourceLabel: string;
}

/** Summary of the aggregation — for the data-quality badge. */
export interface PriceAggregationSummary {
  /** Which source tiers were used across all assets. */
  sourcesUsed: PriceSourceTier[];
  /** Count of assets using hardcoded reference fallback. */
  fallbackCount: number;
  /** Count of assets with cross-check divergence > 200 bps. */
  divergenceWarningCount: number;
  /** Total assets evaluated. */
  totalAssets: number;
}

/** Full result — backward-compatible with v1 LivePriceResult + new fields. */
export interface AggregatedPriceResult {
  /** Lowercase assetId → USD price. Backward-compatible with v1. */
  prices: Record<string, number>;
  /** "live" if any primary source succeeded; "fallback" if all down. */
  source: "live" | "fallback";
  /** When the aggregation happened (cache time). */
  fetchedAt: Date;
  /** NEW: per-asset rich metadata. */
  details: Record<string, AssetPriceDetail>;
  /** NEW: aggregate summary for the data-quality badge. */
  summary: PriceAggregationSummary;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Cache TTL — 60s, same as v1. */
const CACHE_TTL_MS = 60 * 1000;

/** Divergence threshold (bps) for "low" confidence + UI warning. */
const DIVERGENCE_WARN_BPS = 200; // 2%

/** Divergence threshold (bps) for "medium" confidence. */
const DIVERGENCE_MEDIUM_BPS = 50; // 0.5%

// ---------------------------------------------------------------------------
// Source labels — human-readable for the UI.
// ---------------------------------------------------------------------------

const SOURCE_LABELS: Record<PriceSourceTier, string> = {
  ftso: "Flare FTSO",
  ccxt: "Exchange live",
  coingecko: "CoinGecko",
  "reference-fallback": "Reference (live down)",
  "reference-prices-v0": "Reference price",
  unpriced: "No price source",
};

// ---------------------------------------------------------------------------
// Cache + dedup state
// ---------------------------------------------------------------------------

let cachedResult: AggregatedPriceResult | null = null;
let cacheExpiry = 0;
let pendingPromise: Promise<AggregatedPriceResult> | null = null;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Fetch aggregated prices from all available sources.
 *
 * Cache strategy: 60s TTL. Concurrent callers share one fetch via
 * `pendingPromise`. Never throws — on total failure, returns reference
 * prices with `source: "fallback"`.
 *
 * @returns AggregatedPriceResult with the price map + per-asset details + summary.
 */
export async function fetchAggregatedPrices(): Promise<AggregatedPriceResult> {
  const now = Date.now();
  if (cachedResult && now < cacheExpiry) {
    return cachedResult;
  }
  if (pendingPromise) {
    return pendingPromise;
  }
  pendingPromise = doAggregate().finally(() => {
    pendingPromise = null;
  });
  return pendingPromise;
}

/** The mark for one asset the trust actually holds, and where it came from. */
export interface ResolvedPrice {
  /** Unit price in USD (book currency). Always finite and > 0. */
  price: number;
  /** Provenance: which tier, how confident, whether it is a reference value. */
  detail: AssetPriceDetail;
}

/**
 * Resolve the mark for a held asset from an aggregated result.
 *
 * Returns null when no source covers the asset. That is a real answer,
 * not a gap to paper over: a position without a price is worth an
 * unknown amount, so callers leave it out of NAV and report it as
 * unpriced (`priceSource: "unpriced"`). It used to be marked at $1.00
 * per unit, which turned any quantity into a confident-looking number.
 *
 * Every server code path that values a position goes through here. Keep
 * it that way rather than reading `prices[key]` directly, so "unpriced"
 * cannot quietly become a price again.
 */
export function resolveAssetPrice(
  assetId: string,
  aggregated: AggregatedPriceResult,
): ResolvedPrice | null {
  const key = assetId.toLowerCase();
  const price = aggregated.prices[key];
  const detail = aggregated.details[key];
  if (
    typeof price !== "number" ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !detail
  ) {
    return null;
  }
  return { price, detail };
}

/** What each source answered for one aggregation. */
export interface PriceSourceReadings {
  /** The Flare FTSO batched read straight off the chain, or null if it threw. */
  ftso: FtsoPriceResult | null;
  /** The same oracle through Flare's MCP server, or null if that call
   *  failed. A second route to source 1, not a fifth source. */
  ftsoMcp: FtsoPrices | null;
  /** The CoinGecko client's answer, or null if it threw. Its `source`
   *  says whether the prices are CoinGecko's or the reference table —
   *  see `aggregatePrices`. */
  coingecko: LivePriceResult | null;
  /** Exchange tickers by lowercase assetId; a failed asset is null. */
  ccxt: Record<string, CcxtTicker | null>;
}

/**
 * Internal aggregation implementation: fetch the sources, pick the
 * prices, cache the result for the TTL.
 */
async function doAggregate(): Promise<AggregatedPriceResult> {
  // Fetch the sources in parallel. Each is independently cached +
  // never-throws, so one failing doesn't block the others.
  const [ftso, ftsoMcp, coingecko, ccxt] = await Promise.all([
    fetchFtsoPrices().catch(() => null),
    getFlareMcpClient()
      .getPrices(Object.keys(REFERENCE_PRICES))
      .then((mcp) => (mcp.ok ? mcp.value : null))
      .catch(() => null),
    fetchCoingeckoPrices().catch(() => null),
    fetchTickers(Object.keys(REFERENCE_PRICES)).catch(() => ({})),
  ]);

  const result = aggregatePrices({ ftso, ftsoMcp, coingecko, ccxt });
  cachedResult = result;
  cacheExpiry = Date.now() + CACHE_TTL_MS;
  return result;
}

/** A reading a source gave, if it is a price at all. */
function usablePrice(price: number | undefined): number | null {
  return typeof price === "number" && Number.isFinite(price) && price > 0 ? price : null;
}

/**
 * Pick each asset's price from what the sources answered. Pure — the
 * cache and the network live in `doAggregate`; the rules live here.
 *
 * One thing to know about the CoinGecko client: it never fails. When
 * CoinGecko is down or rate-limited it answers with the reference table
 * and `source: "fallback"`. Taken at face value those values outranked
 * real FTSO and CCXT prices (CoinGecko is preferred), so a rate-limited
 * minute showed October's reference prices as live "coingecko" marks and
 * moved the demo NAV by a quarter. They are ignored unless `source` is
 * "live".
 *
 * FTSO arrives by two routes and is still one source. The chain read
 * sets the price whenever it has one. The MCP reading takes its place
 * when it does not — that is how assets the chain read does not cover
 * get a live price — and when both are there they cross-check each
 * other like any two sources: a material gap between them lowers the
 * confidence. Neither route can price an asset the oracle has no feed
 * for.
 */
export function aggregatePrices(
  readings: PriceSourceReadings,
  fetchedAt: Date = new Date(),
): AggregatedPriceResult {
  const coingeckoLive =
    readings.coingecko?.source === "live" ? readings.coingecko : null;

  // Build the per-asset result.
  const prices: Record<string, number> = {};
  const details: Record<string, AssetPriceDetail> = {};
  const sourcesUsedSet = new Set<PriceSourceTier>();
  let fallbackCount = 0;
  let divergenceWarningCount = 0;
  const totalAssets = Object.keys(REFERENCE_PRICES).length;

  for (const assetId of Object.keys(REFERENCE_PRICES)) {
    const ref = referencePrice(assetId);
    // The same oracle, read two ways. The chain read is the one that
    // counts; the MCP reading stands in when it is missing.
    const chainEntry = readings.ftso?.ok ? readings.ftso.prices[assetId] : null;
    const chainPrice = usablePrice(chainEntry?.price);
    const mcpPrice = usablePrice(readings.ftsoMcp?.readings[assetId]);
    const ftsoPrice = chainPrice ?? mcpPrice;

    const coingeckoPrice = coingeckoLive?.prices[assetId];
    const ccxtTicker = readings.ccxt?.[assetId] ?? null;

    // Collect all available prices for this asset (for cross-check).
    const available: Array<{ source: PriceSourceTier; price: number }> = [];
    if (chainPrice !== null) {
      available.push({ source: "ftso", price: chainPrice });
    }
    // The second route only counts as a second opinion when it differs.
    if (mcpPrice !== null && mcpPrice !== chainPrice) {
      available.push({ source: "ftso", price: mcpPrice });
    }
    if (
      ccxtTicker &&
      !ccxtTicker.synthetic &&
      typeof ccxtTicker.price === "number" &&
      ccxtTicker.price > 0
    ) {
      available.push({ source: "ccxt", price: ccxtTicker.price });
    }
    if (
      typeof coingeckoPrice === "number" &&
      Number.isFinite(coingeckoPrice) &&
      coingeckoPrice > 0
    ) {
      available.push({ source: "coingecko", price: coingeckoPrice });
    }

    // Pick the primary source.
    let primaryPrice: number;
    let primarySource: PriceSourceTier;

    if (assetId === "flr" && ftsoPrice !== null) {
      // FLR: FTSO is canonical, by whichever route it arrived.
      primaryPrice = ftsoPrice;
      primarySource = "ftso";
    } else if (available.length > 0) {
      // Other assets: prefer CoinGecko (cross-venue aggregate), then CCXT,
      // then FTSO (for non-FLR assets where CoinGecko is down).
      const coingeckoAvail = available.find((a) => a.source === "coingecko");
      const ccxtAvail = available.find((a) => a.source === "ccxt");
      const ftsoAvail = available.find((a) => a.source === "ftso");
      const chosen = coingeckoAvail ?? ccxtAvail ?? ftsoAvail!;
      primaryPrice = chosen.price;
      primarySource = chosen.source;
    } else if (ref.price !== null) {
      // No live source — use reference price. The loop walks the
      // reference table, so the lookup cannot come back empty.
      primaryPrice = ref.price;
      primarySource = "reference-prices-v0";
    } else {
      continue;
    }

    // Compute divergence (max bps between any two available sources).
    let divergenceBps: number | null = null;
    if (available.length >= 2) {
      const sortedPrices = available.map((a) => a.price).sort((a, b) => a - b);
      const min = sortedPrices[0];
      const max = sortedPrices[sortedPrices.length - 1];
      if (min > 0) {
        divergenceBps = Math.round(((max - min) / min) * 10000);
      }
    }

    // Classify confidence.
    let confidence: PriceConfidence;
    let isFallback: boolean;
    if (
      primarySource === "reference-prices-v0" ||
      primarySource === "reference-fallback"
    ) {
      confidence = "fallback";
      isFallback = true;
      fallbackCount++;
    } else if (divergenceBps !== null && divergenceBps >= DIVERGENCE_WARN_BPS) {
      confidence = "low";
      isFallback = false;
      divergenceWarningCount++;
    } else if (divergenceBps !== null && divergenceBps >= DIVERGENCE_MEDIUM_BPS) {
      confidence = "medium";
      isFallback = false;
    } else {
      confidence = "high";
      isFallback = false;
    }

    prices[assetId] = primaryPrice;
    sourcesUsedSet.add(primarySource);
    details[assetId] = {
      source: primarySource,
      confidence,
      isFallback,
      divergenceBps,
      sources: [...new Set(available.map((a) => a.source))],
      sourceLabel: SOURCE_LABELS[primarySource],
    };
  }

  // Root-level "live" vs "fallback": "fallback" only if ALL assets are on
  // reference prices (total failure). Even one live source = "live".
  const anyLive = Array.from(sourcesUsedSet).some(
    (s) => s === "ftso" || s === "ccxt" || s === "coingecko",
  );

  const result: AggregatedPriceResult = {
    prices,
    source: anyLive ? "live" : "fallback",
    fetchedAt,
    details,
    summary: {
      sourcesUsed: Array.from(sourcesUsedSet),
      fallbackCount,
      divergenceWarningCount,
      totalAssets,
    },
  };
  return result;
}

// ---------------------------------------------------------------------------
// Diagnostics + cache invalidation
// ---------------------------------------------------------------------------

/** Invalidate the aggregator cache. Forces a fresh fetch on next call. */
export function invalidateAggregatedCache(): void {
  cachedResult = null;
  cacheExpiry = 0;
}

/**
 * Get the current cache state for diagnostics. Returns null if no cache.
 */
export function getAggregatedCacheState(): {
  source: "live" | "fallback";
  fetchedAt: Date;
  expiresAt: Date;
  isExpired: boolean;
  fallbackCount: number;
  divergenceWarningCount: number;
} | null {
  if (!cachedResult) return null;
  return {
    source: cachedResult.source,
    fetchedAt: cachedResult.fetchedAt,
    expiresAt: new Date(cacheExpiry),
    isExpired: Date.now() >= cacheExpiry,
    fallbackCount: cachedResult.summary.fallbackCount,
    divergenceWarningCount: cachedResult.summary.divergenceWarningCount,
  };
}

/**
 * Get the detail for a specific asset. Returns null if no cache or asset
 * not in the detail map.
 *
 * Used by the UI to render per-asset source chips.
 */
export function getAssetPriceDetail(
  assetId: string,
): AssetPriceDetail | null {
  if (!cachedResult) return null;
  return cachedResult.details[assetId.toLowerCase()] ?? null;
}
