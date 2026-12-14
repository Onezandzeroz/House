import { describe, expect, test } from "bun:test";

import { createAdvisor, type AdvisorInput } from "@/server/services/advisor";

import {
  DEFAULT_PRINCIPLES,
  makeBookState,
  makeMandate,
  makeRegime,
} from "./fixtures";

function advise(input: Partial<AdvisorInput> = {}) {
  return createAdvisor().advise({
    bookState: makeBookState([
      { assetId: "usdc", quantity: "50000", price: "1" },
      { assetId: "pepe", quantity: "1000000", price: null },
    ]),
    mandate: makeMandate({ universe: ["usdc", "pepe"] }),
    regime: makeRegime(),
    principles: DEFAULT_PRINCIPLES,
    ...input,
  });
}

/** USDC 50,000 and 1,000,000 PEPE that no price source covers. */
function unpricedWarnings(input: Partial<AdvisorInput> = {}) {
  return advise(input).warnings.filter((w) => w.code === "unpriced-asset");
}

describe("advisor — unpriced assets", () => {
  test("a position with no mark is left out of NAV and flagged by name", () => {
    // Regression: the advisory input gave every held asset a mark — $1.00
    // for one no source covered — so this book read as a $1,050,000 trust.
    const opinion = advise();

    expect(opinion.nav).toBe("50000.00");
    expect(unpricedWarnings().map((w) => w.title)).toEqual([
      "pepe has no price",
    ]);
  });

  test("the warning is a warning, and says the numbers are incomplete", () => {
    const warning = unpricedWarnings()[0]!;

    expect(warning.severity).toBe("warn");
    expect(warning.message).toMatch(/left out of NAV/);
    expect(warning.remediation).toMatch(/before acting on this advice/);
  });

  test("a fully priced book raises no unpriced warning", () => {
    expect(
      unpricedWarnings({
        bookState: makeBookState([
          { assetId: "usdc", quantity: "60", price: "1" },
          { assetId: "btc", quantity: "0.0008", price: "50000" },
        ]),
      }),
    ).toEqual([]);
  });

  test("an asset held in several positions is flagged once", () => {
    const opinion = advise({
      bookState: makeBookState([
        { assetId: "usdc", quantity: "100", price: "1" },
        { assetId: "pepe", quantity: "1000", price: null },
        { assetId: "pepe", quantity: "2000", price: null },
      ]),
    });

    expect(
      opinion.warnings.filter((w) => w.code === "unpriced-asset"),
    ).toHaveLength(1);
  });

  test("an unpriced asset is held, not traded on a made-up value", () => {
    const opinion = advise();

    const advice = opinion.allocationAdvice.find((a) => a.assetId === "pepe");
    expect(advice?.action).toBe("hold");
    expect(advice?.deltaBps).toBe(0);
    expect(advice?.notionalChange).toBe("+0.00");
  });

  test("an unpriced asset does not tilt the weights of the priced ones", () => {
    // USDC and SOL are each half of the priced book, exactly as if the
    // PEPE position were not there.
    const opinion = advise({
      bookState: makeBookState([
        { assetId: "usdc", quantity: "50", price: "1" },
        { assetId: "sol", quantity: "0.5", price: "100" },
        { assetId: "pepe", quantity: "1000000", price: null },
      ]),
      mandate: makeMandate({ universe: ["usdc", "sol", "pepe"] }),
    });

    expect(opinion.dryPowderBps).toBe(5000);
    const weights = Object.fromEntries(
      opinion.allocationAdvice.map((a) => [a.assetId, a.currentWeightBps]),
    );
    expect(weights).toEqual({ usdc: 5000, sol: 5000, pepe: 0 });
  });
});
