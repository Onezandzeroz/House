import type { useTranslations } from "next-intl";

import { AddressChain, chainName } from "@/server/domain/address";
import {
  WalletRole,
  WalletSlotCount,
  walletSlot,
  type WalletBeneficiary,
  type WalletIssue,
  type WalletIssueParams,
  type WalletStructureId,
} from "@/server/domain/wallet-structures";

import type { WalletRef } from "./wallet-draft";

/**
 * The words of the wallet forms, in the reader's language.
 *
 * The rules live in the domain and say what they find with values (see
 * `WalletIssue.params` in src/server/domain/wallet-structures.ts). This
 * module turns those values into the texts "wallets.*" of
 * messages/da.json and en.json. It holds no rules of its own.
 */

/** The translator a screen gets for the "wallets" texts. */
export type WalletTexts = ReturnType<typeof useTranslations<"wallets">>;

/** The chains joined for reading: "Flare or XRPL". */
export function chainsText(t: WalletTexts, chains: readonly AddressChain[]): string {
  return chains.map(chainName).join(t("chainOr"));
}

/** A kind of wallet by its role: "Treasury wallet". */
export function slotName(t: WalletTexts, role: WalletRole | undefined): string {
  return role ? t(`slots.${role}.name`) : t("walletGeneric");
}

/** A kind of wallet as a heading: "Treasury wallet". */
export function slotTitle(t: WalletTexts, role: WalletRole | undefined): string {
  return role ? t(`slots.${role}.title`) : t("walletGeneric");
}

/** A wallet the form shows, by its place: "treasury wallet 2", "Ada's approval wallet". */
export function walletRefText(
  t: WalletTexts,
  ref: WalletRef,
  beneficiaries: readonly WalletBeneficiary[],
): string {
  if (ref.beneficiaryId !== undefined) {
    return t("walletOfBeneficiary", { name: beneficiaryName(beneficiaries, ref.beneficiaryId) });
  }
  const wallet = slotName(t, ref.role);
  return ref.number === undefined
    ? t("walletThe", { wallet })
    : t("walletNumbered", { wallet, number: ref.number });
}

function beneficiaryName(
  beneficiaries: readonly WalletBeneficiary[],
  id: string | undefined,
): string {
  return beneficiaries.find((beneficiary) => beneficiary.id === id)?.name ?? "";
}

function structureName(t: WalletTexts, id: WalletStructureId | undefined): string {
  return id ? t(`structures.${id}.name`) : "";
}

/** The other wallet that has an address too, as a person can tell it from this one. */
function otherWalletText(
  t: WalletTexts,
  other: NonNullable<WalletIssueParams["other"]>,
  beneficiaries: readonly WalletBeneficiary[],
): string {
  const wallet = slotName(t, other.role);
  if (other.role === WalletRole.Beneficiary) {
    const name = beneficiaryName(beneficiaries, other.beneficiaryId);
    return name ? t("walletOfBeneficiary", { name }) : t("walletAnother", { wallet });
  }
  const label = other.label?.trim();
  return label ? t("walletNamed", { wallet, label }) : t("walletAnother", { wallet });
}

/** What is wrong with a setup, in one line. */
export function issueText(
  t: WalletTexts,
  issue: WalletIssue,
  beneficiaries: readonly WalletBeneficiary[],
): string {
  const p = issue.params;
  const wallet = slotName(t, p.role);
  const name = beneficiaryName(beneficiaries, p.beneficiaryId);
  const chain = p.chain ? chainName(p.chain) : "";
  switch (issue.kind) {
    case "structure":
      return t("issues.structure", { id: p.id ?? "" });
    case "role":
      return t("issues.role", { structure: structureName(t, p.structure), id: p.id ?? "" });
    case "chain":
      return t("issues.chain", {
        wallet,
        allowed: chainsText(t, p.allowedChains ?? []),
        chain,
      });
    case "address":
      if (p.reason === "checksum") return t("issues.addressChecksum");
      if (p.reason === "zero-address") return t("issues.addressZeroAddress");
      return p.chain === AddressChain.Flare ? t("issues.addressNotFlare") : t("issues.addressNotXrpl");
    case "label":
      return t("issues.label", { max: p.max ?? 0 });
    case "beneficiary":
      if (p.beneficiary === "unnamed") return t("issues.beneficiaryUnnamed");
      if (p.beneficiary === "trustee") return t("issues.beneficiaryTrustee");
      return t("issues.beneficiaryUnknown");
    case "missing":
      if (p.beneficiaryId !== undefined) return t("issues.missingFor", { wallet, name });
      const slot = p.structure && p.role ? walletSlot(p.structure, p.role) : undefined;
      return slot?.count === WalletSlotCount.OneOrMore
        ? t("issues.missingAtLeastOne", { wallet })
        : t("issues.missingOne", { wallet });
    case "count":
      return p.beneficiaryId !== undefined
        ? t("issues.onePerBeneficiary", { wallet, name, count: p.count ?? 0 })
        : t("issues.oneOnly", {
            structure: structureName(t, p.structure),
            wallet,
            count: p.count ?? 0,
          });
    case "duplicate":
      return t("issues.duplicate", {
        other: p.other ? otherWalletText(t, p.other, beneficiaries) : "",
      });
  }
}
