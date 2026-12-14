import { beforeEach, describe, expect, test } from "bun:test";

import {
  RiskCategory,
  categorizeAsset,
  clearCompositeCache,
  isCategorisedAsset,
  setCompositeCategory,
} from "@/server/domain/bankroll";

// categorizeAsset reads a module-level cache that the risk-scores API
// populates; start every test from the hardcoded table.
beforeEach(() => clearCompositeCache());

describe("categorizeAsset — the hardcoded table", () => {
  test("stablecoins and liquid staking receipts are dry powder", () => {
    for (const id of ["usdc", "usdt", "dai", "frax", "rlusd"]) {
      expect(categorizeAsset(id)).toBe(RiskCategory.Stable);
    }
    for (const id of ["steth", "reth", "cbeth"]) {
      expect(categorizeAsset(id)).toBe(RiskCategory.Stable);
    }
  });

  test("blue-chips are conservative", () => {
    for (const id of ["btc", "wbtc", "eth"]) {
      expect(categorizeAsset(id)).toBe(RiskCategory.Conservative);
    }
  });

  test("established L1/L2 and DeFi tokens are balanced", () => {
    for (const id of ["sol", "arb", "op", "avax", "uni", "aave", "ldo"]) {
      expect(categorizeAsset(id)).toBe(RiskCategory.Balanced);
    }
  });

  test("the XRPL-ecosystem default holdings are balanced, not aggressive", () => {
    for (const id of ["xrp", "xlm", "flr"]) {
      expect(categorizeAsset(id)).toBe(RiskCategory.Balanced);
    }
  });

  test("unknown assets default to aggressive — the owner must opt them down", () => {
    expect(categorizeAsset("pepe")).toBe(RiskCategory.Aggressive);
    expect(categorizeAsset("some-new-token")).toBe(RiskCategory.Aggressive);
  });

  test("lookup is case-insensitive", () => {
    expect(categorizeAsset("BTC")).toBe(RiskCategory.Conservative);
    expect(categorizeAsset("Xrp")).toBe(RiskCategory.Balanced);
  });
});

describe("categorizeAsset — the composite score cache", () => {
  test("a cached composite category overrides the table", () => {
    setCompositeCategory("FLR", RiskCategory.Aggressive);

    expect(categorizeAsset("flr")).toBe(RiskCategory.Aggressive);
  });

  test("clearing the cache restores the table", () => {
    setCompositeCategory("flr", RiskCategory.Aggressive);
    clearCompositeCache();

    expect(categorizeAsset("flr")).toBe(RiskCategory.Balanced);
  });
});

describe("isCategorisedAsset — whether a category is deliberate", () => {
  test("every asset in the table counts as categorised", () => {
    for (const id of ["usdc", "usdt", "rlusd", "steth", "btc", "wbtc", "eth", "sol", "xrp", "xlm", "flr"]) {
      expect(isCategorisedAsset(id)).toBe(true);
    }
  });

  test("an asset that falls through to the aggressive default is not", () => {
    expect(isCategorisedAsset("pepe")).toBe(false);
    expect(categorizeAsset("pepe")).toBe(RiskCategory.Aggressive);
    // DOGE has a reference price but no category, so it defaults too.
    expect(isCategorisedAsset("doge")).toBe(false);
    expect(categorizeAsset("doge")).toBe(RiskCategory.Aggressive);
  });

  test("a composite score makes an asset categorised until the cache is cleared", () => {
    setCompositeCategory("pepe", RiskCategory.Aggressive);

    expect(isCategorisedAsset("pepe")).toBe(true);

    clearCompositeCache();
    expect(isCategorisedAsset("pepe")).toBe(false);
  });

  test("object property names are not mistaken for assets", () => {
    expect(isCategorisedAsset("constructor")).toBe(false);
    expect(isCategorisedAsset("toString")).toBe(false);
  });
});
