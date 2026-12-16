"use client";

import type { ReactNode } from "react";
import { KeyRound, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";

import { chainName } from "@/server/domain/address";
import {
  WalletRole,
  WalletSlotCount,
  WalletUse,
  walletStructure,
  type WalletRow,
  type WalletSlot,
} from "@/server/domain/wallet-structures";

import { chainsText, slotName, slotTitle, type WalletTexts } from "./wallet-texts";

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
  /** Whether the compact card says what the wallet holds. */
  saysWhatItHolds?: boolean;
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
function useLine(t: WalletTexts, slot: WalletSlot, compact: boolean): string {
  if (slot.use === WalletUse.ReadOnly) return t("useReadOnly");
  return compact ? t("useReservedShort") : t("useReservedLong");
}

export function WalletStructureDiagram({
  structure,
  wallets,
  beneficiaries = [],
  compact = false,
}: WalletStructureDiagramProps) {
  const t = useTranslations("wallets");
  const definition = walletStructure(structure);
  if (!definition) return null;

  const chainsOf = (slot: WalletSlot) => chainsText(t, slot.chains);
  const howMany = (slot: WalletSlot) =>
    slot.count === WalletSlotCount.OneOrMore ? t("countOneOrMore") : null;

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
          title: wallet.label
            ? `${slotTitle(t, slot.role)} · ${wallet.label}`
            : slotTitle(t, slot.role),
          chain: chainName(wallet.chain),
          address: wallet.address,
          slot,
        });
      }
      continue;
    }
    boxes.push({
      key: slot.role,
      title: slotTitle(t, slot.role),
      chain: [chainsOf(slot), howMany(slot)].filter(Boolean).join(" · "),
      address: own ? null : undefined,
      saysWhatItHolds: compact,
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
          title: t("walletOfBeneficiary", { name: beneficiary.name }),
          chain: chainName(own?.chain ?? approvalSlot.chains[0]),
          address: own ? own.address : wallets ? null : undefined,
          slot: approvalSlot,
        });
      }
    } else {
      boxes.push({
        key: approvalSlot.role,
        title: slotTitle(t, approvalSlot.role),
        chain: [chainsOf(approvalSlot), t("countOnePerBeneficiary")].join(" · "),
        saysWhatItHolds: compact,
        slot: approvalSlot,
      });
    }
  }

  const trusteeBoxes = boxes.filter((box) => box.slot.controlledBy === "trustee");
  const approvalBoxes = boxes.filter((box) => box.slot.controlledBy === "beneficiary");

  return (
    <figure
      aria-label={t("diagramLabel", { structure: t(`structures.${definition.id}.name`) })}
      className={
        compact ? "flex flex-col gap-2" : "rounded-lg border border-border/60 bg-muted/20 p-4"
      }
    >
      {!compact && (
        <figcaption className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-serif text-base font-semibold text-foreground">
            {t(`structures.${definition.id}.name`)}
          </span>
          <span className="text-xs text-muted-foreground">
            {t(`structures.${definition.id}.tagline`)}
          </span>
        </figcaption>
      )}

      <div
        className={`grid gap-3 ${compact ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"}`}
      >
        <div className="flex flex-col gap-2">
          <GroupHeading icon={<Wallet className="size-3.5" aria-hidden />} compact={compact}>
            {t("groupTrustee")}
          </GroupHeading>
          {trusteeBoxes.map((box) => (
            <WalletBox key={box.key} box={box} compact={compact} />
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <GroupHeading icon={<KeyRound className="size-3.5" aria-hidden />} compact={compact}>
            {t("groupBeneficiary")}
          </GroupHeading>
          {approvalBoxes.map((box) => (
            <WalletBox key={box.key} box={box} compact={compact} />
          ))}
        </div>
      </div>

      {!compact && (
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {t("addressesNote")}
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
        compact ? "text-xs" : "text-xs"
      }`}
    >
      {icon}
      {children}
    </div>
  );
}

function WalletBox({ box, compact }: { box: Box; compact: boolean }) {
  const t = useTranslations("wallets");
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
        <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
          {box.chain}
        </span>
      </div>

      {box.saysWhatItHolds && (
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {t(`slots.${box.slot.role}.holds`)}
        </p>
      )}

      {box.address !== undefined && !compact && (
        <p
          className={`mt-1.5 break-all font-mono text-xs ${
            box.address === null ? "italic text-muted-foreground/70" : "text-foreground/90"
          }`}
        >
          {box.address === null ? t("noAddressYet") : box.address}
        </p>
      )}

      <p
        className={`mt-1.5 leading-relaxed ${compact ? "text-xs" : "text-xs"} ${
          reserved ? "text-primary" : "text-muted-foreground"
        }`}
      >
        {useLine(t, box.slot, compact)}
      </p>
    </div>
  );
}
