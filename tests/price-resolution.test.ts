import { describe, expect, test } from "bun:test";

import {
  REFERENCE_PRICES,
  referencePrice,
} from "@/server/lib/reference-prices";
import {
  resolveAssetPrice,
  type AggregatedPriceResult,
  type AssetPriceDetail,
} from "@/server/lib/price-aggregator";

/** An aggregated result in the shape the trust service receives it. */
function aggregated(
  prices: Record<string, number>,
  details: Record<string, AssetPriceDetail> = {},
): AggregatedPriceResult {
  return {
    prices,
    source: "live",
    fetchedAt: new Date(),
    details,
    summary: {
      sourcesUsed: [],
      fallbackCount: 0,
      divergenceWarningCount: 0,
      totalAssets: 0,
    },
  };
}

const LIVE: AssetPriceDetail = {
  source: "coingecko",
  confidence: "high",
  isFallback: false,
  divergenceBps: null,
  sources: ["coingecko"],
  sourceLabel: "CoinGecko",
};

const REFERENCE: AssetPriceDetail = {
  source: "reference-prices-v0",
  confidence: "fallback",
  isFallback: true,
  divergenceBps: null,
  sources: [],
  sourceLabel: "Reference price",
};

describe("referencePrice — the hardcoded table", () => {
  test("assets in the table have a price", () => {
    expect(referencePrice("btc")).toEqual({
      price: 60000,
      known: true,
      source: "reference-prices-v0",
    });
    // Lookup is case-insensitive.
    expect(referencePrice("XRP").price).toBe(2.3);
  });

  test("an asset outside the table has no price — not $1.00", () => {
    // Regression: this returned 1.0 with a `known: false` flag that every
    // caller dropped, so unknown holdings were valued at $1.00 a unit.
    expect(referencePrice("pepe")).toEqual({
      price: null,
      known: false,
      source: "unpriced",
    });
  });

  test("every entry in the table is a usable price", () => {
    for (const price of Object.values(REFERENCE_PRICES)) {
      expect(Number.isFinite(price)).toBe(true);
      expect(price).toBeGreaterThan(0);
    }
  });

  test("object property names are not mistaken for assets", () => {
    expect(referencePrice("constructor").price).toBeNull();
    expect(referencePrice("toString").price).toBeNull();
  });
});

describe("resolveAssetPrice — the mark for a held asset", () => {
  test("uses the aggregated price, with its provenance", () => {
    const mark = resolveAssetPrice(
      "BTC",
      aggregated({ btc: 83308.24 }, { btc: LIVE }),
    );

    expect(mark).toEqual({ price: 83308.24, detail: LIVE });
  });

  test("keeps reference-price provenance when no live source answered", () => {
    const mark = resolveAssetPrice(
      "rlusd",
      aggregated({ rlusd: 1 }, { rlusd: REFERENCE }),
    );

    expect(mark?.detail.isFallback).toBe(true);
  });

  test("an asset no source covers resolves to null", () => {
    // Regression: 1,000,000 PEPE was marked at $1.00 a unit — a
    // $1,000,000 position — because the fallback price flowed through.
    expect(resolveAssetPrice("pepe", aggregated({ btc: 60000 }))).toBeNull();
  });

  test.each([
    ["zero", 0],
    ["negative", -1],
    ["not a number", Number.NaN],
    ["infinite", Number.POSITIVE_INFINITY],
  ])("a price that is %s is not a price", (_label, price) => {
    expect(resolveAssetPrice("btc", aggregated({ btc: price }))).toBeNull();
  });

  test("a price without provenance is not trusted", () => {
    expect(resolveAssetPrice("btc", aggregated({ btc: 60000 }))).toBeNull();
  });
});
