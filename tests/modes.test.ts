import { describe, expect, test } from "bun:test";

import {
  MODE_LADDER,
  OperatingMode,
  canTransition,
  modeAllowsAIProposals,
  modeAllowsExecution,
  modeSigner,
} from "@/server/domain/modes";
import { AIRole, aiRoleForMode } from "@/server/domain/trust";

describe("mode ladder", () => {
  test("is ordered from most restricted to most permissive", () => {
    expect(MODE_LADDER).toEqual([
      OperatingMode.Observe,
      OperatingMode.Advise,
      OperatingMode.Confirm,
      OperatingMode.Rules,
      OperatingMode.House,
    ]);
  });

  test("moving down is always immediate", () => {
    for (const [i, from] of MODE_LADDER.entries()) {
      for (const to of MODE_LADDER.slice(0, i)) {
        expect(canTransition(from, to)).toBe(true);
      }
    }
  });

  test("moving up is never permitted by the ladder itself — it needs a confirmation", () => {
    for (const [i, from] of MODE_LADDER.entries()) {
      for (const to of MODE_LADDER.slice(i + 1)) {
        expect(canTransition(from, to)).toBe(false);
      }
    }
  });

  test("staying in the same mode is a no-op", () => {
    for (const mode of MODE_LADDER) {
      expect(canTransition(mode, mode)).toBe(true);
    }
  });
});

describe("what each mode allows", () => {
  test("only Confirm, Rules and House allow the signer to be called", () => {
    const allowed = MODE_LADDER.filter(modeAllowsExecution);
    expect(allowed).toEqual([
      OperatingMode.Confirm,
      OperatingMode.Rules,
      OperatingMode.House,
    ]);
  });

  test("only House mode lets the AI propose intents", () => {
    const allowed = MODE_LADDER.filter(modeAllowsAIProposals);
    expect(allowed).toEqual([OperatingMode.House]);
  });

  test("Observe has no signer at all; Advise and Confirm are user-signed; Rules and House use a session key", () => {
    expect(MODE_LADDER.map(modeSigner)).toEqual([
      "none",
      "user",
      "user",
      "session-key",
      "session-key",
    ]);
  });
});

describe("AI role per mode", () => {
  test("the AI is an advisor in every mode except House", () => {
    expect(aiRoleForMode(OperatingMode.Observe)).toBe(AIRole.Advisor);
    expect(aiRoleForMode(OperatingMode.Advise)).toBe(AIRole.Advisor);
    expect(aiRoleForMode(OperatingMode.Confirm)).toBe(AIRole.Advisor);
    expect(aiRoleForMode(OperatingMode.Rules)).toBe(AIRole.Advisor);
  });

  test("the AI is only an operator in House mode", () => {
    expect(aiRoleForMode(OperatingMode.House)).toBe(AIRole.Operator);
  });
});
