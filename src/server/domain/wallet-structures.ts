import { z } from "zod";

import {
  AddressChain,
  addressProblemMessage,
  chainName,
  checkAddress,
  type AddressProblem,
} from "./address";

/**
 * Wallet structures — which wallets a trust has, who holds their keys,
 * and what House is ever allowed to do with each.
 *
 * A trust's public addresses are only known once the trust is created, so
 * the platform cannot know them beforehand. What it can do is keep a few
 * clear structures ready, let the person creating the trust choose one,
 * and take an address for every wallet the structure needs. The diagrams
 * are in `docs/wallet-structures.md`.
 *
 * The rules the structures encode (the owner's decisions, 2026-12-14):
 *
 *   - The trust is managed by its trustee alone, and the wallets holding
 *     the trust's value are the trustee's.
 *   - Before a trust may run in autonomous mode, the trustee AND every
 *     beneficiary must approve. Each beneficiary approves from a wallet of
 *     their own, so every beneficiary has one.
 *   - The first things House will ever do on a chain are Flare rewards
 *     (wrap/unwrap FLR, delegate, claim). So each structure has exactly
 *     one wallet House may act on, and that wallet is on Flare.
 *
 * Nothing can act yet. "House may act" states an intent that later steps
 * must honour: the wallet marked for rewards is the only address an
 * automatic mode may ever touch, only for rewards, and only after the
 * approvals above. Every other wallet is read-only for good.
 *
 * Pure: no network, no database. The server uses it to check what it is
 * given; onboarding uses it to draw the structures and to check addresses
 * as they are typed.
 */

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

/** The structures a trust can be set up with. */
export const WalletStructureId = {
  /** One trustee wallet that holds everything and earns the rewards. */
  Single: "single",
  /** What the trust keeps, held apart from the wallet that earns rewards. */
  Split: "split",
} as const;
export type WalletStructureId =
  (typeof WalletStructureId)[keyof typeof WalletStructureId];

/** What a wallet is for, by its role in the structure. */
export const WalletRole = {
  /** Structure "single": the trustee's one wallet. Holds the assets and earns the rewards. */
  TrusteeWallet: "trustee-wallet",
  /** Structure "split": holds the trust's value. House only reads it. */
  Treasury: "treasury",
  /** Structure "split": holds what the Flare rewards need. The one wallet House may act on. */
  Actions: "actions",
  /** A beneficiary's own wallet. Their approval of autonomous mode is signed from here. */
  Beneficiary: "beneficiary",
} as const;
export type WalletRole = (typeof WalletRole)[keyof typeof WalletRole];

/** What House may ever do with a wallet. */
export const WalletUse = {
  /** House reads what the chain says about it. Nothing more, ever. */
  ReadOnly: "read-only",
  /** House may one day act on it: Flare rewards only, after the trustee
   *  and every beneficiary have approved. */
  RewardsAfterApproval: "rewards-after-approval",
} as const;
export type WalletUse = (typeof WalletUse)[keyof typeof WalletUse];

/** How many wallets a structure needs in one role. */
export const WalletSlotCount = {
  ExactlyOne: "exactly-one",
  OneOrMore: "one-or-more",
  OnePerBeneficiary: "one-per-beneficiary",
} as const;
export type WalletSlotCount =
  (typeof WalletSlotCount)[keyof typeof WalletSlotCount];

/** Whose keys a wallet is held with. */
export type WalletController = "trustee" | "beneficiary";

// ---------------------------------------------------------------------------
// The structures
// ---------------------------------------------------------------------------

/** One kind of wallet in a structure. */
export interface WalletSlot {
  role: WalletRole;
  /** Whose keys it is. */
  controlledBy: WalletController;
  count: WalletSlotCount;
  /** The chains this wallet may be on. */
  chains: readonly AddressChain[];
  /**
   * Short name, e.g. "Treasury wallet", used in the English messages
   * below. The words a screen shows are the texts "wallets.slots.*".
   */
  title: string;
  use: WalletUse;
}

/** A complete structure: the wallets a trust needs and what each is for. */
export interface WalletStructure {
  id: WalletStructureId;
  /**
   * Used in the English messages below. What a screen shows — the name,
   * the line on what sets the structure apart, and who it suits — is the
   * texts "wallets.structures.<id>.*".
   */
  name: string;
  slots: readonly WalletSlot[];
}

