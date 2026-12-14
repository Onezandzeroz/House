import { describe, expect, mock, test } from "bun:test";

import * as aggregator from "@/server/lib/price-aggregator";
import type {
  AggregatedPriceResult,
  AssetPriceDetail,
} from "@/server/lib/price-aggregator";
import type { TrustWithRelations } from "@/server/services/trust-service";

// Captured before the module is replaced below.
const { resolveAssetPrice } = aggregator;

function detail(
  source: AssetPriceDetail["source"],
  isFallback: boolean,
): AssetPriceDetail {
  return {
    source,
    isFallback,
    confidence: isFallback ? "fallback" : "high",
    divergenceBps: null,
    sources: isFallback ? [] : [source],
    sourceLabel: source,
  };
}

/** What the aggregator returns: prices for the reference universe only. */
const AGGREGATED: AggregatedPriceResult = {
  prices: { usdc: 1, xrp: 2.5 },
  details: {
    usdc: detail("coingecko", false),
    xrp: detail("coingecko", false),
  },
  source: "live",
  fetchedAt: new Date(),
  summary: {
    sourcesUsed: ["coingecko"],
    fallbackCount: 0,
    divergenceWarningCount: 0,
    totalAssets: 2,
  },
};

// The aggregator talks to the network; what is under test here only needs
// its answer.
mock.module("@/server/lib/price-aggregator", () => ({
  fetchAggregatedPrices: async () => AGGREGATED,
  resolveAssetPrice,
}));

const { buildAdvisoryInputFromTrust } = await import(
  "@/server/lib/trust-book"
);
const { createMarketService } = await import("@/server/services/market-service");

/** A trust holding 1,000 units of each asset, on one exchange account. */
function trustHolding(assetIds: string[]): TrustWithRelations {
  const now = new Date();
  const account = {
    id: "acct-1",
    bookId: "book-1",
    venue: "binance",
    kind: "cex",
    withdrawAllow: "[]",
    ref: "ref-1",
    keyScope: "read",
    active: true,
    createdAt: now,
    updatedAt: now,
  };
  const positions = assetIds.map((assetId, i) => ({
    id: `pos-${i + 1}`,
    bookId: "book-1",
    accountId: "acct-1",
    assetId,
    state: "free",
    quantity: "1000",
    source: "user-manual",
    confidence: "low",
    asOf: now,
    createdAt: now,
    updatedAt: now,
  }));
  return {
    id: "trust-1",
    mode: "observe",
    killedAt: null,
    books: [
      { id: "book-1", bookCurrency: "USDC", accounts: [account], positions },
    ],
  } as unknown as TrustWithRelations;
}

describe("buildAdvisoryInputFromTrust — pricing", () => {
  test("a held asset no price source covers gets no mark and no lot", async () => {
    // Regression: every position got a mark, $1.00 when no source had a
    // price, so the advisor never saw an unpriced holding.
    const input = await buildAdvisoryInputFromTrust(
      trustHolding(["xrp", "pepe"]),
    );

    expect(input).not.toBeNull();
    expect(Object.keys(input!.bookState.marks)).toEqual(["xrp"]);
    expect(input!.bookState.lots.map((l) => l.assetId)).toEqual(["xrp"]);
    // The position itself is still on the book.
    expect(input!.bookState.positions.map((p) => p.assetId)).toEqual([
      "xrp",
      "pepe",
    ]);
  });

  test("a priced asset takes the aggregated price, not the reference table", async () => {
    const input = await buildAdvisoryInputFromTrust(trustHolding(["xrp"]));

    // The reference table says 2.30.
    expect(input!.bookState.marks.xrp?.price).toBe("2.5");
    expect(input!.bookState.marks.xrp?.source).toBe("coingecko");
  });
});

describe("market service — an asset no price source covers", () => {
  test("getReferenceMark fails with no-price instead of inventing $1.00", async () => {
    const result = await createMarketService().getReferenceMark("pepe", "USDC");

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("no-price");
  });

  test("getExecutableMark does not size orders on a made-up price", async () => {
    const result = await createMarketService().getExecutableMark(
      "pepe",
      "binance",
      "USDC",
    );

    expect(result.ok).toBe(false);
  });

  test("a priced asset still gets its mark", async () => {
    const result = await createMarketService().getReferenceMark("XRP", "USDC");

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.price).toBe("2.50000000");
  });
});
