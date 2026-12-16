import { describe, expect, test } from "bun:test";

import {
  AddressChain,
  addressProblemMessage,
  chainName,
  checkAddress,
} from "@/server/domain/address";
import {
  WALLET_STRUCTURES,
  WalletEntrySchema,
  WalletRole,
  WalletSetupSchema,
  WalletSlotCount,
  WalletStructureId,
  WalletUse,
  isWalletSetupValid,
  recommendWalletStructure,
  validateWalletSetup,
  walletSlot,
  walletsHouseMayActOn,
  type WalletBeneficiary,
  type WalletEntry,
  type WalletSetup,
} from "@/server/domain/wallet-structures";

// The four addresses from EIP-55 itself: all carry a valid checksum.
const CHECKSUMMED = [
  "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
  "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
  "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
  "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb",
];
const A = CHECKSUMMED[0];
const B = CHECKSUMMED[1];
const C = CHECKSUMMED[2];
const D = CHECKSUMMED[3];
const ZERO = "0x0000000000000000000000000000000000000000";
const XRPL = "rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH";

const ADA: WalletBeneficiary = { id: "b1", name: "Ada" };
const BEN: WalletBeneficiary = { id: "b2", name: "Ben" };

/** A wallet entry; anything left out is a beneficiary wallet on Flare at address A. */
function wallet(entry: Partial<WalletEntry> = {}): WalletEntry {
  return {
    role: WalletRole.Beneficiary,
    beneficiaryId: ADA.id,
    chain: AddressChain.Flare,
    address: A,
    ...entry,
  };
}

/** The "treasury + actions" structure, complete, for the beneficiaries given. */
function splitSetup(beneficiaries: readonly WalletBeneficiary[]): WalletSetup {
  return {
    structure: WalletStructureId.Split,
    wallets: [
      wallet({ role: WalletRole.Treasury, beneficiaryId: undefined, address: A }),
      wallet({ role: WalletRole.Actions, beneficiaryId: undefined, address: B }),
      ...beneficiaries.map((b) => wallet({ beneficiaryId: b.id, address: b === ADA ? C : D })),
    ],
  };
}

function kinds(setup: WalletSetup, beneficiaries: readonly WalletBeneficiary[] = [ADA]) {
  return validateWalletSetup(setup, beneficiaries).map((issue) => `${issue.path}: ${issue.kind}`);
}

describe("address check", () => {
  test("accepts a Flare address whose checksum matches, and says so", () => {
    for (const address of CHECKSUMMED) {
      expect(checkAddress(AddressChain.Flare, address)).toEqual({
        ok: true,
        address,
        verified: true,
      });
    }
  });

  test("a lower-case Flare address is accepted, kept in checksummed case and marked unverified", () => {
    // Lower case carries no checksum, so there was nothing to check.
    expect(checkAddress(AddressChain.Flare, A.toLowerCase())).toEqual({
      ok: true,
      address: A,
      verified: false,
    });
  });

  test("a mixed-case Flare address that fails its checksum is refused", () => {
    expect(checkAddress(AddressChain.Flare, `${D.slice(0, -1)}B`)).toEqual({
      ok: false,
      reason: "checksum",
    });
  });

  test("the zero address is refused", () => {
    expect(checkAddress(AddressChain.Flare, ZERO)).toEqual({ ok: false, reason: "zero-address" });
  });

  test("refuses strings that are not Flare addresses", () => {
    for (const bad of ["", "0x", "0x123", `0x${"a".repeat(39)}`, `0x${"a".repeat(41)}`, XRPL, "abc", "0xzz"]) {
      expect(checkAddress(AddressChain.Flare, bad)).toEqual({ ok: false, reason: "not-an-address" });
    }
  });

  test("space around an address is ignored", () => {
    expect(checkAddress(AddressChain.Flare, `  ${A}  `)).toEqual({
      ok: true,
      address: A,
      verified: true,
    });
  });

  test("an XRPL address is checked for its shape only", () => {
    expect(checkAddress(AddressChain.Xrpl, XRPL)).toEqual({
      ok: true,
      address: XRPL,
      verified: false,
    });
  });

  test("refuses strings that are not XRPL addresses", () => {
    const wrongStart = `x${XRPL.slice(1)}`;
    const forbiddenLetter = `rO${XRPL.slice(2)}`;
    const tooShort = "rN7n7otQDd6FczFgL";
    for (const bad of ["", A, wrongStart, forbiddenLetter, tooShort]) {
      expect(checkAddress(AddressChain.Xrpl, bad)).toEqual({ ok: false, reason: "not-an-address" });
    }
  });

  test("every refusal has one line a person can act on", () => {
    expect(addressProblemMessage("checksum", AddressChain.Flare)).toContain("checksum");
    expect(addressProblemMessage("not-an-address", AddressChain.Xrpl)).toContain("XRPL");
    expect(addressProblemMessage("zero-address", AddressChain.Flare)).toContain("zero address");
    expect(chainName(AddressChain.Flare)).toBe("Flare");
    expect(chainName(AddressChain.Xrpl)).toBe("XRPL");
  });
});

