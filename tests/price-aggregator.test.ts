import { describe, expect, test } from "bun:test";

import {
  aggregatePrices,
  resolveAssetPrice,
  type PriceSourceReadings,
} from "@/server/lib/price-aggregator";
import type { LivePriceResult } from "@/server/lib/coingecko-client";
import type { CcxtTicker } from "@/server/lib/ccxt-client";
import type { FtsoPriceResult } from "@/server/lib/flare-ftso-client";
import type { FtsoPrices } from "@/server/lib/flare-mcp-client";
import { REFERENCE_PRICES } from "@/server/lib/reference-prices";

const NOW = new Date("2026-12-14T00:00:00.000Z");
const REFERENCE_ASSETS = Object.keys(REFERENCE_PRICES).length;

/** A CoinGecko answer with real prices for the assets given. */
function coingeckoLive(prices: Record<string, number>): LivePriceResult {
  return {
    prices: { ...REFERENCE_PRICES, ...prices },
    source: "live",
    fetchedAt: NOW,
  };
}

/** What the CoinGecko client answers when CoinGecko is down or rate-limited:
 *  every reference price, flagged as a fallback rather than left out. */
function coingeckoDown(): LivePriceResult {
  return { prices: { ...REFERENCE_PRICES }, source: "fallback", fetchedAt: NOW };
}

function ftso(prices: Record<string, number>): FtsoPriceResult {
  return {
    ok: true,
    fetchedAt: NOW,
    prices: Object.fromEntries(
      Object.entries(prices).map(([assetId, price]) => [
        assetId,
        { price, rawValue: BigInt(0), decimals: 0, timestamp: NOW },
      ]),
    ),
  };
}

/** The same oracle, read through Flare's MCP server. */
function mcp(prices: Record<string, number>): FtsoPrices {
  return { readings: prices, observedAt: null, noFeed: [] };
}

function ccxt(
  prices: Record<string, number>,
): Record<string, CcxtTicker | null> {
  return Object.fromEntries(
    Object.entries(prices).map(([assetId, price]) => [
      assetId,
      {
        assetId,
        price,
        bid: null,
        ask: null,
        quoteVolume: null,
        timestamp: null,
        exchange: "bybit",
        synthetic: false,
      },
    ]),
  );
}

const NOTHING_LIVE: PriceSourceReadings = {
  ftso: null,
  ftsoMcp: null,
  coingecko: null,
  ccxt: {},
};

describe("price aggregator — which source wins", () => {
  test("with every source answering, CoinGecko is primary and the others are cross-checks", () => {
    const result = aggregatePrices(
      {
        ftso: ftso({ btc: 83000 }),
        ftsoMcp: null,
        coingecko: coingeckoLive({ btc: 83100 }),
        ccxt: ccxt({ btc: 83050 }),
      },
      NOW,
    );

    expect(result.prices.btc).toBe(83100);
    expect(result.details.btc).toMatchObject({
      source: "coingecko",
      confidence: "high",
      isFallback: false,
      sources: ["ftso", "ccxt", "coingecko"],
    });
    // (83,100 - 83,000) / 83,000
    expect(result.details.btc?.divergenceBps).toBe(12);
    expect(result.source).toBe("live");
  });

  test("when CoinGecko is rate-limited, its reference prices do not outrank the real ones", () => {
    // Regression: the client answers with the reference table (BTC 60,000)
    // when rate-limited. The aggregator took that for a CoinGecko price and
    // preferred it over the exchange's 83,050 — labelled live, confidence
    // high — and NAV moved by a quarter.
    const result = aggregatePrices(
      {
        ftso: ftso({ btc: 83000 }),
        ftsoMcp: null,
        coingecko: coingeckoDown(),
        ccxt: ccxt({ btc: 83050 }),
      },
      NOW,
    );

    expect(result.prices.btc).toBe(83050);
    expect(result.details.btc).toMatchObject({
      source: "ccxt",
      confidence: "high",
      isFallback: false,
      sources: ["ftso", "ccxt"],
    });
  });

  test("with CoinGecko down and only FTSO answering, FTSO is used", () => {
    const result = aggregatePrices(
      { ftso: ftso({ btc: 83000 }), ftsoMcp: null, coingecko: coingeckoDown(), ccxt: {} },
      NOW,
    );

    expect(result.prices.btc).toBe(83000);
    expect(result.details.btc?.source).toBe("ftso");
  });

  test("with CoinGecko down and nothing else answering, the asset is honestly on a reference price", () => {
    const result = aggregatePrices(
      { ftso: null, ftsoMcp: null, coingecko: coingeckoDown(), ccxt: {} },
      NOW,
    );

    expect(result.prices.btc).toBe(REFERENCE_PRICES.btc);
    expect(result.details.btc).toMatchObject({
      source: "reference-prices-v0",
      confidence: "fallback",
      isFallback: true,
    });
    expect(result.source).toBe("fallback");
    expect(result.summary).toEqual({
      sourcesUsed: ["reference-prices-v0"],
      fallbackCount: REFERENCE_ASSETS,
      divergenceWarningCount: 0,
      totalAssets: REFERENCE_ASSETS,
    });
  });

  test("FLR takes the FTSO price as canonical", () => {
    const result = aggregatePrices(
      {
        ftso: ftso({ flr: 0.0042 }),
        ftsoMcp: null,
        coingecko: coingeckoLive({ flr: 0.02 }),
        ccxt: {},
      },
      NOW,
    );

    expect(result.prices.flr).toBe(0.0042);
    expect(result.details.flr?.source).toBe("ftso");
  });

  test("a synthetic stablecoin ticker is not a live price", () => {
    const synthetic = ccxt({ usdt: 1 });
    synthetic.usdt = { ...synthetic.usdt!, synthetic: true };

    const result = aggregatePrices(
      { ...NOTHING_LIVE, ccxt: synthetic },
      NOW,
    );

    expect(result.details.usdt).toMatchObject({
      source: "reference-prices-v0",
      isFallback: true,
    });
  });
});

