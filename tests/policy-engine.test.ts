import { describe, expect, test } from "bun:test";

import { IntentSchema, type Intent } from "@/server/domain/intent";
import type { PolicyCheckName, PolicyContext } from "@/server/domain/policy";
import { createPolicyEngine } from "@/server/services/policy-engine";

import { makeBookState, makeEthics, makeMandate } from "./fixtures";

/** The canonical order from docs/intent-schema.md §4. Reordering changes what a replay returns. */
const CHECK_ORDER: PolicyCheckName[] = [
  "kill-switch",
  "universe",
  "ethics",
  "leverage",
  "concentration",
  "drawdown",
  "daily-turnover",
  "venue-health",
];

function makeIntent(overrides: Partial<Intent> = {}): Intent {
  return IntentSchema.parse({
    id: "intent-1",
    clientId: "client-1",
    bookId: "book-1",
    assetId: "btc",
    side: "buy",
    venue: "binance",
    notional: "1000",
    maxSlippageBps: 50,
    expiresAt: new Date("2026-12-15T00:00:00.000Z"),
    reasonCode: "drift-rebalance",
    origin: "rules",
    createdAt: new Date("2026-12-14T00:00:00.000Z"),
    ...overrides,
  });
}

function makeContext(overrides: Partial<PolicyContext> = {}): PolicyContext {
  const bookState = makeBookState([
    { assetId: "btc", quantity: "1", price: "50000" },
    { assetId: "usdc", quantity: "50000", price: "1" },
  ]);
  return {
    bookState,
    mandate: makeMandate(),
    ethics: makeEthics(),
    marks: bookState.marks,
    dailyTurnoverSoFar: "0",
    killSwitchActive: bookState.killSwitchActive,
    ...overrides,
  };
}

describe("policy engine — the gate", () => {
  const engine = createPolicyEngine();

  test("allows an intent that passes every check, in the canonical check order", () => {
    const decision = engine.evaluate(makeIntent(), makeContext());

    expect(decision.verdict).toBe("allow");
    expect(decision.intentId).toBe("intent-1");
    expect(decision.resizedTo).toBeUndefined();
    expect(decision.checks.map((c) => c.name)).toEqual(CHECK_ORDER);
    expect(decision.checks.every((c) => c.verdict === "allow")).toBe(true);
  });

  test("an active kill switch rejects immediately and no later check runs", () => {
    const decision = engine.evaluate(
      makeIntent(),
      makeContext({ killSwitchActive: true }),
    );

    expect(decision.verdict).toBe("reject");
    expect(decision.checks.map((c) => c.name)).toEqual(["kill-switch"]);
    expect(decision.reason).toMatch(/kill switch is active/i);
  });

  test("the kill switch wins over every other violation", () => {
    // The asset is also outside the universe and user-blocked — none of
    // that should be reached.
    const decision = engine.evaluate(
      makeIntent({ assetId: "memecoin-x" }),
      makeContext({
        killSwitchActive: true,
        ethics: makeEthics({ hardExclude: { userBlockedAssets: ["memecoin-x"] } }),
      }),
    );

    expect(decision.verdict).toBe("reject");
    expect(decision.checks.map((c) => c.name)).toEqual(["kill-switch"]);
  });

  test("an asset outside the mandate universe is rejected at the universe check", () => {
    const decision = engine.evaluate(
      makeIntent({ assetId: "memecoin-x" }),
      makeContext(),
    );

    expect(decision.verdict).toBe("reject");
    expect(decision.checks.map((c) => c.name)).toEqual([
      "kill-switch",
      "universe",
    ]);
    expect(decision.reason).toMatch(/not in the mandate universe/);
  });

  test("a user-blocked asset is rejected at the ethics check", () => {
    const decision = engine.evaluate(
      makeIntent({ assetId: "btc" }),
      makeContext({
        ethics: makeEthics({ hardExclude: { userBlockedAssets: ["btc"] } }),
      }),
    );

    expect(decision.verdict).toBe("reject");
    expect(decision.checks.map((c) => c.name)).toEqual([
      "kill-switch",
      "universe",
      "ethics",
    ]);
    expect(decision.reason).toMatch(/user-blocked/);
  });

  test("universe is checked before ethics", () => {
    // Both violations apply; the engine must stop at the first one in
    // order, because reordering the checks changes what a replay returns.
    const decision = engine.evaluate(
      makeIntent({ assetId: "memecoin-x" }),
      makeContext({
        ethics: makeEthics({ hardExclude: { userBlockedAssets: ["memecoin-x"] } }),
      }),
    );

    expect(decision.verdict).toBe("reject");
    expect(decision.checks.at(-1)?.name).toBe("universe");
  });

  test("is a pure function: evaluating leaves the intent and context untouched", () => {
    const intent = makeIntent();
    const ctx = makeContext();
    const intentBefore = structuredClone(intent);
    const ctxBefore = structuredClone(ctx);

    engine.evaluate(intent, ctx);

    expect(intent).toEqual(intentBefore);
    expect(ctx).toEqual(ctxBefore);
  });
});
