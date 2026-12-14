import { beforeEach, describe, expect, test } from "bun:test";

import { DryPowderStatus } from "@/server/domain/advisory";
import { clearCompositeCache } from "@/server/domain/bankroll";
import { MarketRegime } from "@/server/domain/regime";
import { createAdvisor, type AdvisorInput } from "@/server/services/advisor";

import {
  DEFAULT_PRINCIPLES,
  makeBookState,
  makeMandate,
  makeRegime,
} from "./fixtures";

// The advisor groups assets through categorizeAsset, which reads a
// module-level cache; start every test from the hardcoded table.
beforeEach(() => clearCompositeCache());

/** A book of `stable` units of USDC and the rest in BTC, so NAV is 100. */
function twoAssetBook(stableUnits: number) {
  return makeBookState([
    { assetId: "usdc", quantity: String(stableUnits), price: "1" },
    {
      assetId: "btc",
      quantity: String((100 - stableUnits) / 50000),
      price: "50000",
    },
  ]);
}

function advise(input: Partial<AdvisorInput> = {}) {
  const bookState = input.bookState ?? twoAssetBook(60);
  return createAdvisor().advise({
    bookState,
    mandate: makeMandate(),
    regime: makeRegime(MarketRegime.Ranging),
    principles: DEFAULT_PRINCIPLES,
    ...input,
  });
}

describe("advisor — net asset value", () => {
  test("NAV is the sum of quantity × mark price", () => {
    const opinion = advise({
      bookState: makeBookState([
        { assetId: "usdc", quantity: "75000", price: "1" },
        { assetId: "btc", quantity: "1.2", price: "50000" },
        { assetId: "xrp", quantity: "10000", price: "0.5" },
      ]),
    });

    // 75,000 + 60,000 + 5,000
    expect(opinion.nav).toBe("140000.00");
  });

  test("a zero-NAV book is still a valid opinion", () => {
    const opinion = advise({ bookState: makeBookState([]) });

    expect(opinion.nav).toBe("0.00");
    expect(opinion.dryPowderStatus).toBe(DryPowderStatus.Critical);
    expect(opinion.allocationAdvice).toEqual([]);
  });
});

describe("advisor — dry powder discipline", () => {
  test.each([
    [62, DryPowderStatus.AboveTarget],
    [35, DryPowderStatus.AtTarget],
    [32, DryPowderStatus.AboveFloor],
    [25, DryPowderStatus.BelowFloor],
    [15, DryPowderStatus.Critical],
  ] as const)(
    "%d%% in stables is classified as %s",
    (stableUnits, expected) => {
      const opinion = advise({ bookState: twoAssetBook(stableUnits) });

      expect(opinion.dryPowderBps).toBe(stableUnits * 100);
      expect(opinion.dryPowderStatus).toBe(expected);
    },
  );

  test("below the 30% floor raises a warning", () => {
    const opinion = advise({ bookState: twoAssetBook(25) });
    const codes = opinion.warnings.map((w) => w.code);

    expect(codes).toContain("dry-powder-floor");
  });

  test("below the 20% critical line raises a critical warning that calls for de-risking", () => {
    const opinion = advise({ bookState: twoAssetBook(15) });
    const warning = opinion.warnings.find((w) => w.code === "dry-powder-critical");

    expect(warning?.severity).toBe("critical");
    expect(warning?.remediation).toMatch(/stables/);
  });
});

describe("advisor — allocation advice", () => {
  test("an asset outside the mandate universe gets an exit, not a hold", () => {
    const opinion = advise({
      bookState: makeBookState([
        { assetId: "usdc", quantity: "90", price: "1" },
        { assetId: "pepe", quantity: "1000", price: "0.01" },
      ]),
    });

    const pepe = opinion.allocationAdvice.find((a) => a.assetId === "pepe");
    expect(pepe?.action).toBe("exit");
    expect(pepe?.deltaBps).toBe(-1000);
    expect(pepe?.notionalChange).toBe("-10.00");
  });

  test("an asset more than 500 bps under its sleeve target gets an add, capped at the max single bet", () => {
    // Bull regime targets 40% in the conservative sleeve; BTC is at 20%.
    const opinion = advise({
      bookState: twoAssetBook(80),
      regime: makeRegime(MarketRegime.Bull),
    });

    const btc = opinion.allocationAdvice.find((a) => a.assetId === "btc");
    expect(btc?.action).toBe("add");
    // The gap is 2000 bps, but a single bet is capped at 1000 bps (10% of NAV).
    expect(btc?.deltaBps).toBe(1000);
    expect(btc?.notionalChange).toBe("+10.00");
  });

  test("a book already sitting on its sleeve targets is a clean hold", () => {
    // Bull posture: 30% stable, 40% conservative, 20% balanced, 10% aggressive.
    // One holding per sleeve, each exactly on target.
    const opinion = advise({
      bookState: makeBookState([
        { assetId: "usdc", quantity: "30", price: "1" },
        { assetId: "btc", quantity: "0.0008", price: "50000" },
        { assetId: "sol", quantity: "0.2", price: "100" },
        { assetId: "doge", quantity: "100", price: "0.10" },
      ]),
      mandate: makeMandate({
        universe: ["usdc", "btc", "sol", "doge"],
      }),
      regime: makeRegime(MarketRegime.Bull),
    });

    expect(opinion.allocationAdvice).toHaveLength(4);
    for (const advice of opinion.allocationAdvice) {
      expect(advice.action).toBe("hold");
      expect(advice.deltaBps).toBe(0);
    }
  });
});