describe("price aggregator — confidence", () => {
  test("sources disagreeing by more than 2% lower confidence and are counted", () => {
    const result = aggregatePrices(
      {
        ftso: ftso({ btc: 83000 }),
        ftsoMcp: null,
        coingecko: coingeckoLive({ btc: 85000 }),
        ccxt: {},
      },
      NOW,
    );

    // The primary (CoinGecko) still sets the price.
    expect(result.prices.btc).toBe(85000);
    expect(result.details.btc).toMatchObject({
      confidence: "low",
      isFallback: false,
      divergenceBps: 241,
    });
    expect(result.summary.divergenceWarningCount).toBe(1);
  });

  test("a disagreement between 0.5% and 2% is medium confidence", () => {
    const result = aggregatePrices(
      {
        ftso: ftso({ btc: 83000 }),
        ftsoMcp: null,
        // 60 bps apart.
        coingecko: coingeckoLive({ btc: 83500 }),
        ccxt: {},
      },
      NOW,
    );

    expect(result.details.btc?.divergenceBps).toBe(60);
    expect(result.details.btc?.confidence).toBe("medium");
    expect(result.summary.divergenceWarningCount).toBe(0);
  });

  test("with no source answering at all, every asset is a reference price", () => {
    const result = aggregatePrices(NOTHING_LIVE, NOW);

    expect(result.prices).toEqual(REFERENCE_PRICES);
    expect(result.source).toBe("fallback");
    expect(result.summary.fallbackCount).toBe(REFERENCE_ASSETS);
    expect(
      Object.values(result.details).every(
        (d) => d.isFallback && d.confidence === "fallback",
      ),
    ).toBe(true);
  });

  test("one live asset makes the run live, and the rest are still counted as fallbacks", () => {
    const result = aggregatePrices(
      { ...NOTHING_LIVE, ftso: ftso({ flr: 0.0042 }) },
      NOW,
    );

    expect(result.source).toBe("live");
    expect(result.summary.fallbackCount).toBe(REFERENCE_ASSETS - 1);
  });
});

