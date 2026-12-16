"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { AddressChain, chainName } from "@/server/domain/address";
import {
  WalletRole,
  WalletSlotCount,
  WalletUse,
  walletSlot,
  type WalletBeneficiary,
  type WalletIssue,
} from "@/server/domain/wallet-structures";

import {
  addTrusteeRow,
  canAddMore,
  removeTrusteeRow,
  stillNeeded,
  updateBeneficiaryWallet,
  updateTrusteeRow,
  type WalletDraft,
  type TrusteeWalletRow,
} from "./wallet-draft";
import {
  issueText,
  slotName,
  slotTitle,
  walletRefText,
  type WalletTexts,
} from "./wallet-texts";

/**
 * WalletAddressFields — where the public address of every wallet is
 * typed in. Onboarding and the Wallets tab both use it.
 *
 * The fields follow the structure: one group for the trustee's wallets,
 * one for every beneficiary's approval wallet. A problem found in a
 * field is shown under that field as soon as the field says something
 * wrong (`showAllErrors` shows it under an empty field too); what is
 * still missing is summed up at the bottom.
 *
 * The rules are not here. `issues` comes from the domain
 * (`draftIssues`), and the server checks everything again before it
 * stores anything.
 */
export interface WalletAddressFieldsProps {
  draft: WalletDraft;
  /** The beneficiaries whose approval wallets are asked for. */
  beneficiaries: readonly WalletBeneficiary[];
  /** What is wrong with the draft: `draftIssues(draft, beneficiaries)`. */
  issues: readonly WalletIssue[];
  onChange: (next: WalletDraft) => void;
  /** Makes the field ids unique on the page. */
  idPrefix: string;
  /** Also show problems under empty fields. Set after a failed save. */
  showAllErrors?: boolean;
}

/** The issues that belong to one place in the draft, by issue path. */
function issuesByPath(issues: readonly WalletIssue[]): Map<string, WalletIssue[]> {
  const map = new Map<string, WalletIssue[]>();
  for (const issue of issues) {
    const list = map.get(issue.path);
    if (list) list.push(issue);
    else map.set(issue.path, [issue]);
  }
  return map;
}

