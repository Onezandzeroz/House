import { describe, expect, test } from "bun:test";

import {
  addTrusteeRow,
  canAddMore,
  draftForStructure,
  draftFromView,
  draftIssues,
  draftToSetup,
  draftWalletRows,
  emptyWalletDraft,
  isWalletDraftValid,
  removeTrusteeRow,
  stillNeeded,
  switchDraftStructure,
  updateBeneficiaryWallet,
  updateTrusteeRow,
  walletsNeeded,
  type WalletDraft,
} from "@/components/wallets/wallet-draft";

// Addresses with valid EIP-55 checksums (the EIP's own examples) and an
// XRPL address of the right shape.
const A = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const B = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";
const C = "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB";
const D = "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb";
const X = "rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH";

const BENEFICIARIES = [
  { id: "row-1", name: "Ada" },
  { id: "row-2", name: "Bo" },
] as const;

/** The split draft with every address typed in: two treasuries, an actions wallet, two approvals. */
function fullSplitDraft(): WalletDraft {
  const draft = addTrusteeRow(draftForStructure("split"), "treasury");
  const [first, second, actions] = draft.trustee;
  return {
    structure: "split",
    trustee: [
      { ...first!, chain: "flare", address: A, label: "  Hot  " },
      { ...second!, chain: "xrpl", address: X, label: "" },
      { ...actions!, chain: "flare", address: B },
    ],
    beneficiaries: {
      "row-1": { chain: "flare", address: C },
      "row-2": { chain: "flare", address: D },
    },
  };
}

describe("wallet draft — starting out", () => {
  test("nothing is chosen or typed, and nothing is wrong yet", () => {
    const draft = emptyWalletDraft();

    expect(draft).toEqual({ structure: null, trustee: [], beneficiaries: {} });
    expect(draftToSetup(draft, BENEFICIARIES)).toBeNull();
    expect(draftIssues(draft, BENEFICIARIES)).toEqual([]);
    expect(isWalletDraftValid(draft, BENEFICIARIES)).toBe(false);
  });

  test("a fresh draft has one empty row for each of the structure's trustee wallets", () => {
    const single = draftForStructure("single");
    expect(single.structure).toBe("single");
    expect(single.trustee.map((row) => row.role)).toEqual(["trustee-wallet"]);
    expect(single.trustee.every((row) => row.address === "" && row.chain === "flare")).toBe(true);

    const split = draftForStructure("split");
    expect(split.structure).toBe("split");
    expect(split.trustee.map((row) => [row.role, row.chain])).toEqual([
      ["treasury", "flare"],
      ["actions", "flare"],
    ]);
    expect(split.beneficiaries).toEqual({});
  });

  test("every row has an id of its own, so a row keeps its identity while edited", () => {
    const ids = draftForStructure("split").trustee.map((row) => row.id);
    expect(new Set(ids).size).toBe(2);
  });

  test("a structure just chosen still needs every address", () => {
    const issues = draftIssues(draftForStructure("split"), BENEFICIARIES);

    expect(isWalletDraftValid(draftForStructure("split"), BENEFICIARIES)).toBe(false);
    expect(issues.map((issue) => issue.path)).toEqual([
      "wallets[0].address",
      "wallets[1].address",
      "wallets[2].address",
      "wallets[3].address",
    ]);
  });
});

