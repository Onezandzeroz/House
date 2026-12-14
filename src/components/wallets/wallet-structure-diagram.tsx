"use client";

import type { ReactNode } from "react";
import { KeyRound, Wallet } from "lucide-react";

import { chainName } from "@/server/domain/address";
import {
  WalletRole,
  WalletSlotCount,
  WalletUse,
  walletStructure,
  type WalletRow,
  type WalletSlot,
} from "@/server/domain/wallet-structures";

/**
 * WalletStructureDiagram — the picture of a wallet structure: who holds
 * the keys to each wallet, what it is for, and what House may ever do
 * with it. The same drawing serves three places:
 *
 *   - the structure cards on the onboarding page (`compact`, no wallets),
 *   - the review page and the Wallets tab (with the trust's addresses),
 *   - the docs (`docs/wallet-structures.md` has it as Mermaid).
 *
 * It draws what the structure says and nothing else. "Reserved for House"
 * marks the one wallet a later step may use for Flare rewards, once the
 * trustee and every beneficiary have approved; nothing acts on any
 * wallet today.
 */

/** One wallet box, whatever it was drawn from. */
interface Box {
  key: string;
  title: string;
  chain: string;
  /** undefined: not shown (the compact cards). null: asked for, not given. */
  address?: string | null;
  /** What it holds, in the structure's words. */
  detail?: string;
  slot: WalletSlot;
}

export interface WalletStructureDiagramProps {
  structure: string;
  /**
   * The trust's stored wallets. Given, every wallet gets a box of its own
   * with its address, and a wallet the structure needs but the trust
   * lacks is drawn as "No address yet".
   */
  wallets?: readonly WalletRow[];
  /**
   * The beneficiaries, by id. Given, there is one approval box per
   * beneficiary; left out, one box says "one per beneficiary".
   */
  beneficiaries?: ReadonlyArray<{ id: string; name: string }>;
  /** Small, for the structure cards. */
  compact?: boolean;
}

/** What House may ever do with a wallet, in a few words. */
function useLine(slot: WalletSlot, compact: boolean): string {
  if (slot.use === WalletUse.ReadOnly) return "House only reads.";
  return compact
    ? "Reserved for House: Flare rewards, after approvals."
    : "Reserved for House: Flare rewards only, and only after the trustee and every beneficiary have approved. Nothing acts on it today.";
}

