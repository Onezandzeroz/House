/**
 * The wallet setup while it is being typed in.
 *
 * Onboarding and the Wallets tab show the same thing: a structure, the
 * trustee's wallets, and one wallet per beneficiary. This module keeps
 * that draft and turns it into what the server validates and stores. It
 * holds the rules themselves nowhere — those live in the domain
 * (`@/server/domain/wallet-structures`), and every draft is checked
 * against them before it can be saved.
 */

import { AddressChain, checkAddress } from "@/server/domain/address";
import {
  WalletRole,
  WalletSlotCount,
  validateWalletSetup,
  walletSlot,
  walletStructure,
  type WalletBeneficiary,
  type WalletEntry,
  type WalletIssue,
  type WalletRow,
  type WalletSetup,
  type WalletSetupView,
  type WalletStructureId,
} from "@/server/domain/wallet-structures";

// A beneficiary as the wallet rules name them — an id to link by and a
// name to show — so the forms need only this module to ask for one.
export type { WalletBeneficiary };

/** One of the trustee's wallets while it is typed in. */
export interface TrusteeWalletRow {
  /** Client-side id, so the row keeps its identity while edited. */
  id: string;
  role: WalletRole;
  chain: AddressChain;
  address: string;
  /** The trustee's name for it; "" when none was given. */
  label: string;
}

export interface WalletDraft {
  /** The structure chosen, or null until someone chooses one. */
  structure: WalletStructureId | null;
  /** The trustee's wallets, created to match the structure. */
  trustee: TrusteeWalletRow[];
  /** A beneficiary's wallet, by beneficiary id. */
  beneficiaries: Record<string, { chain: AddressChain; address: string }>;
}