/** Every beneficiary's wallet, in every structure. */
const BENEFICIARY_SLOT: WalletSlot = {
  role: WalletRole.Beneficiary,
  controlledBy: "beneficiary",
  count: WalletSlotCount.OnePerBeneficiary,
  chains: [AddressChain.Flare],
  title: "Approval wallet",
  use: WalletUse.ReadOnly,
};

export const WALLET_STRUCTURES: readonly WalletStructure[] = [
  {
    id: WalletStructureId.Single,
    name: "One wallet",
    slots: [
      {
        role: WalletRole.TrusteeWallet,
        controlledBy: "trustee",
        count: WalletSlotCount.ExactlyOne,
        chains: [AddressChain.Flare],
        title: "Trust wallet",
        use: WalletUse.RewardsAfterApproval,
      },
      BENEFICIARY_SLOT,
    ],
  },
  {
    id: WalletStructureId.Split,
    name: "Treasury + actions",
    slots: [
      {
        role: WalletRole.Treasury,
        controlledBy: "trustee",
        count: WalletSlotCount.OneOrMore,
        chains: [AddressChain.Flare, AddressChain.Xrpl],
        title: "Treasury wallet",
        use: WalletUse.ReadOnly,
      },
      {
        role: WalletRole.Actions,
        controlledBy: "trustee",
        count: WalletSlotCount.ExactlyOne,
        chains: [AddressChain.Flare],
        title: "Actions wallet",
        use: WalletUse.RewardsAfterApproval,
      },
      BENEFICIARY_SLOT,
    ],
  },
];

/**
 * The structure with this id, or undefined when there is none. Takes any
 * string: a stored structure id is a plain column.
 */
export function walletStructure(id: string): WalletStructure | undefined {
  return WALLET_STRUCTURES.find((structure) => structure.id === id);
}

/** The slot a structure gives a role, or undefined when it has none. */
export function walletSlot(
  structure: string,
  role: WalletRole,
): WalletSlot | undefined {
  return walletStructure(structure)?.slots.find((slot) => slot.role === role);
}

/**
 * The wallets House may ever act on under a structure. Exactly one, and
 * it is on Flare; a structure that breaks this must not ship.
 */
export function walletsHouseMayActOn(structure: string): readonly WalletSlot[] {
  return (
    walletStructure(structure)?.slots.filter(
      (slot) => slot.use === WalletUse.RewardsAfterApproval,
    ) ?? []
  );
}

// ---------------------------------------------------------------------------
// What a trust submits
// ---------------------------------------------------------------------------

/** A beneficiary as the validation needs them: an id to link by and a name to mention. */
export interface WalletBeneficiary {
  id: string;
  name: string;
}

export const WalletEntrySchema = z.object({
  role: z.enum(WalletRole),
  /** The beneficiary this wallet belongs to. Required for a beneficiary's wallet, absent otherwise. */
  beneficiaryId: z.string().min(1).max(64).optional(),
  chain: z.enum(AddressChain),
  address: z.string().min(1).max(64),
  /** Optional name of the trustee's choosing, e.g. "Ledger — XRPL". */
  label: z.string().max(40).optional(),
});
export type WalletEntry = z.infer<typeof WalletEntrySchema>;

/** Which structure a trust uses, and one entry per wallet it needs. */
export const WalletSetupSchema = z.object({
  structure: z.enum(WalletStructureId),
  wallets: z.array(WalletEntrySchema),
});
export type WalletSetup = z.infer<typeof WalletSetupSchema>;

// ---------------------------------------------------------------------------
// What a trust has stored
// ---------------------------------------------------------------------------

/** One of a trust's wallets as House keeps and shows it. */
export interface WalletRow {
  id: string;
  role: WalletRole;
  /** The trustee's name for it, or "" when none was given. */
  label: string;
  chain: AddressChain;
  /** The public address in the form House stores it. */
  address: string;
  /** The beneficiary it belongs to, for an approval wallet; else null. */
  beneficiaryId: string | null;
  beneficiaryName: string | null;
}

/**
 * A trust's wallet setup as the API returns it: the structure, every
 * stored wallet, and every beneficiary with the address of their wallet.
 *
 * `structure` is null for a trust that has not chosen one yet — every
 * trust created before wallet structures existed. `complete` is true only
 * when the stored wallets are exactly what the structure needs.
 * `problems` names anything stored that House cannot read back.
 */