describe("wallet structures — what they promise", () => {
  test("there are two, and nothing is chosen until someone chooses", () => {
    expect(WALLET_STRUCTURES.map((structure) => structure.id)).toEqual([
      WalletStructureId.Single,
      WalletStructureId.Split,
    ]);
  });

  test("each structure has exactly one wallet House may act on, and it is on Flare", () => {
    for (const structure of WALLET_STRUCTURES) {
      const acting = walletsHouseMayActOn(structure.id);
      expect(acting).toHaveLength(1);
      expect(acting[0].controlledBy).toBe("trustee");
      expect(acting[0].chains).toEqual([AddressChain.Flare]);
      expect(acting[0].count).toBe(WalletSlotCount.ExactlyOne);
    }
  });

  test("every other wallet is read-only for good", () => {
    for (const structure of WALLET_STRUCTURES) {
      for (const slot of structure.slots) {
        if (slot.use !== WalletUse.RewardsAfterApproval) {
          expect(slot.use).toBe(WalletUse.ReadOnly);
        }
      }
    }
    expect(walletSlot(WalletStructureId.Split, WalletRole.Treasury)?.use).toBe(WalletUse.ReadOnly);
  });

  test("every structure gives every beneficiary a wallet of their own, on Flare", () => {
    for (const structure of WALLET_STRUCTURES) {
      const own = structure.slots.find((slot) => slot.role === WalletRole.Beneficiary);
      expect(own).toMatchObject({
        controlledBy: "beneficiary",
        count: WalletSlotCount.OnePerBeneficiary,
        chains: [AddressChain.Flare],
      });
    }
  });

  test("only the treasury may be off Flare", () => {
    const onOtherChains = WALLET_STRUCTURES.flatMap((structure) => structure.slots)
      .filter((slot) => slot.chains.includes(AddressChain.Xrpl))
      .map((slot) => slot.role);
    expect(onOtherChains).toEqual([WalletRole.Treasury]);
  });

  test("a role the structure does not have has no slot", () => {
    expect(walletSlot(WalletStructureId.Single, WalletRole.Treasury)).toBeUndefined();
    expect(walletSlot("nonsense", WalletRole.Treasury)).toBeUndefined();
    expect(walletsHouseMayActOn("nonsense")).toEqual([]);
  });

  test("the schema refuses a structure, role or chain that does not exist", () => {
    const good = { structure: WalletStructureId.Single, wallets: [wallet()] };
    expect(WalletSetupSchema.safeParse(good).success).toBe(true);

    expect(WalletSetupSchema.safeParse({ ...good, structure: "joint" }).success).toBe(false);
    expect(WalletEntrySchema.safeParse({ ...wallet(), role: "signer" }).success).toBe(false);
    expect(WalletEntrySchema.safeParse({ ...wallet(), chain: "solana" }).success).toBe(false);
    expect(WalletEntrySchema.safeParse({ ...wallet(), label: "x".repeat(41) }).success).toBe(false);
  });
});

describe("wallet structures — recommendation", () => {
  test("two or more beneficiaries point at treasury + actions, and say why", () => {
    const pick = recommendWalletStructure({ beneficiaryCount: 3, trustType: "family-fund" });
    expect(pick.id).toBe(WalletStructureId.Split);
    expect(pick.reasonCode).toBe("beneficiaries");
    expect(pick.reason).toContain("3 beneficiaries");
  });

  test("an investment club points at treasury + actions even with one beneficiary", () => {
    expect(
      recommendWalletStructure({ beneficiaryCount: 1, trustType: "investment-club" }),
    ).toEqual({
      id: WalletStructureId.Split,
      reasonCode: "club",
      beneficiaryCount: 1,
      reason: expect.any(String),
    });
  });

  test("otherwise it points at one wallet", () => {
    for (const beneficiaryCount of [0, 1]) {
      expect(
        recommendWalletStructure({ beneficiaryCount, trustType: "family-fund" }),
      ).toEqual({
        id: WalletStructureId.Single,
        reasonCode: "single",
        beneficiaryCount,
        reason: expect.any(String),
      });
    }
  });
});