describe("wallet draft — what goes to the server", () => {
  test("the trustee's wallets come first, then one per beneficiary in order", () => {
    const setup = draftToSetup(fullSplitDraft(), BENEFICIARIES)!;

    expect(setup.structure).toBe("split");
    expect(setup.wallets).toEqual([
      { role: "treasury", chain: "flare", address: A, label: "Hot" },
      { role: "treasury", chain: "xrpl", address: X },
      { role: "actions", chain: "flare", address: B },
      { role: "beneficiary", beneficiaryId: "row-1", chain: "flare", address: C },
      { role: "beneficiary", beneficiaryId: "row-2", chain: "flare", address: D },
    ]);
  });

  test("a beneficiary with nothing typed still gets a wallet, with an empty address", () => {
    const setup = draftToSetup(draftForStructure("single"), BENEFICIARIES)!;

    expect(setup.wallets.slice(1)).toEqual([
      { role: "beneficiary", beneficiaryId: "row-1", chain: "flare", address: "" },
      { role: "beneficiary", beneficiaryId: "row-2", chain: "flare", address: "" },
    ]);
  });

  test("a full draft passes the domain's check", () => {
    expect(draftIssues(fullSplitDraft(), BENEFICIARIES)).toEqual([]);
    expect(isWalletDraftValid(fullSplitDraft(), BENEFICIARIES)).toBe(true);
  });

  test("an address used twice is caught at both places it is used, each told about the other", () => {
    const draft = fullSplitDraft();
    // Typed in lower case here and checksummed at the treasury: the same address.
    draft.beneficiaries["row-2"]!.address = A.toLowerCase();

    const issues = draftIssues(draft, BENEFICIARIES);

    expect(isWalletDraftValid(draft, BENEFICIARIES)).toBe(false);
    expect(issues).toEqual([
      {
        path: "wallets[0].address",
        kind: "duplicate",
        message: "This address is also Bo's approval wallet.",
        params: {
          role: "treasury",
          other: { index: 4, role: "beneficiary", beneficiaryId: "row-2", label: undefined },
        },
      },
      {
        path: "wallets[4].address",
        kind: "duplicate",
        message: 'This address is also the treasury wallet "Hot".',
        params: {
          role: "beneficiary",
          other: { index: 0, role: "treasury", beneficiaryId: undefined, label: "Hot" },
        },
      },
    ]);
  });

  test("a mistyped mixed-case address is caught", () => {
    const draft = fullSplitDraft();
    draft.trustee[2]!.address = A.toLowerCase().replace("aaeb", "aaeB"); // breaks the checksum

    const issues = draftIssues(draft, BENEFICIARIES);

    expect(issues.map((issue) => issue.path)).toEqual(["wallets[2].address"]);
    expect(issues[0]!.message).toMatch(/checksum/);
  });
});

describe("wallet draft — changing the structure", () => {
  test("the beneficiaries' addresses carry over; the trustee's wallets start over", () => {
    const split = fullSplitDraft();
    const single = switchDraftStructure(split, "single");

    expect(single.structure).toBe("single");
    expect(single.trustee.map((row) => [row.role, row.address, row.label])).toEqual([
      ["trustee-wallet", "", ""],
    ]);
    expect(single.beneficiaries).toEqual(split.beneficiaries);
  });

  test("choosing the structure already chosen changes nothing", () => {
    const split = fullSplitDraft();

    expect(switchDraftStructure(split, "split")).toBe(split);
  });
});