function newRowId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `wallet-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** A draft with nothing chosen and nothing typed. */
export function emptyWalletDraft(): WalletDraft {
  return { structure: null, trustee: [], beneficiaries: {} };
}

/** One empty row for each of the structure's trustee wallets. */
/** One empty row for each of the structure's trustee wallets. */
function trusteeRowsFor(id: WalletStructureId): TrusteeWalletRow[] {
  const structure = walletStructure(id);
  if (!structure) return [];
  return structure.slots
    .filter((slot) => slot.controlledBy === "trustee")
    .map((slot) => ({
      id: newRowId(),
      role: slot.role,
      chain: slot.chains[0],
      address: "",
      label: "",
    }));
}

/** A fresh draft for a structure. Beneficiary wallets carry over when the
 *  structure is switched: they are the same in every structure. */
export function draftForStructure(structure: WalletStructureId): WalletDraft {
  return {
    structure,
    trustee: trusteeRowsFor(structure),
    beneficiaries: {},
  };
}

/** The draft with another structure. What the trustee typed is not kept:
 *  the two structures do not have the same wallets. */
export function switchDraftStructure(
  draft: WalletDraft,
  structure: WalletStructureId,
): WalletDraft {
  if (draft.structure === structure) return draft;
  return {
    structure,
    trustee: trusteeRowsFor(structure),
    beneficiaries: draft.beneficiaries,
  };
}

/** True when the structure lets the trustee have more than one of a role. */
export function canAddMore(draft: WalletDraft, role: WalletRole): boolean {
  return (
    draft.structure !== null &&
    walletSlot(draft.structure, role)?.count === WalletSlotCount.OneOrMore
  );
}

/**
 * One more wallet of a role the structure allows several of. It goes in
 * right after the last wallet of that role, so wallets of a kind stay
 * together on the page.
 */
export function addTrusteeRow(draft: WalletDraft, role: WalletRole): WalletDraft {
  if (!canAddMore(draft, role)) return draft;
  const slot = walletSlot(draft.structure!, role)!;
  const row: TrusteeWalletRow = {
    id: newRowId(),
    role,
    chain: slot.chains[0],
    address: "",
    label: "",
  };
  let after = -1;
  draft.trustee.forEach((candidate, index) => {
    if (candidate.role === role) after = index;
  });
  const trustee = [...draft.trustee];
  trustee.splice(after + 1, 0, row);
  return { ...draft, trustee };
}

/**
 * Take a trustee's wallet away. The last one of a role stays: the
 * structure needs at least one, and an empty row is how it is asked for.
 */
export function removeTrusteeRow(draft: WalletDraft, rowId: string): WalletDraft {
  const row = draft.trustee.find((candidate) => candidate.id === rowId);
  if (!row) return draft;
  const ofRole = draft.trustee.filter((candidate) => candidate.role === row.role);
  if (ofRole.length <= 1) return draft;
  return { ...draft, trustee: draft.trustee.filter((candidate) => candidate.id !== rowId) };
}

export function updateTrusteeRow(
  draft: WalletDraft,
  rowId: string,
  patch: Partial<Pick<TrusteeWalletRow, "chain" | "address" | "label">>,
): WalletDraft {
  return {
    ...draft,
    trustee: draft.trustee.map((row) => (row.id === rowId ? { ...row, ...patch } : row)),
  };
}

export function updateBeneficiaryWallet(
  draft: WalletDraft,
  beneficiaryId: string,
  patch: { chain?: AddressChain; address?: string },
): WalletDraft {
  return {
    ...draft,
    beneficiaries: {
      ...draft.beneficiaries,
      [beneficiaryId]: {
        chain: patch.chain ?? draft.beneficiaries[beneficiaryId]?.chain ?? AddressChain.Flare,
        address: patch.address ?? draft.beneficiaries[beneficiaryId]?.address ?? "",
      },
    },
  };
}

/**
 * The draft as the server takes it: the trustee's wallets first, then one
 * wallet per beneficiary, in the order given. Null until a structure is
 * chosen.
 */
export function draftToSetup(
  draft: WalletDraft,
  beneficiaries: readonly WalletBeneficiary[],
): WalletSetup | null {
  if (draft.structure === null) return null;
  const trustee: WalletEntry[] = draft.trustee.map((row) => ({
    role: row.role,
    chain: row.chain,
    address: row.address,
    ...(row.label.trim() ? { label: row.label.trim() } : {}),
  }));
  const own: WalletEntry[] = beneficiaries.map((beneficiary) => ({
    role: WalletRole.Beneficiary,
    beneficiaryId: beneficiary.id,
    chain: draft.beneficiaries[beneficiary.id]?.chain ?? AddressChain.Flare,
    address: draft.beneficiaries[beneficiary.id]?.address ?? "",
  }));
  return { structure: draft.structure, wallets: [...trustee, ...own] };
}

/** Everything wrong with the draft, in the domain's words. Empty when it can be saved. */
export function draftIssues(
  draft: WalletDraft,
  beneficiaries: readonly WalletBeneficiary[],
): WalletIssue[] {
  const setup = draftToSetup(draft, beneficiaries);
  return setup ? validateWalletSetup(setup, beneficiaries) : [];
}

/** True when a structure is chosen and nothing is wrong with the draft. */
export function isWalletDraftValid(
  draft: WalletDraft,
  beneficiaries: readonly WalletBeneficiary[],
): boolean {
  return draft.structure !== null && draftIssues(draft, beneficiaries).length === 0;
}

/** Which wallet something is about, so a screen can name it in its reader's language. */
export interface WalletRef {
  /** Its place among the wallets the rules check: the trustee's first, then the beneficiaries'. */
  index: number;
  /** A trustee's wallet, by its role. Not set for a beneficiary's. */
  role?: WalletRole;
  /** Its number among the trustee's wallets with the same role, from 1, when there are several. */
  number?: number;
  /** A beneficiary's wallet: whose it is. */
  beneficiaryId?: string;
}

/** A wallet that has to exist before its address can be typed in. */
export interface WalletNeeded {
  /** "trustee", or the id of the beneficiary whose wallet it is. */
  owner: "trustee" | string;
  role: WalletRole;
  /** The chains it may be on. */
  chains: readonly AddressChain[];
  /** How many of it the structure needs. */
  count: WalletSlotCount;
}

/** What the structure asks for, in the order a checklist shows it. Empty until a structure is chosen. */
export function walletsNeeded(
  structure: WalletStructureId | null,
  beneficiaries: readonly WalletBeneficiary[],
): WalletNeeded[] {
  const definition = structure === null ? undefined : walletStructure(structure);
  if (!definition) return [];
  const needed: WalletNeeded[] = [];
  for (const slot of definition.slots) {
    if (slot.count === WalletSlotCount.OnePerBeneficiary) {
      for (const beneficiary of beneficiaries) {
        needed.push({
          owner: beneficiary.id,
          role: slot.role,
          chains: slot.chains,
          count: slot.count,
        });
      }
      continue;
    }
    needed.push({ owner: "trustee", role: slot.role, chains: slot.chains, count: slot.count });
  }
  return needed;
}

/** The wallet at a place in the list the rules check: the trustee's wallets first, then the beneficiaries'. */
export function walletRef(
  draft: WalletDraft,
  beneficiaries: readonly WalletBeneficiary[],
  index: number,
): WalletRef | null {
  const row = draft.trustee[index];
  if (row) {
    const ofRole = draft.trustee.filter((candidate) => candidate.role === row.role);
    return {
      index,
      role: row.role,
      number: ofRole.length > 1 ? ofRole.indexOf(row) + 1 : undefined,
    };
  }
  const beneficiary = beneficiaries[index - draft.trustee.length];
  return beneficiary ? { index, beneficiaryId: beneficiary.id } : null;
}

/** A line of what is still needed: a wallet the structure lacks, or an address not typed in. */
export type StillNeeded =
  | { kind: "missing"; issue: WalletIssue }
  | { kind: "address"; wallet: WalletRef };

/**
 * What is still needed before the draft can be saved: every wallet the
 * structure lacks, and every address not typed in. Empty when nothing is
 * missing. Other problems — a mistyped address, a wrong chain — are shown
 * at their own field and are not repeated here.
 *
 * Each line says what is missing, not how to say it; the screen words it.
 */
export function stillNeeded(
  draft: WalletDraft,
  beneficiaries: readonly WalletBeneficiary[],
  issues: readonly WalletIssue[],
): StillNeeded[] {
  const lines: StillNeeded[] = [];
  const addresses = [
    ...draft.trustee.map((row) => row.address),
    ...beneficiaries.map(
      (beneficiary) => draft.beneficiaries[beneficiary.id]?.address ?? "",
    ),
  ];
  const told = new Set<number>();
  for (const issue of issues) {
    if (issue.path === "wallets") {
      lines.push({ kind: "missing", issue });
      continue;
    }
    // An empty address reads as "not an address" in the issues. Say
    // plainly that it is missing, and say it once per wallet.
    const match = /^wallets\[(\d+)\]\.address$/.exec(issue.path);
    if (!match) continue;
    const index = Number(match[1]);
    if (addresses[index]?.trim() !== "" || told.has(index)) continue;
    const wallet = walletRef(draft, beneficiaries, index);
    if (!wallet) continue;
    told.add(index);
    lines.push({ kind: "address", wallet });
  }
  return lines;
}

/**
 * The draft's wallets as the diagram shows them: the trustee's first,
 * then the beneficiaries', each address in the form House will store it.
 * Empty until a structure is chosen.
 */
export function draftWalletRows(
  draft: WalletDraft,
  beneficiaries: readonly WalletBeneficiary[],
): WalletRow[] {
  const setup = draftToSetup(draft, beneficiaries);
  if (!setup) return [];
  return setup.wallets.map((wallet, index) => {
    const check = checkAddress(wallet.chain, wallet.address);
    return {
      id: `draft-${index}`,
      role: wallet.role,
      label: wallet.label ?? "",
      chain: wallet.chain,
      address: check.ok ? check.address : wallet.address,
      beneficiaryId: wallet.beneficiaryId ?? null,
      beneficiaryName:
        beneficiaries.find((b) => b.id === wallet.beneficiaryId)?.name ?? null,
    };
  });
}

/** A draft that starts from what the trust has stored. */
export function draftFromView(view: WalletSetupView): WalletDraft {
  return {
    structure: view.structure,
    trustee: view.wallets
      .filter((wallet) => wallet.role !== WalletRole.Beneficiary)
      .map((wallet) => ({
        id: wallet.id,
        role: wallet.role,
        chain: wallet.chain,
        address: wallet.address,
        label: wallet.label,
      })),
    beneficiaries: Object.fromEntries(
      view.beneficiaries.map((beneficiary) => [
        beneficiary.id,
        { chain: AddressChain.Flare, address: beneficiary.walletAddress ?? "" },
      ]),
    ),
  };
}