describe("wallet structures — what an issue is about", () => {
  test("every issue says what it is about, in values", () => {
    // A setup with three things wrong: a long name, a wrong chain and a
    // refused address.
    const setup = splitSetup([ADA, BEN]);
    setup.wallets[0] = wallet({
      role: WalletRole.Treasury,
      beneficiaryId: undefined,
      chain: AddressChain.Xrpl,
      address: XRPL,
      label: "x".repeat(41),
    });
    setup.wallets[1] = wallet({
      role: WalletRole.Actions,
      beneficiaryId: undefined,
      chain: AddressChain.Xrpl,
      address: ZERO,
    });
    const issues = validateWalletSetup(setup, [ADA, BEN]);
    // Nothing is left to guess from the English words: each kind carries
    // the values its message is built from.
    expect(issues.map((issue) => [issue.kind, Object.keys(issue.params).join(",")])).toEqual([
      ["label", "max"],
      ["chain", "structure,role,chain,allowedChains"],
      ["address", "reason,chain"],
    ]);
    // An issue about a wallet names that wallet by its role.
    for (const issue of issues) {
      if (!["label", "address"].includes(issue.kind)) {
        expect(issue.params.role ?? issue.params.id).toBeDefined();
      }
    }
  });

  test("a missing wallet is named by its role, and by its beneficiary when it has one", () => {
    const issues = validateWalletSetup(
      { structure: WalletStructureId.Split, wallets: [] },
      [ADA],
    );
    expect(issues.map((issue) => [issue.kind, issue.params.role, issue.params.beneficiaryId])).toEqual([
      ["missing", "treasury", undefined],
      ["missing", "actions", undefined],
      ["missing", "beneficiary", "b1"],
    ]);
  });

  test("a wallet on the wrong chain carries both chains", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[1] = wallet({
      role: WalletRole.Actions,
      beneficiaryId: undefined,
      chain: AddressChain.Xrpl,
      address: XRPL,
    });
    expect(validateWalletSetup(setup, [ADA])[0].params).toEqual({
      structure: WalletStructureId.Split,
      role: WalletRole.Actions,
      chain: AddressChain.Xrpl,
      allowedChains: [AddressChain.Flare],
    });
  });

  test("a shared address names the other wallet", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[2] = wallet({ address: A.toLowerCase() });
    const [atTreasury, atAda] = validateWalletSetup(setup, [ADA]);
    expect(atTreasury.params.other).toEqual({
      index: 2,
      role: WalletRole.Beneficiary,
      beneficiaryId: "b1",
      label: undefined,
    });
    expect(atAda.params.other).toEqual({ index: 0, role: WalletRole.Treasury, beneficiaryId: undefined, label: undefined });
  });

  test("a refused address says why", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[1] = wallet({ role: WalletRole.Actions, beneficiaryId: undefined, address: ZERO });
    expect(validateWalletSetup(setup, [ADA])[0].params).toEqual({
      reason: "zero-address",
      chain: AddressChain.Flare,
    });
  });
});

describe("wallet structures — a complete setup", () => {
  test("one wallet, no beneficiaries", () => {
    const setup: WalletSetup = {
      structure: WalletStructureId.Single,
      wallets: [wallet({ role: WalletRole.TrusteeWallet, beneficiaryId: undefined })],
    };
    expect(validateWalletSetup(setup, [])).toEqual([]);
    expect(isWalletSetupValid(setup, [])).toBe(true);
  });

  test("one wallet with a beneficiary and their wallet", () => {
    const setup: WalletSetup = {
      structure: WalletStructureId.Single,
      wallets: [
        wallet({ role: WalletRole.TrusteeWallet, beneficiaryId: undefined }),
        wallet({ address: B }),
      ],
    };
    expect(validateWalletSetup(setup, [ADA])).toEqual([]);
  });

  test("treasury + actions with a treasury on XRPL", () => {
    const setup = splitSetup([ADA, BEN]);
    setup.wallets[0] = wallet({
      role: WalletRole.Treasury,
      beneficiaryId: undefined,
      chain: AddressChain.Xrpl,
      address: XRPL,
      label: "Ledger — XRPL",
    });
    expect(validateWalletSetup(setup, [ADA, BEN])).toEqual([]);
  });

  test("the trust may keep value on Flare and XRPL both", () => {
    const setup = splitSetup([ADA]);
    setup.wallets.push(
      wallet({ role: WalletRole.Treasury, beneficiaryId: undefined, chain: AddressChain.Xrpl, address: XRPL }),
    );
    expect(validateWalletSetup(setup, [ADA])).toEqual([]);
  });

  test("an address typed in lower case is stored in checksummed case", () => {
    const setup: WalletSetup = {
      structure: WalletStructureId.Single,
      wallets: [wallet({ role: WalletRole.TrusteeWallet, beneficiaryId: undefined, address: A.toLowerCase() })],
    };
    expect(validateWalletSetup(setup, [])).toEqual([]);
  });
});