export function WalletStructureDiagram({
  structure,
  wallets,
  beneficiaries = [],
  compact = false,
}: WalletStructureDiagramProps) {
  const definition = walletStructure(structure);
  if (!definition) return null;

  const chainsOf = (slot: WalletSlot) => slot.chains.map(chainName).join(" or ");
  const howMany = (slot: WalletSlot) =>
    slot.count === WalletSlotCount.OneOrMore ? "one or more" : null;

  const boxes: Box[] = [];

  // The trustee's wallets: one box per stored wallet, or one per slot.
  for (const slot of definition.slots) {
    if (slot.controlledBy !== "trustee") continue;
    const own = wallets?.filter((wallet) => wallet.role === slot.role);
    if (own && own.length > 0) {
      for (const wallet of own) {
        boxes.push({
          key: wallet.id,
          // A named wallet still says what kind it is.
          title: wallet.label ? `${slot.title} · ${wallet.label}` : slot.title,
          chain: chainName(wallet.chain),
          address: wallet.address,
          slot,
        });
      }
      continue;
    }
    boxes.push({
      key: slot.role,
      title: slot.title,
      chain: [chainsOf(slot), howMany(slot)].filter(Boolean).join(" · "),
      address: own ? null : undefined,
      detail: compact ? slot.holds : undefined,
      slot,
    });
  }

  // Every beneficiary's own wallet.
  const approvalSlot = definition.slots.find(
    (slot) => slot.controlledBy === "beneficiary",
  );
  if (approvalSlot) {
    if (beneficiaries.length > 0) {
      for (const beneficiary of beneficiaries) {
        const own = wallets?.find(
          (wallet) =>
            wallet.role === WalletRole.Beneficiary &&
            wallet.beneficiaryId === beneficiary.id,
        );
        boxes.push({
          key: `beneficiary-${beneficiary.id}`,
          title: `${beneficiary.name}'s ${approvalSlot.title.toLowerCase()}`,
          chain: chainName(own?.chain ?? approvalSlot.chains[0]),
          address: own ? own.address : wallets ? null : undefined,
          slot: approvalSlot,
        });
      }
    } else {
      boxes.push({
        key: approvalSlot.role,
        title: approvalSlot.title,
        chain: [chainsOf(approvalSlot), "one per beneficiary"].join(" · "),
        detail: compact ? approvalSlot.holds : undefined,
        slot: approvalSlot,
      });
    }
  }

  const trusteeBoxes = boxes.filter((box) => box.slot.controlledBy === "trustee");
  const approvalBoxes = boxes.filter((box) => box.slot.controlledBy === "beneficiary");

  return (
    <figure
      aria-label={`${definition.name} — wallet structure`}
      className={
        compact ? "flex flex-col gap-2" : "rounded-lg border border-border/60 bg-muted/20 p-4"
      }
    >
      {!compact && (
        <figcaption className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-serif text-base font-semibold text-foreground">
            {definition.name}
          </span>
          <span className="text-[11px] text-muted-foreground">{definition.tagline}</span>
        </figcaption>
      )}

      <div
        className={`grid gap-3 ${compact ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"}`}
      >
        <div className="flex flex-col gap-2">
          <GroupHeading icon={<Wallet className="size-3.5" aria-hidden />} compact={compact}>
            The trustee holds the keys
          </GroupHeading>
          {trusteeBoxes.map((box) => (
            <WalletBox key={box.key} box={box} compact={compact} />
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <GroupHeading icon={<KeyRound className="size-3.5" aria-hidden />} compact={compact}>
            Each beneficiary holds their own
          </GroupHeading>
          {approvalBoxes.map((box) => (
            <WalletBox key={box.key} box={box} compact={compact} />
          ))}
        </div>
      </div>

      {!compact && (
        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          Addresses are public. House never holds a key, and it cannot see
          who holds the keys to an address.
        </p>
      )}
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------

function GroupHeading({
  icon,
  compact,
  children,
}: {
  icon: ReactNode;
  compact: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex items-center gap-1.5 font-semibold uppercase tracking-widest text-muted-foreground ${
        compact ? "text-[9px]" : "text-[10px]"
      }`}
    >
      {icon}
      {children}
    </div>
  );
}

function WalletBox({ box, compact }: { box: Box; compact: boolean }) {
  /** The one wallet a later step may use for rewards. */
  const reserved = box.slot.use !== WalletUse.ReadOnly;
  return (
    <div
      className={`rounded-lg border bg-card ${
        reserved ? "border-primary/60" : "border-border/60"
      } ${compact ? "px-3 py-2" : "px-4 py-3"}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className={`font-semibold text-foreground ${compact ? "text-xs" : "text-sm"}`}>
          {box.title}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
          {box.chain}
        </span>
      </div>

      {box.detail && (
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{box.detail}</p>
      )}

      {box.address !== undefined && !compact && (
        <p
          className={`mt-1.5 break-all font-mono text-xs ${
            box.address === null ? "italic text-muted-foreground/70" : "text-foreground/90"
          }`}
        >
          {box.address === null ? "No address yet" : box.address}
        </p>
      )}

      <p
        className={`mt-1.5 leading-relaxed ${compact ? "text-[10px]" : "text-[11px]"} ${
          reserved ? "text-primary" : "text-muted-foreground"
        }`}
      >
        {useLine(box.slot, compact)}
      </p>
    </div>
  );
}