describe("advisor — warnings", () => {
  test("an aggressive sleeve above its 10% cap is flagged", () => {
    const opinion = advise({
      bookState: makeBookState([
        { assetId: "usdc", quantity: "80", price: "1" },
        { assetId: "pepe", quantity: "2000", price: "0.01" },
      ]),
    });

    const warning = opinion.warnings.find((w) => w.code === "aggressive-cap");
    expect(warning?.severity).toBe("warn");
  });

  test("a mandate that allows more leverage than the principles is a critical breach", () => {
    const opinion = advise({
      mandate: makeMandate({
        riskBudget: {
          maxSingleAssetWeightBps: 4000,
          maxStablecoinFloorBps: 3000,
          maxVenueConcentrationBps: 5000,
          maxPortfolioDrawdownBps: 2000,
          leverageCap: 1.5,
        },
      }),
    });

    const warning = opinion.warnings.find((w) => w.code === "leverage-cap");
    expect(warning?.severity).toBe("critical");
  });

  test("a single asset above the mandate's weight cap is flagged by name", () => {
    // BTC is 60 of a 90 book (about 67%); USDC at a third stays under the cap.
    const opinion = advise({
      bookState: makeBookState([
        { assetId: "usdc", quantity: "30", price: "1" },
        { assetId: "btc", quantity: "0.0012", price: "50000" },
      ]),
      mandate: makeMandate({
        riskBudget: {
          maxSingleAssetWeightBps: 4000,
          maxStablecoinFloorBps: 3000,
          maxVenueConcentrationBps: 5000,
          maxPortfolioDrawdownBps: 2000,
          leverageCap: 1.0,
        },
      }),
    });

    const flagged = opinion.warnings.filter(
      (w) => w.code === "concentration-single-asset",
    );
    expect(flagged.map((w) => w.title)).toEqual(["btc above single-asset cap"]);
  });
});

describe("advisor — uncategorised assets", () => {
  test("the default portfolio raises no 'not categorised' warnings", () => {
    // Regression: the advisor once kept its own list of known assets, which
    // had drifted from the categorisation table and flagged four of the
    // eight default holdings (XRP, XLM, FLR, RLUSD) as uncategorised.
    const opinion = advise({
      bookState: makeBookState([
        { assetId: "btc", quantity: "1.2", price: "50000" },
        { assetId: "usdc", quantity: "75000", price: "1" },
        { assetId: "flr", quantity: "50000", price: "0.02" },
        { assetId: "xrp", quantity: "10000", price: "2" },
        { assetId: "xlm", quantity: "50000", price: "0.3" },
        { assetId: "rlusd", quantity: "25000", price: "1" },
        { assetId: "usdt", quantity: "25000", price: "1" },
        { assetId: "sol", quantity: "100", price: "100" },
      ]),
      mandate: makeMandate({
        universe: ["btc", "usdc", "flr", "xrp", "xlm", "rlusd", "usdt", "sol"],
      }),
    });

    expect(
      opinion.warnings.filter((w) => w.code === "uncategorized-asset"),
    ).toEqual([]);
  });

  test("an asset with no category anywhere is flagged once, by name", () => {
    const opinion = advise({
      bookState: makeBookState([
        { assetId: "usdc", quantity: "90", price: "1" },
        { assetId: "pepe", quantity: "1000", price: "0.01" },
      ]),
    });

    const flagged = opinion.warnings.filter(
      (w) => w.code === "uncategorized-asset",
    );
    expect(flagged.map((w) => w.title)).toEqual(["pepe not categorised"]);
    expect(flagged[0].severity).toBe("info");
  });
});

describe("advisor — opportunities follow the regime", () => {
  test("a bear regime raises the call to lift dry powder", () => {
    const opinion = advise({ regime: makeRegime(MarketRegime.Bear) });

    expect(opinion.opportunities.map((o) => o.id)).toContain(
      "opp-raise-dry-powder",
    );
  });

  test("a transitional regime offers nothing", () => {
    const opinion = advise({ regime: makeRegime(MarketRegime.Transitional) });

    expect(opinion.opportunities).toEqual([]);
  });
});
