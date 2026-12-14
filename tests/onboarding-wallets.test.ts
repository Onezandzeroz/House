import { describe, expect, test } from "bun:test";

import {
  beneficiariesToInput,
  makeDemoWizardForm,
  makeInitialWizardForm,
} from "@/components/onboarding/types";
import { draftIssues } from "@/components/wallets/wallet-draft";
import { OnboardingInputSchema } from "@/server/domain/trust";
import type { WalletSetup } from "@/server/domain/wallet-structures";

/**
 * Onboarding cannot create a trust without its wallets (step 2b): what
 * the wizard sends has to carry a wallet setup, and each beneficiary a
 * row id for the approval wallet to link by.
 */

const A = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const B = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";
const C = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";

/** An onboarding input without beneficiaries and without wallets. */
function inputWithoutWallets() {
  return {
    name: "Test Family Trust",
    trustType: "family-fund",
    bookCurrency: "USDC",
    trusteeName: "Test Trustee",
    beneficiaries: [],
    positions: [
      { assetId: "BTC", quantity: "1", venue: "binance", venueKind: "cex" },
    ],
  };
}

/** "One wallet" with the trust wallet and an approval wallet per beneficiary row. */
const singleWallets: WalletSetup = {
  structure: "single",
  wallets: [
    { role: "trustee-wallet", chain: "flare", address: A },
    { role: "beneficiary", beneficiaryId: "row-1", chain: "flare", address: B },
    { role: "beneficiary", beneficiaryId: "row-2", chain: "flare", address: C },
  ],
};

describe("OnboardingInputSchema — wallets", () => {
  test("an input without wallets is refused", () => {
    const parsed = OnboardingInputSchema.safeParse(inputWithoutWallets());

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.map((issue) => issue.path.join("."))).toEqual(["wallets"]);
    }
  });

  test("a wallet setup the structure does not fit is taken by the schema — the service refuses it", () => {
    // The schema only checks the shape; whether the wallets add up to the
    // structure is checked by the service, against these beneficiaries.
    const parsed = OnboardingInputSchema.safeParse({
      ...inputWithoutWallets(),
      wallets: { structure: "split", wallets: singleWallets.wallets },
    });

    expect(parsed.success).toBe(true);
  });

  test("a setup with an unknown structure is refused", () => {
    const parsed = OnboardingInputSchema.safeParse({
      ...inputWithoutWallets(),
      wallets: { structure: "everything-in-one", wallets: [] },
    });

    expect(parsed.success).toBe(false);
  });

  test("a beneficiary without a row id is refused: their wallet could not be linked", () => {
    const parsed = OnboardingInputSchema.safeParse({
      ...inputWithoutWallets(),
      beneficiaries: [
        { name: "Ada", email: "ada@example.com", reportingLevel: "full" },
      ],
      wallets: singleWallets,
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]!.path.join(".")).toBe("beneficiaries.0.ref");
    }
  });

  test("an input with a fitting setup is accepted", () => {
    const parsed = OnboardingInputSchema.safeParse({
      ...inputWithoutWallets(),
      beneficiaries: [
        { ref: "row-1", name: "Ada", email: "ada@example.com", reportingLevel: "full" },
        { ref: "row-2", name: "Bo", email: "bo@example.com", reportingLevel: "summary" },
      ],
      wallets: singleWallets,
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.wallets).toEqual(singleWallets);
      expect(parsed.data.beneficiaries.map((b) => b.ref)).toEqual(["row-1", "row-2"]);
    }
  });
});

describe("beneficiariesToInput", () => {
  test("each beneficiary goes with the id of their row", () => {
    expect(
      beneficiariesToInput([
        {
          id: "row-1",
          name: " Ada ",
          email: "ada@example.com",
          relationship: "Daughter",
          reportingLevel: "full",
        },
      ]),
    ).toEqual([
      {
        ref: "row-1",
        name: "Ada",
        email: "ada@example.com",
        relationship: "Daughter",
        reportingLevel: "full",
      },
    ]);
  });
});

describe("the wizard's wallet draft", () => {
  test("a new form has no structure chosen, so page 4 starts with the choice", () => {
    expect(makeInitialWizardForm().wallets.structure).toBeNull();
  });

  test("the demo data comes with wallets that fit its beneficiaries", () => {
    // "Load demo data" unlocks every page; page 4 must therefore be
    // satisfied by what it fills in.
    const form = makeDemoWizardForm();
    const beneficiaries = form.beneficiaries.map((b) => ({ id: b.id, name: b.name.trim() }));

    expect(form.wallets.structure).toBe("split");
    expect(draftIssues(form.wallets, beneficiaries)).toEqual([]);
  });

  test("the demo wallets are the two treasuries and the actions wallet, each named as an example", () => {
    const form = makeDemoWizardForm();
    const { wallets } = form;

    expect(
      wallets.trustee.map((row) => [row.role, row.chain, row.label]),
    ).toEqual([
      ["treasury", "flare", "Example — replace"],
      ["treasury", "xrpl", "Example — replace"],
      ["actions", "flare", "Example — replace"],
    ]);
    // One approval wallet per demo beneficiary, kept by their row id.
    expect(Object.keys(wallets.beneficiaries)).toEqual(
      form.beneficiaries.map((b) => b.id),
    );
    expect(
      Object.values(wallets.beneficiaries).map((own) => own.chain),
    ).toEqual(["flare", "flare"]);
  });
});