export interface WalletSetupView {
  trustId: string;
  structure: WalletStructureId | null;
  wallets: WalletRow[];
  beneficiaries: Array<{
    id: string;
    name: string;
    walletAddress: string | null;
  }>;
  complete: boolean;
  problems: string[];
}

// ---------------------------------------------------------------------------
// Recommendation
// ---------------------------------------------------------------------------

/** What onboarding already knows when the structure is chosen. */
export interface WalletCriteria {
  /** Beneficiaries named so far. */
  beneficiaryCount: number;
  /** The trust type chosen on the first page. */
  trustType: string;
}

/** Why a structure is recommended. A screen words it: "wallets.recommend.*". */
export const WalletRecommendationReason = {
  /** Two or more beneficiaries. */
  Beneficiaries: "beneficiaries",
  /** An investment club. */
  Club: "club",
  /** Everything on Flare and at most one beneficiary. */
  Single: "single",
} as const;
export type WalletRecommendationReason =
  (typeof WalletRecommendationReason)[keyof typeof WalletRecommendationReason];

/**
 * The structure to point at first, and why, given what was answered
 * before. A recommendation only: both structures can always be chosen,
 * and nothing is chosen until the person creating the trust chooses.
 *
 * `reasonCode` is why, as a word a screen can look up; `reason` says it
 * in English.
 */
export function recommendWalletStructure(criteria: WalletCriteria): {
  id: WalletStructureId;
  reasonCode: WalletRecommendationReason;
  /** How many beneficiaries the advice rests on. */
  beneficiaryCount: number;
  reason: string;
} {
  if (criteria.beneficiaryCount >= 2) {
    return {
      id: WalletStructureId.Split,
      reasonCode: WalletRecommendationReason.Beneficiaries,
      beneficiaryCount: criteria.beneficiaryCount,
      reason: `${criteria.beneficiaryCount} beneficiaries depend on this trust. Keep the wallet that acts apart from what it holds.`,
    };
  }
  if (criteria.trustType === "investment-club") {
    return {
      id: WalletStructureId.Split,
      reasonCode: WalletRecommendationReason.Club,
      beneficiaryCount: criteria.beneficiaryCount,
      reason: "Several members' money. Keep the wallet that acts apart from what it holds.",
    };
  }
  return {
    id: WalletStructureId.Single,
    reasonCode: WalletRecommendationReason.Single,
    beneficiaryCount: criteria.beneficiaryCount,
    reason:
      "Everything on Flare and at most one beneficiary: one wallet is enough to start with.",
  };
}

// The list of wallets to create first is drawn by the screen from the
// structure's slots (`walletsNeeded` in src/components/wallets/), so that
// it can be said in the reader's language.

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/** What is wrong with a submitted setup. */
export const WalletIssueKind = {
  Structure: "structure",
  /** A wallet the structure needs is not there. */
  Missing: "missing",
  /** Too many of a kind that allows one. */
  Count: "count",
  /** A role the structure does not have. */
  Role: "role",
  /** The wallet is on a chain the structure does not allow there. */
  Chain: "chain",
  /** The address is not well-formed for its chain. */
  Address: "address",
  /** The same address is used more than once. */
  Duplicate: "duplicate",
  /** Linked to the wrong beneficiary, or to none. */
  Beneficiary: "beneficiary",
  /** A name that is too long. */
  Label: "label",
} as const;
export type WalletIssueKind =
  (typeof WalletIssueKind)[keyof typeof WalletIssueKind];

export interface WalletIssue {
  /** Where it is: `structure`, `wallets`, `wallets[2].address`. */
  path: string;
  kind: WalletIssueKind;
  /** What is wrong, in English words. */
  message: string;
  /** What it is about, so a screen can say it in any language. */
  params: WalletIssueParams;
}

/**
 * What an issue is about. Together with `kind` it says everything the
 * English message says, as values instead of words. The screens word
 * them in messages/da.json and en.json ("wallets.issues.*").
 */
export interface WalletIssueParams {
  /** An id that is not a structure, or a role the structure does not have. */
  id?: string;
  /** The structure the wallet belongs to. */
  structure?: WalletStructureId;
  /** The wallet it is about, by its role in the structure. */
  role?: WalletRole;
  /** The chain a wallet was put on, and the ones its role allows. */
  chain?: AddressChain;
  allowedChains?: readonly AddressChain[];
  /** What is wrong with a beneficiary link: it was not said whose wallet
   * it is, the beneficiary is not on the trust, or a trustee's wallet was
   * linked to one. */
  beneficiary?: "unnamed" | "unknown" | "trustee";
  /** The beneficiary it is about. */
  beneficiaryId?: string;
  /** How many there are, where the structure allows fewer. */
  count?: number;
  /** The longest a name may be. */
  max?: number;
  /** Why an address was refused. */
  reason?: AddressProblem;
  /** The other wallet that has the same address. */
  other?: {
    index: number;
    role?: WalletRole;
    beneficiaryId?: string;
    label?: string;
  };
}