describe("wallet structures — what is refused", () => {
  test("an empty list names every wallet that is missing", () => {
    expect(kinds({ structure: WalletStructureId.Split, wallets: [] }, [ADA, BEN])).toEqual([
      "wallets: missing",
      "wallets: missing",
      "wallets: missing",
      "wallets: missing",
    ]);
    const issues = validateWalletSetup({ structure: WalletStructureId.Split, wallets: [] }, [ADA, BEN]);
    expect(issues.map((issue) => issue.message)).toEqual([
      "Add at least one treasury wallet.",
      "Add the actions wallet.",
      "Add an approval wallet for Ada.",
      "Add an approval wallet for Ben.",
    ]);
  });

  test("a beneficiary without a wallet is named", () => {
    const setup = splitSetup([ADA]);
    expect(kinds(setup, [ADA, BEN])).toEqual(["wallets: missing"]);
  });

  test("a wallet the structure does not have is refused", () => {
    const setup: WalletSetup = {
      structure: WalletStructureId.Single,
      wallets: [wallet({ role: WalletRole.Actions, beneficiaryId: undefined, address: B })],
    };
    expect(kinds(setup, [])).toEqual(["wallets[0].role: role", "wallets: missing"]);
  });

  test("only one actions wallet, and only one trust wallet", () => {
    const twoActions = splitSetup([ADA]);
    // The spare actions wallet sits at Ada's address, so it is a duplicate too.
    twoActions.wallets.push(wallet({ role: WalletRole.Actions, beneficiaryId: undefined, address: C }));
    expect(kinds(twoActions, [ADA])).toEqual([
      "wallets[3]: count",
      "wallets[2].address: duplicate",
      "wallets[3].address: duplicate",
    ]);

    const twoTrust: WalletSetup = {
      structure: WalletStructureId.Single,
      wallets: [
        wallet({ role: WalletRole.TrusteeWallet, beneficiaryId: undefined }),
        wallet({ role: WalletRole.TrusteeWallet, beneficiaryId: undefined, address: B }),
      ],
    };
    expect(kinds(twoTrust, [])).toEqual(["wallets[1]: count"]);
  });

  test("a beneficiary has one wallet, not two", () => {
    const setup = splitSetup([ADA]);
    setup.wallets.push(wallet({ beneficiaryId: ADA.id, address: D }));
    // The second one is the one too many, so that is the one named.
    expect(kinds(setup, [ADA])).toEqual(["wallets[3]: count"]);
  });

  test("the wallet House acts on must be on Flare", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[1] = wallet({
      role: WalletRole.Actions,
      beneficiaryId: undefined,
      chain: AddressChain.Xrpl,
      address: XRPL,
    });
    expect(validateWalletSetup(setup, [ADA])).toEqual([
      {
        path: "wallets[1].chain",
        kind: "chain",
        message: "The actions wallet must be on Flare, not XRPL.",
        params: {
          structure: WalletStructureId.Split,
          role: WalletRole.Actions,
          chain: AddressChain.Xrpl,
          allowedChains: [AddressChain.Flare],
        },
      },
    ]);
  });

  test("an approval wallet must be on Flare", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[2] = wallet({ chain: AddressChain.Xrpl, address: XRPL });
    expect(kinds(setup, [ADA])).toEqual(["wallets[2].chain: chain"]);
  });

  test("an address may not be used twice, in any case — and both wallets that share it are told", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[2] = wallet({ address: A.toLowerCase() });
    // Written in lower case at Ada's, checksummed at the treasury's: the same address.
    expect(validateWalletSetup(setup, [ADA])).toEqual([
      {
        path: "wallets[0].address",
        kind: "duplicate",
        message: "This address is also Ada's approval wallet.",
        params: {
          role: WalletRole.Treasury,
          other: { index: 2, role: WalletRole.Beneficiary, beneficiaryId: "b1", label: undefined },
        },
      },
      {
        path: "wallets[2].address",
        kind: "duplicate",
        message: "This address is also another treasury wallet.",
        params: {
          role: WalletRole.Beneficiary,
          other: { index: 0, role: WalletRole.Treasury, beneficiaryId: undefined, label: undefined },
        },
      },
    ]);
  });

  test("each wallet that repeats an address is told which other wallet has it", () => {
    const [treasury, actions, ada] = splitSetup([ADA, BEN]).wallets;
    const ben = wallet({ beneficiaryId: BEN.id, address: D });
    const named = { ...treasury!, label: "Cold" };
    const duplicates = (wallets: WalletSetup["wallets"]) =>
      validateWalletSetup({ structure: WalletStructureId.Split, wallets }, [ADA, BEN])
        .filter((issue) => issue.kind === "duplicate")
        .map((issue) => [issue.path, issue.message]);

    // A second treasury wallet repeats a named one: the name is given.
    expect(
      duplicates([named, actions!, ada!, wallet({ role: WalletRole.Treasury, beneficiaryId: undefined, address: A.toLowerCase() })]),
    ).toEqual([
      ["wallets[0].address", "This address is also another treasury wallet."],
      ["wallets[3].address", 'This address is also the treasury wallet "Cold".'],
    ]);
    // The actions wallet at Ada's address: each is told about the other.
    expect(duplicates([treasury!, { ...actions!, address: C }, ada!, ben])).toEqual([
      ["wallets[1].address", "This address is also Ada's approval wallet."],
      ["wallets[2].address", "This address is also another actions wallet."],
    ]);
    // One beneficiary at another's address is told whose it is.
    expect(duplicates([treasury!, actions!, ada!, { ...ben, address: C }])).toEqual([
      ["wallets[2].address", "This address is also Ben's approval wallet."],
      ["wallets[3].address", "This address is also Ada's approval wallet."],
    ]);
    // Three at one address: each is told about the first of the others.
    expect(duplicates([treasury!, { ...actions!, address: A }, ada!, { ...ben, address: A }])).toEqual([
      ["wallets[0].address", "This address is also another actions wallet."],
      ["wallets[1].address", "This address is also another treasury wallet."],
      ["wallets[3].address", "This address is also another treasury wallet."],
    ]);
  });

  test("a malformed address is refused where it is", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[1] = wallet({ role: WalletRole.Actions, beneficiaryId: undefined, address: "0x123" });
    expect(kinds(setup, [ADA])).toEqual(["wallets[1].address: address"]);
    expect(validateWalletSetup(setup, [ADA])[0].message).toContain("40 hex characters");
  });

  test("a wrong checksum is refused with the reason", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[0] = wallet({ role: WalletRole.Treasury, beneficiaryId: undefined, address: `${D.slice(0, -1)}B` });
    expect(kinds(setup, [ADA])).toEqual(["wallets[0].address: address"]);
    expect(validateWalletSetup(setup, [ADA])[0].message).toContain("checksum");
  });

  test("a beneficiary's wallet must say whose it is", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[2] = wallet({ beneficiaryId: undefined, address: C });
    expect(kinds(setup, [ADA])).toEqual(["wallets[2].beneficiaryId: beneficiary", "wallets: missing"]);
  });

  test("a wallet cannot belong to someone who is not on the trust", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[2] = wallet({ beneficiaryId: "stranger", address: C });
    expect(kinds(setup, [ADA])).toEqual(["wallets[2].beneficiaryId: beneficiary", "wallets: missing"]);
  });

  test("the trustee's wallets cannot belong to a beneficiary", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[0] = wallet({ role: WalletRole.Treasury, beneficiaryId: ADA.id });
    expect(kinds(setup, [ADA])).toEqual(["wallets[0].beneficiaryId: beneficiary"]);
  });

  test("a name over 40 characters is refused", () => {
    const setup = splitSetup([ADA]);
    setup.wallets[0] = wallet({ role: WalletRole.Treasury, beneficiaryId: undefined, label: "x".repeat(41) });
    expect(kinds(setup, [ADA])).toEqual(["wallets[0].label: label"]);
  });

  test("a structure that does not exist is refused at once", () => {
    expect(
      validateWalletSetup({ structure: "joint", wallets: [] } as unknown as WalletSetup, []),
    ).toEqual([
      {
        path: "structure",
        kind: "structure",
        message: '"joint" is not a wallet structure.',
        params: { id: "joint" },
      },
    ]);
  });

  test("isWalletSetupValid says false whenever there is an issue", () => {
    expect(isWalletSetupValid(splitSetup([ADA]), [ADA, BEN])).toBe(false);
    expect(isWalletSetupValid(splitSetup([ADA, BEN]), [ADA, BEN])).toBe(true);
  });
});