describe("wallet draft — adding and removing the trustee's wallets", () => {
  test("a wallet the structure wants exactly one of cannot be added to", () => {
    const split = draftForStructure("split");

    expect(canAddMore(split, "actions")).toBe(false);
    expect(canAddMore(split, "trustee-wallet")).toBe(false);
    expect(addTrusteeRow(split, "actions")).toBe(split);
  });

  test("a wallet the structure allows several of can be added to, as a new empty row", () => {
    const split = draftForStructure("split");
    const more = addTrusteeRow(split, "treasury");

    expect(canAddMore(split, "treasury")).toBe(true);
    expect(more.trustee.map((row) => row.role)).toEqual([
      "treasury",
      "treasury",
      "actions",
    ]);
    expect(more.trustee[1]).toMatchObject({ role: "treasury", chain: "flare", address: "" });
    // The new row has an id of its own.
    expect(split.trustee.map((row) => row.id)).not.toContain(more.trustee[1]!.id);
    // The rows that were there are untouched.
    expect(more.trustee[0]).toEqual(split.trustee[0]);
    expect(more.trustee[2]).toEqual(split.trustee[1]);
  });

  test("nothing can be added before a structure is chosen", () => {
    expect(canAddMore(emptyWalletDraft(), "treasury")).toBe(false);
    expect(addTrusteeRow(emptyWalletDraft(), "treasury")).toEqual(emptyWalletDraft());
  });

  test("an extra wallet can be removed; the last one of a kind stays", () => {
    const full = fullSplitDraft();
    const [first, second] = full.trustee;

    const oneLeft = removeTrusteeRow(full, second!.id);
    expect(oneLeft.trustee.map((row) => row.id)).toEqual([first!.id, full.trustee[2]!.id]);
    // A beneficiary's address is not touched by it.
    expect(oneLeft.beneficiaries).toEqual(full.beneficiaries);

    expect(removeTrusteeRow(oneLeft, first!.id)).toBe(oneLeft);
    // The actions wallet is the only one of its kind.
    expect(removeTrusteeRow(oneLeft, oneLeft.trustee[1]!.id)).toBe(oneLeft);
    // An id that is not there changes nothing.
    expect(removeTrusteeRow(oneLeft, "no-such-row")).toBe(oneLeft);
  });

  test("a row is updated in place", () => {
    const split = draftForStructure("split");
    const changed = updateTrusteeRow(split, split.trustee[0]!.id, { chain: "xrpl", label: "Cold" });

    expect(changed.trustee[0]).toMatchObject({ chain: "xrpl", label: "Cold" });
    expect(changed.trustee[1]).toEqual(split.trustee[1]);
  });

  test("a beneficiary's wallet is kept by the beneficiary's id, Flare by default", () => {
    const draft = updateBeneficiaryWallet(emptyWalletDraft(), "row-1", { address: A });
    const changed = updateBeneficiaryWallet(draft, "row-1", { address: B });

    expect(draft.beneficiaries["row-1"]).toEqual({ chain: "flare", address: A });
    expect(changed.beneficiaries["row-1"]).toEqual({ chain: "flare", address: B });
    expect(changed.beneficiaries["row-2"]).toBeUndefined();
  });
});

describe("wallet draft — what has to be created first", () => {
  test("lists who creates what, on which chain, for treasury + actions", () => {
    expect(walletsNeeded("split", BENEFICIARIES)).toEqual([
      { owner: "trustee", role: "treasury", chains: ["flare", "xrpl"], count: "one-or-more" },
      { owner: "trustee", role: "actions", chains: ["flare"], count: "exactly-one" },
      { owner: "row-1", role: "beneficiary", chains: ["flare"], count: "one-per-beneficiary" },
      { owner: "row-2", role: "beneficiary", chains: ["flare"], count: "one-per-beneficiary" },
    ]);
  });

  test("the one-wallet structure asks for the least", () => {
    expect(walletsNeeded("single", [BENEFICIARIES[0]!])).toEqual([
      { owner: "trustee", role: "trustee-wallet", chains: ["flare"], count: "exactly-one" },
      { owner: "row-1", role: "beneficiary", chains: ["flare"], count: "one-per-beneficiary" },
    ]);
  });

  test("nothing until a structure is chosen, or for one that does not exist", () => {
    expect(walletsNeeded(null, BENEFICIARIES)).toEqual([]);
    expect(walletsNeeded("nonsense" as "single", BENEFICIARIES)).toEqual([]);
  });
});