/**
 * Check a submitted setup against its structure and the trust's
 * beneficiaries. Returns every problem found; an empty list means the
 * setup is complete and may be stored.
 *
 * It checks, for every wallet, that its role belongs to the structure,
 * its chain is one the role allows, and its address is well-formed. It
 * checks that every wallet the structure needs is there exactly as often
 * as the structure needs it, that every beneficiary has their wallet, and
 * that no address is used twice.
 *
 * Takes what `WalletSetupSchema` accepts. Parse with zod first when the
 * input comes from outside; this adds the checks zod cannot make.
 */
export function validateWalletSetup(
  setup: WalletSetup,
  beneficiaries: readonly WalletBeneficiary[],
): WalletIssue[] {
  const issues: WalletIssue[] = [];
  const structure = walletStructure(setup.structure);
  if (!structure) {
    return [
      {
        path: "structure",
        kind: WalletIssueKind.Structure,
        message: `"${setup.structure}" is not a wallet structure.`,
        params: { id: setup.structure },
      },
    ];
  }

  const at = (index: number) => `wallets[${index}]`;
  const lower = (text: string) => text.toLowerCase();

  // 1. Each wallet on its own.
  const checked: Array<{
    index: number;
    entry: WalletEntry;
    slot: WalletSlot | undefined;
    /** The address as House stores it; null when it was refused. */
    address: string | null;
  }> = [];

  setup.wallets.forEach((entry, index) => {
    const slot = structure.slots.find((candidate) => candidate.role === entry.role);
    if (!slot) {
      issues.push({
        path: `${at(index)}.role`,
        kind: WalletIssueKind.Role,
        message: `"${structure.name}" has no wallet called "${entry.role}".`,
        params: { structure: structure.id, id: entry.role },
      });
    } else if (!slot.chains.includes(entry.chain)) {
      issues.push({
        path: `${at(index)}.chain`,
        kind: WalletIssueKind.Chain,
        message: `The ${lower(slot.title)} must be on ${slot.chains.map(chainName).join(" or ")}, not ${chainName(entry.chain)}.`,
        params: {
          structure: structure.id,
          role: slot.role,
          chain: entry.chain,
          allowedChains: slot.chains,
        },
      });
    }

    const check = checkAddress(entry.chain, entry.address);
    if (!check.ok) {
      issues.push({
        path: `${at(index)}.address`,
        kind: WalletIssueKind.Address,
        message: addressProblemMessage(check.reason, entry.chain),
        params: { reason: check.reason, chain: entry.chain },
      });
    }

    if ((entry.label?.length ?? 0) > 40) {
      issues.push({
        path: `${at(index)}.label`,
        kind: WalletIssueKind.Label,
        message: "Keep the name under 40 characters.",
        params: { max: 40 },
      });
    }

    if (slot?.controlledBy === "beneficiary") {
      if (!entry.beneficiaryId) {
        issues.push({
          path: `${at(index)}.beneficiaryId`,
          kind: WalletIssueKind.Beneficiary,
          message: `Say which beneficiary the ${lower(slot.title)} belongs to.`,
          params: { role: slot.role, beneficiary: "unnamed" },
        });
      } else if (!beneficiaries.some((b) => b.id === entry.beneficiaryId)) {
        issues.push({
          path: `${at(index)}.beneficiaryId`,
          kind: WalletIssueKind.Beneficiary,
          message: "That beneficiary is not on the trust.",
          params: { role: slot.role, beneficiary: "unknown", beneficiaryId: entry.beneficiaryId },
        });
      }
    } else if (entry.beneficiaryId) {
      issues.push({
        path: `${at(index)}.beneficiaryId`,
        kind: WalletIssueKind.Beneficiary,
        message: "The trustee's wallets cannot belong to a beneficiary.",
        params: { role: slot?.role, beneficiary: "trustee", beneficiaryId: entry.beneficiaryId },
      });
    }

    checked.push({ index, entry, slot, address: check.ok ? check.address : null });
  });

  // 2. Every wallet the structure needs, as often as it needs it.
  for (const slot of structure.slots) {
    const found = checked.filter((wallet) => wallet.slot === slot);

    if (slot.count === WalletSlotCount.OnePerBeneficiary) {
      for (const beneficiary of beneficiaries) {
        const own = found.filter(
          (wallet) => wallet.entry.beneficiaryId === beneficiary.id,
        );
        if (own.length === 0) {
          issues.push({
            path: "wallets",
            kind: WalletIssueKind.Missing,
            message: `Add an ${lower(slot.title)} for ${beneficiary.name}.`,
            params: { structure: structure.id, role: slot.role, beneficiaryId: beneficiary.id },
          });
        } else if (own.length > 1) {
          issues.push({
            path: at(own[1].index),
            kind: WalletIssueKind.Count,
            message: `${beneficiary.name} has one ${lower(slot.title)}, not ${own.length}.`,
            params: { role: slot.role, beneficiaryId: beneficiary.id, count: own.length },
          });
        }
      }
      continue;
    }

    if (found.length === 0) {
      issues.push({
        path: "wallets",
        kind: WalletIssueKind.Missing,
        message: `Add ${slot.count === WalletSlotCount.OneOrMore ? "at least one" : "the"} ${lower(slot.title)}.`,
        params: { structure: structure.id, role: slot.role },
      });
    } else if (slot.count === WalletSlotCount.ExactlyOne && found.length > 1) {
      issues.push({
        path: at(found[1].index),
        kind: WalletIssueKind.Count,
        message: `"${structure.name}" has one ${lower(slot.title)}, not ${found.length}.`,
        params: { structure: structure.id, role: slot.role, count: found.length },
      });
    }
  }

  // 3. No address twice. A wallet is one address whoever it belongs to.
  //    Every wallet that shares an address with another is told which
  //    one: in a form there is no first and second, only the field
  //    someone is looking at.
  const byAddress = new Map<string, typeof checked>();
  for (const wallet of checked) {
    if (wallet.address === null) continue;
    const key = `${wallet.entry.chain}:${wallet.address}`;
    const group = byAddress.get(key);
    if (group) group.push(wallet);
    else byAddress.set(key, [wallet]);
  }
  for (const group of byAddress.values()) {
    if (group.length < 2) continue;
    for (const wallet of group) {
      const other = group.find((candidate) => candidate !== wallet)!;
      issues.push({
        path: `${at(wallet.index)}.address`,
        kind: WalletIssueKind.Duplicate,
        message: `This address is also ${walletName(other, beneficiaries)}.`,
        params: {
          role: wallet.slot?.role,
          other: {
            index: other.index,
            role: other.slot?.role,
            beneficiaryId: other.entry.beneficiaryId,
            label: other.entry.label,
          },
        },
      });
    }
  }

  return issues;
}