describe("price aggregator — FTSO by two routes", () => {
  test("when the chain read is missing, the MCP reading stands in as FTSO", () => {
    // The chain read covers eight assets; the MCP server covers more
    // (aave here). Those get a live price instead of a reference one.
    const result = aggregatePrices(
      {
        ftso: null,
        ftsoMcp: mcp({ flr: 0.0042, btc: 83000, aave: 90 }),
        coingecko: coingeckoDown(),
        ccxt: {},
      },
      NOW,
    );

    expect(result.prices).toMatchObject({ flr: 0.0042, btc: 83000, aave: 90 });
    expect(result.details.flr).toMatchObject({
      source: "ftso",
      confidence: "high",
      sources: ["ftso"],
    });
    expect(result.details.aave).toMatchObject({ source: "ftso", isFallback: false });
  });

  test("FLR takes the FTSO price over CoinGecko's, whichever route it came by", () => {
    const result = aggregatePrices(
      {
        ftso: null,
        ftsoMcp: mcp({ flr: 0.0042 }),
        coingecko: coingeckoLive({ flr: 0.02 }),
        ccxt: {},
      },
      NOW,
    );

    expect(result.prices.flr).toBe(0.0042);
    expect(result.details.flr?.source).toBe("ftso");
  });

  test("when both routes answer, the chain read sets the price", () => {
    const result = aggregatePrices(
      {
        ftso: ftso({ flr: 0.0042, btc: 83000 }),
        ftsoMcp: mcp({ flr: 0.0041, btc: 82000 }),
        coingecko: coingeckoDown(),
        ccxt: {},
      },
      NOW,
    );

    expect(result.prices).toMatchObject({ flr: 0.0042, btc: 83000 });
    expect(result.details.flr?.source).toBe("ftso");
    expect(result.details.btc?.source).toBe("ftso");
  });

  test("when the two routes agree they are one source, and nothing else changes", () => {
    const result = aggregatePrices(
      {
        ftso: ftso({ btc: 83000 }),
        ftsoMcp: mcp({ btc: 83000 }),
        coingecko: coingeckoLive({ btc: 83100 }),
        ccxt: ccxt({ btc: 83050 }),
      },
      NOW,
    );

    // The same answer as with the chain read alone.
    expect(result.prices.btc).toBe(83100);
    expect(result.details.btc).toMatchObject({
      confidence: "high",
      divergenceBps: 12,
      sources: ["ftso", "ccxt", "coingecko"],
    });
  });

  test("a gap between the two routes lowers confidence like any other disagreement", () => {
    const medium = aggregatePrices(
      {
        ftso: ftso({ btc: 83000 }),
        // 96 bps apart.
        ftsoMcp: mcp({ btc: 83800 }),
        coingecko: coingeckoLive({ btc: 83050 }),
        ccxt: {},
      },
      NOW,
    );
    expect(medium.prices.btc).toBe(83050);
    expect(medium.details.btc).toMatchObject({
      confidence: "medium",
      divergenceBps: 96,
      sources: ["ftso", "coingecko"],
    });
    expect(medium.summary.divergenceWarningCount).toBe(0);

    const low = aggregatePrices(
      {
        ftso: ftso({ btc: 83000 }),
        ftsoMcp: mcp({ btc: 85000 }),
        coingecko: coingeckoLive({ btc: 83050 }),
        ccxt: {},
      },
      NOW,
    );
    expect(low.details.btc).toMatchObject({ confidence: "low", divergenceBps: 241 });
    expect(low.summary.divergenceWarningCount).toBe(1);
  });

  test("a failed MCP call leaves every price as it was", () => {
    const result = aggregatePrices(
      {
        ftso: ftso({ btc: 83000 }),
        ftsoMcp: null,
        coingecko: coingeckoLive({ btc: 83100 }),
        ccxt: ccxt({ btc: 83050 }),
      },
      NOW,
    );

    expect(result.prices.btc).toBe(83100);
    expect(result.details.btc).toMatchObject({
      confidence: "high",
      divergenceBps: 12,
      sources: ["ftso", "ccxt", "coingecko"],
    });
  });

  test("an MCP reading that is not a usable price is ignored", () => {
    const result = aggregatePrices(
      { ...NOTHING_LIVE, ftsoMcp: mcp({ btc: Number.NaN, flr: 0 }) },
      NOW,
    );

    expect(result.prices.btc).toBe(REFERENCE_PRICES.btc);
    expect(result.prices.flr).toBe(REFERENCE_PRICES.flr);
    expect(result.source).toBe("fallback");
  });

  test("the MCP reading cannot price an asset outside the reference table", () => {
    const result = aggregatePrices(
      { ...NOTHING_LIVE, ftsoMcp: mcp({ pepe: 1.5 }) },
      NOW,
    );

    expect(result.prices.pepe).toBeUndefined();
    expect(resolveAssetPrice("pepe", result)).toBeNull();
  });
});