describe("wallet draft — what is still needed", () => {
  test("a structure just chosen lists every address, by the wallet it belongs to", () => {
    expect(stillNeeded(draftForStructure("split"), BENEFICIARIES, draftIssues(draftForStructure("split"), BENEFICIARIES))).toEqual([
      { kind: "address", wallet: { index: 0, role: "treasury", number: undefined } },
      { kind: "address", wallet: { index: 1, role: "actions", number: undefined } },
      { kind: "address", wallet: { index: 2, beneficiaryId: "row-1" } },
      { kind: "address", wallet: { index: 3, beneficiaryId: "row-2" } },
    ]);
  });

  test("nothing is listed once everything is there", () => {
    const full = fullSplitDraft();

    expect(stillNeeded(full, BENEFICIARIES, draftIssues(full, BENEFICIARIES))).toEqual([]);
  });

  test("a wrong address is not listed as missing — it is wrong where it is", () => {
    const full = fullSplitDraft();
    full.trustee[2]!.address = "0x123";

    const issues = draftIssues(full, BENEFICIARIES);

    expect(issues).toHaveLength(1);
    expect(stillNeeded(full, BENEFICIARIES, issues)).toEqual([]);
  });

  test("with several of a kind, the line says which one", () => {
    const full = fullSplitDraft();
    full.trustee[1]!.address = "";

    expect(stillNeeded(full, BENEFICIARIES, draftIssues(full, BENEFICIARIES))).toEqual([
      { kind: "address", wallet: { index: 1, role: "treasury", number: 2 } },
    ]);
  });

  test("a wallet the draft lacks altogether is passed on as the issue the domain found", () => {
    const full = fullSplitDraft();
    const missing = {
      path: "wallets",
      kind: "missing" as const,
      message: "Add at least one treasury wallet.",
      params: { role: "treasury" as const },
    };
    const issues = [...draftIssues(full, BENEFICIARIES), missing];

    expect(stillNeeded(full, BENEFICIARIES, issues)).toEqual([{ kind: "missing", issue: missing }]);
  });
});

describe("wallet draft — from what the trust has stored", () => {
  const view = {
    trustId: "trust-1",
    structure: "split" as const,
    wallets: [
      { id: "w1", role: "treasury" as const, label: "Hot", chain: "flare" as const, address: A, beneficiaryId: null, beneficiaryName: null },
      { id: "w2", role: "actions" as const, label: "", chain: "flare" as const, address: B, beneficiaryId: null, beneficiaryName: null },
      { id: "w3", role: "beneficiary" as const, label: "", chain: "flare" as const, address: C, beneficiaryId: "m1", beneficiaryName: "Ada" },
    ],
    beneficiaries: [
      { id: "m1", name: "Ada", walletAddress: C },
      { id: "m2", name: "Bo", walletAddress: null },
    ],
    complete: false,
    problems: [],
  };

  test("the trustee's wallets keep their ids; every beneficiary gets their stored address or none", () => {
    const draft = draftFromView(view);

    expect(draft.structure).toBe("split");
    expect(draft.trustee).toEqual([
      { id: "w1", role: "treasury", chain: "flare", address: A, label: "Hot" },
      { id: "w2", role: "actions", chain: "flare", address: B, label: "" },
    ]);
    expect(draft.beneficiaries).toEqual({
      m1: { chain: "flare", address: C },
      m2: { chain: "flare", address: "" },
    });
  });

  test("a trust with no structure yet gives an empty draft", () => {
    expect(
      draftFromView({ ...view, structure: null, wallets: [], beneficiaries: [], complete: false }),
    ).toEqual(emptyWalletDraft());
  });

  test("the draft turned back into rows shows each address as House stores it", () => {
    const draft = fullSplitDraft();
    // Typed in lowercase: no checksum to check, stored checksummed.
    draft.trustee[2]!.address = A.toLowerCase();

    const rows = draftWalletRows(draft, BENEFICIARIES);

    expect(rows.map((row) => [row.role, row.address])).toEqual([
      ["treasury", A],
      ["treasury", X],
      ["actions", A],
      ["beneficiary", C],
      ["beneficiary", D],
    ]);
    expect(rows[3]).toMatchObject({ beneficiaryId: "row-1", beneficiaryName: "Ada" });
    expect(rows[0]).toMatchObject({ label: "Hot", beneficiaryId: null, beneficiaryName: null });
  });

  test("nothing is shown before a structure is chosen", () => {
    expect(draftWalletRows(emptyWalletDraft(), BENEFICIARIES)).toEqual([]);
  });
});