/**
 * A wallet as a person can tell it from the others: "another actions
 * wallet", "the treasury wallet \"Cold\"", "Ada's approval wallet".
 */
function walletName(
  wallet: { entry: WalletEntry; slot: WalletSlot | undefined },
  beneficiaries: readonly WalletBeneficiary[],
): string {
  const title = (wallet.slot?.title ?? "wallet").toLowerCase();
  if (wallet.slot?.controlledBy === "beneficiary") {
    const owner = beneficiaries.find((b) => b.id === wallet.entry.beneficiaryId)?.name;
    return owner ? `${owner}'s ${title}` : `another ${title}`;
  }
  const named = wallet.entry.label?.trim();
  return named ? `the ${title} "${named}"` : `another ${title}`;
}

/** True when `validateWalletSetup` finds nothing wrong. */
export function isWalletSetupValid(
  setup: WalletSetup,
  beneficiaries: readonly WalletBeneficiary[],
): boolean {
  return validateWalletSetup(setup, beneficiaries).length === 0;
}

/**
 * The setup as House stores it: every address in the form `checkAddress`
 * keeps it in. Call it after `validateWalletSetup` found nothing wrong;
 * an address that is not well-formed is left as it came.
 */
export function normalizedWalletSetup(setup: WalletSetup): WalletSetup {
  return {
    structure: setup.structure,
    wallets: setup.wallets.map((wallet) => {
      const check = checkAddress(wallet.chain, wallet.address);
      return check.ok ? { ...wallet, address: check.address } : wallet;
    }),
  };
}