export function WalletAddressFields({
  draft,
  beneficiaries,
  issues,
  onChange,
  idPrefix,
  showAllErrors = false,
}: WalletAddressFieldsProps) {
  const t = useTranslations("wallets");
  const byPath = issuesByPath(issues);
  const issuesFor = (path: string) => byPath.get(path) ?? [];
  const needed = stillNeeded(draft, beneficiaries, issues);

  // A role the structure allows several of, and so lets the trustee add.
  const moreRole = draft.trustee
    .map((row) => row.role)
    .find((role) => canAddMore(draft, role));
  const moreSlot = moreRole ? walletSlot(draft.structure ?? "", moreRole) : undefined;

  return (
    <div className="flex flex-col gap-6">
      {/* The trustee's wallets */}
      <section aria-labelledby={`${idPrefix}-trustee-heading`} className="flex flex-col gap-3">
        <h4
          id={`${idPrefix}-trustee-heading`}
          className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
        >
          {t("fields.trusteeWallets")}
        </h4>
        <ul className="flex flex-col gap-3">
          {draft.trustee.map((row, index) => (
            <TrusteeWalletFields
              key={row.id}
              draft={draft}
              row={row}
              index={index}
              slot={walletSlot(draft.structure ?? "", row.role)}
              issuesFor={issuesFor}
              beneficiaries={beneficiaries}
              showAllErrors={showAllErrors}
              rowId={`${idPrefix}-trustee-${index}`}
              onChange={onChange}
            />
          ))}
        </ul>

        {moreRole && moreSlot && (
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange(addTrusteeRow(draft, moreRole))}
            >
              <Plus className="size-4" aria-hidden />
              {t("fields.addAnother", { wallet: slotName(t, moreSlot.role) })}
            </Button>
          </div>
        )}
      </section>

      {/* Every beneficiary's approval wallet */}
      <section aria-labelledby={`${idPrefix}-beneficiary-heading`} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h4
            id={`${idPrefix}-beneficiary-heading`}
            className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
          >
            {t("fields.approvalWallets")}
          </h4>
          <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
            {t("fields.approvalLead")}
          </p>
        </div>

        {beneficiaries.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/60 px-4 py-6 text-center text-xs text-muted-foreground">
            {t("fields.noBeneficiaries")}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {beneficiaries.map((beneficiary, k) => {
              // A beneficiary's wallet comes after every trustee wallet.
              const base = `wallets[${draft.trustee.length + k}]`;
              const address = draft.beneficiaries[beneficiary.id]?.address ?? "";
              const addressId = `${idPrefix}-beneficiary-${k}-address`;
              const addressIssues = issuesFor(`${base}.address`);
              const showAddress =
                addressIssues.length > 0 && (showAllErrors || address.trim() !== "");

              return (
                <li
                  key={beneficiary.id}
                  className="rounded-lg border border-border/60 bg-muted/20 p-4"
                  data-wallet-role={WalletRole.Beneficiary}
                >
                  <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    {t("fields.beneficiaryRow", { name: beneficiary.name })}
                  </span>
                  <div className="mt-3 flex flex-col gap-1.5">
                    <Label
                      htmlFor={addressId}
                      className="text-xs uppercase tracking-widest text-muted-foreground"
                    >
                      {t("fields.approvalAddress", { chain: chainName(AddressChain.Flare) })}{" "}
                      <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id={addressId}
                      type="text"
                      value={address}
                      onChange={(e) =>
                        onChange(
                          updateBeneficiaryWallet(draft, beneficiary.id, {
                            address: e.target.value,
                          }),
                        )
                      }
                      placeholder="0x…"
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      className="font-mono text-xs"
                      aria-invalid={showAddress}
                      aria-describedby={showAddress ? `${addressId}-error` : undefined}
                    />
                    {showAddress && (
                      <Problem
                        id={`${addressId}-error`}
                        issues={addressIssues}
                        text={t}
                        beneficiaries={beneficiaries}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* What is still needed */}
      {needed.length > 0 && (
        <div
          role="status"
          className="rounded-lg border border-border/60 bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground"
        >
          <p className="font-semibold uppercase tracking-widest">{t("fields.stillNeeded")}</p>
          <ul className="mt-1.5 flex list-disc flex-col gap-0.5 pl-4">
            {needed.map((line) => (
              <li key={line.kind === "missing" ? line.issue.message : `address-${line.wallet.index}`}>
                {line.kind === "missing"
                  ? issueText(t, line.issue, beneficiaries)
                  : t("neededAddress", { wallet: walletRefText(t, line.wallet, beneficiaries) })}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        {t("fields.note")}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// TrusteeWalletFields — one of the trustee's wallets.
// ---------------------------------------------------------------------------

interface TrusteeWalletFieldsProps {
  draft: WalletDraft;
  row: TrusteeWalletRow;
  /** The row's place in the draft: its issue paths start with it. */
  index: number;
  slot: ReturnType<typeof walletSlot>;
  /** The issues that belong to a place in the draft. */
  issuesFor: (path: string) => WalletIssue[];
  beneficiaries: readonly WalletBeneficiary[];
  showAllErrors: boolean;
  rowId: string;
  onChange: (next: WalletDraft) => void;
}

function TrusteeWalletFields({
  draft,
  row,
  index,
  slot,
  issuesFor,
  beneficiaries,
  showAllErrors,
  rowId,
  onChange,
}: TrusteeWalletFieldsProps) {
  const t = useTranslations("wallets");
  if (!slot) return null;

  // The structure allows several of this wallet: they can be named and removed.
  const several = slot.count === WalletSlotCount.OneOrMore;
  const ofRole = draft.trustee.filter((candidate) => candidate.role === row.role);
  const number = ofRole.findIndex((candidate) => candidate.id === row.id) + 1;

  // The structure allows more than one chain: it can be picked.
  const pickChain = slot.chains.length > 1;

  const base = `wallets[${index}]`;
  const rowIssues = issuesFor(base);
  const labelIssues = issuesFor(`${base}.label`);
  const chainIssues = issuesFor(`${base}.chain`);
  const addressIssues = issuesFor(`${base}.address`);
  const showLabel = labelIssues.length > 0;
  const showAddress =
    addressIssues.length > 0 && (showAllErrors || row.address.trim() !== "");

  return (
    <li
      className="rounded-lg border border-border/60 bg-muted/20 p-4"
      data-wallet-role={row.role}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {t("fields.trusteeRow", { wallet: slotTitle(t, slot.role), number: several ? ` · ${number}` : "" })}
        </span>
        <div className="flex items-center gap-2">
          {slot.use !== WalletUse.ReadOnly && (
            <Badge
              variant="outline"
              className="border-primary/40 text-xs text-primary"
            >
              {t("reservedForHouse")}
            </Badge>
          )}
          {several && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onChange(removeTrusteeRow(draft, row.id))}
              disabled={ofRole.length <= 1}
              aria-label={t("fields.remove", { wallet: slotName(t, slot.role), number })}
              className="text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          )}
        </div>
      </div>

      {/* A wallet with a name and a chain of its own gets two lines:
          name and chain, then the address across the whole width. */}
      <div
        className={`mt-3 grid grid-cols-1 gap-3 ${
          several && pickChain ? "sm:grid-cols-[1fr_8rem]" : pickChain ? "sm:grid-cols-[8rem_1fr]" : ""
        }`}
      >
        {several && (
          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor={`${rowId}-label`}
              className="text-xs uppercase tracking-widest text-muted-foreground"
            >
              {t("fields.name")}{" "}
              <span className="text-muted-foreground/60">{t("optional")}</span>
            </Label>
            <Input
              id={`${rowId}-label`}
              type="text"
              value={row.label}
              maxLength={40}
              onChange={(e) =>
                onChange(updateTrusteeRow(draft, row.id, { label: e.target.value }))
              }
              placeholder={t("fields.namePlaceholder")}
              autoComplete="off"
              aria-invalid={showLabel}
              aria-describedby={showLabel ? `${rowId}-label-error` : undefined}
            />
            {showLabel && (
              <Problem
                id={`${rowId}-label-error`}
                issues={labelIssues}
                text={t}
                beneficiaries={beneficiaries}
              />
            )}
          </div>
        )}

        {pickChain && (
          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor={`${rowId}-chain`}
              className="text-xs uppercase tracking-widest text-muted-foreground"
            >
              {t("fields.chain")}
            </Label>
            <Select
              value={row.chain}
              onValueChange={(v) =>
                onChange(updateTrusteeRow(draft, row.id, { chain: v as AddressChain }))
              }
            >
              <SelectTrigger id={`${rowId}-chain`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {slot.chains.map((chain) => (
                  <SelectItem key={chain} value={chain}>
                    {chainName(chain)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className={`flex flex-col gap-1.5 ${several && pickChain ? "sm:col-span-2" : ""}`}>
          <Label
            htmlFor={`${rowId}-address`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("fields.address", { chain: pickChain ? "" : ` · ${chainName(row.chain)}` })}{" "}
            <span className="text-destructive">*</span>
          </Label>
          <Input
            id={`${rowId}-address`}
            type="text"
            value={row.address}
            onChange={(e) =>
              onChange(updateTrusteeRow(draft, row.id, { address: e.target.value }))
            }
            placeholder={row.chain === AddressChain.Xrpl ? "r…" : "0x…"}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="font-mono text-xs"
            aria-invalid={showAddress}
            aria-describedby={showAddress ? `${rowId}-address-error` : undefined}
          />
          {showAddress && (
            <Problem
              id={`${rowId}-address-error`}
              issues={addressIssues}
              text={t}
              beneficiaries={beneficiaries}
            />
          )}
          {!showAddress && chainIssues.length > 0 && (
            <Problem issues={chainIssues} text={t} beneficiaries={beneficiaries} />
          )}
        </div>
      </div>

      {rowIssues.length > 0 && (
        <Problem className="mt-3" issues={rowIssues} text={t} beneficiaries={beneficiaries} />
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Problem — what is wrong with a field, said from what the domain found.
// ---------------------------------------------------------------------------

function Problem({
  id,
  issues,
  text,
  beneficiaries,
  className,
}: {
  id?: string;
  issues: readonly WalletIssue[];
  /** The "wallets" translator of the form that shows the problem. */
  text: WalletTexts;
  beneficiaries: readonly WalletBeneficiary[];
  className?: string;
}) {
  return (
    <ul
      id={id}
      className={`flex list-disc flex-col gap-0.5 pl-4 text-xs text-destructive ${
        className ?? ""
      }`}
    >
      {issues.map((issue) => (
        <li key={`${issue.path}:${issue.kind}:${issue.message}`}>
          {issueText(text, issue, beneficiaries)}
        </li>
      ))}
    </ul>
  );
}
