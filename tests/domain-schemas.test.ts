import { describe, expect, test } from "bun:test";

import { EthicsListSchema } from "@/server/domain/ethics";
import {
  IntentSchema,
  IntentStatus,
  isLive,
} from "@/server/domain/intent";
import {
  MandateObjective,
  MandateSchema,
  mandateSummary,
} from "@/server/domain/mandate";

const validIntent = () => ({
  id: "intent-1",
  clientId: "intent-2026-12-14-001",
  bookId: "book-1",
  assetId: "btc",
  side: "sell",
  venue: "binance",
  notional: "5000",
  maxSlippageBps: 50,
  expiresAt: new Date("2026-12-15T00:00:00.000Z"),
  reasonCode: "drift-rebalance",
  origin: "rules",
  createdAt: new Date("2026-12-14T00:00:00.000Z"),
});

describe("intent schema — the only executable shape", () => {
  test("accepts a well-formed intent", () => {
    const parsed = IntentSchema.safeParse(validIntent());

    expect(parsed.success).toBe(true);
  });

  test("a new intent starts as pending", () => {
    expect(IntentSchema.parse(validIntent()).status).toBe(IntentStatus.Pending);
  });

  test.each([
    ["side", "short"],
    ["reasonCode", "because-it-felt-right"],
    ["origin", "model-text"],
    ["maxSlippageBps", -1],
    ["notional", ""],
    ["assetId", ""],
  ])("rejects %s = %j", (field, value) => {
    const parsed = IntentSchema.safeParse({ ...validIntent(), [field]: value });

    expect(parsed.success).toBe(false);
  });

  test("only signed and filled intents are live", () => {
    const live = [IntentStatus.Signed, IntentStatus.Filled];
    const rest = [
      IntentStatus.Pending,
      IntentStatus.PolicyRejected,
      IntentStatus.UserRejected,
      IntentStatus.Expired,
      IntentStatus.KillSwitched,
    ];

    for (const status of live) {
      expect(isLive(IntentSchema.parse({ ...validIntent(), status }))).toBe(true);
    }
    for (const status of rest) {
      expect(isLive(IntentSchema.parse({ ...validIntent(), status }))).toBe(false);
    }
  });
});

describe("mandate schema", () => {
  const riskBudget = {
    maxSingleAssetWeightBps: 4000,
    maxStablecoinFloorBps: 3000,
    maxVenueConcentrationBps: 5000,
    maxPortfolioDrawdownBps: 2000,
  };

  test("applies the documented defaults", () => {
    const mandate = MandateSchema.parse({
      riskBudget,
      allowedActions: ["hold", "rebalance-spot", "stake", "unstake"],
      universe: ["btc"],
      version: 1,
    });

    expect(mandate.objective).toBe(MandateObjective.MaxReturnAfterCostsVolDd);
    expect(mandate.riskBudget.leverageCap).toBe(1.0);
    expect(mandate.optInSleeves).toEqual({ lending: false, lp: false });
    expect(mandate.bookCurrency).toBe("USDC");
  });

  test("a mandate is not valid without its risk budget, its actions and a universe", () => {
    // The caps, the allowed actions and the universe are the mandate.
    // None of them may be left for a default to invent.
    expect(MandateSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(
      MandateSchema.safeParse({
        riskBudget,
        allowedActions: ["hold"],
        universe: ["btc"],
        version: 1,
      }).success,
    ).toBe(true);
    expect(
      MandateSchema.safeParse({
        riskBudget,
        universe: ["btc"],
        version: 1,
      }).success,
    ).toBe(false);
  });

  test("a mandate must name at least one allowed asset", () => {
    expect(
      MandateSchema.safeParse({
        riskBudget,
        allowedActions: ["hold"],
        universe: [],
        version: 1,
      }).success,
    ).toBe(false);
  });

  test("allowed actions must come from the fixed set", () => {
    const parsed = MandateSchema.safeParse({
      riskBudget,
      universe: ["btc"],
      version: 1,
      allowedActions: ["hold", "yield-farm-anything"],
    });

    expect(parsed.success).toBe(false);
  });

  test("the mandate version must be a positive integer", () => {
    const base = { riskBudget, allowedActions: ["hold"], universe: ["btc"] };
    expect(MandateSchema.safeParse({ ...base, version: 0 }).success).toBe(false);
    expect(MandateSchema.safeParse({ ...base, version: 1.5 }).success).toBe(false);
  });

  test("mandateSummary is one scannable line", () => {
    const mandate = MandateSchema.parse({
      riskBudget,
      allowedActions: ["hold", "rebalance-spot", "stake", "unstake"],
      universe: ["btc", "usdc", "xrp"],
      version: 3,
      optInSleeves: { lending: true, lp: false },
    });

    expect(mandateSummary(mandate)).toBe(
      "v3 max-return-after-costs-vol-dd USDC cap=1 sleeves=lending universe=3",
    );
  });
});

describe("ethics list schema", () => {
  test("empty sections default to: no hard excludes, soft preferences on, user toggles off", () => {
    const ethics = EthicsListSchema.parse({
      hardExclude: {},
      softPrefer: {},
      toggles: {},
      version: 1,
    });

    expect(ethics.hardExclude).toEqual({
      sanctionedAddresses: [],
      knownMixers: [],
      unverifiedContracts: [],
      userBlockedAssets: [],
    });
    expect(ethics.softPrefer).toEqual({
      preferLiquidity: true,
      preferPublishedSupply: true,
      preferWithdrawalHistory: true,
    });
    expect(ethics.toggles).toEqual({
      privacyCoins: false,
      gamblingTokens: false,
      memeSleeves: false,
    });
  });
});
