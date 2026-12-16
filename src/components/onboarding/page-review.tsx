"use client";

import * as React from "react";
import { AlertCircle, Snowflake } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";

import { PortfolioPieChart } from "@/components/portfolio/portfolio-pie-chart";
import {
  draftWalletRows,
  type WalletBeneficiary,
} from "@/components/wallets/wallet-draft";
import { WalletStructureDiagram } from "@/components/wallets/wallet-structure-diagram";
import { walletStructure } from "@/server/domain/wallet-structures";
import { useFormat, type Format } from "@/hooks/use-format";

import {
  SLEEVE_META,
  buildPreviewOpinion,
  filterCompleteBeneficiaries,
  filterCompletePositionsV2,
  MULTI_PAGE_STEPS,
  previewPortfolio,
  type WizardForm,
} from "./types";

/** The dry-powder floor (30%) — from BankrollPrinciplesSchema defaults. */
const DRY_POWDER_FLOOR_BPS = 3000;

/**
 * PageReview — Side 6 of the multi-page onboarding (Task 47-49).
 *
 * The trustee reviews the full collected configuration before the
 * trust is created. The page shows five summary sections + a pie-chart
 * preview + a confirmation checkbox.
 *
 * Sections:
 *   1. Trust    — name, type, currency, description.
 *   2. Trustee  — name, email, phone, address.
 *   3. Beneficiaries — list with name + email + relationship + reporting.
 *   4. Wallets  — the structure chosen and the address of every wallet.
 *   5. Portfolio — mini pie-chart preview + table with assets + venue + est. value.
 *
 * Below the sections:
 *   - Warning if dry powder < 30% → "Dry powder below 30% floor —
 *      consider adding more stablecoins."
 *   - Confirmation checkbox: "I confirm these are my holdings. The
 *      trust will start in Observe mode."
 *
 * Validation: the confirmation checkbox gates the "Create trust"
 * button. The wizard gates Next on `form.confirmed === true`.
 *
 * Visual language:
 *   - Hero heading: "Review your trust".
 *   - Subtitle: "This is your starting configuration." It says what can
 *      still change afterwards (wallets, positions, mandate, mode) and
 *      what is then fixed (the name, the beneficiaries).
 *   - Each summary section is a card with a header row (label + value
 *      count) + the data rows.
 *   - The pie-chart preview uses the same PortfolioPieChart the live
 *      dashboard uses, fed an AdvisoryOpinion-shaped scaffold via
 *      buildPreviewOpinion.
 */
export interface PageReviewProps {
  /** The full wizard form (we read every page's slice). */
  form: WizardForm;
  /** The trustee email (read-only from session; shown in the Trustee section). */
  email: string;
  /** Setter for the confirmation checkbox. */
  onConfirmedChange: (next: boolean) => void;
  /** Called when the user clicks "Back to assets" on the dry-powder warning. */
  onBackToAssets: () => void;
}

/**
 * Render Side 6 — the review + confirmation page.
 */
export function PageReview({
  form,
  email,
  onConfirmedChange,
  onBackToAssets,
}: PageReviewProps) {
  const fmt = useFormat();
  const t = useTranslations("wizard");
  const tTerms = useTranslations("terms");
  const tWallets = useTranslations("wallets");
  // Use only complete rows for the preview so the pie doesn't render
  // with partial positions skewing the NAV.
  const completePositions = React.useMemo(
    () => filterCompletePositionsV2(form.positions),
    [form.positions],
  );
  const completeBeneficiaries = React.useMemo(
    () => filterCompleteBeneficiaries(form.beneficiaries),
    [form.beneficiaries],
  );

  // The wallets as they will be stored: every complete beneficiary
  // gets an approval wallet.
  const walletBeneficiaries = React.useMemo<WalletBeneficiary[]>(
    () =>
      completeBeneficiaries.map((b) => ({ id: b.id, name: b.name.trim() })),
    [completeBeneficiaries],
  );
  const walletRows = React.useMemo(
    () => draftWalletRows(form.wallets, walletBeneficiaries),
    [form.wallets, walletBeneficiaries],
  );
  const walletDefinition =
    form.wallets.structure === null
      ? undefined
      : walletStructure(form.wallets.structure);

  const opinion = React.useMemo(
    () => buildPreviewOpinion(completePositions),
    [completePositions],
  );
  const preview = React.useMemo(
    () => previewPortfolio(completePositions),
    [completePositions],
  );

  const belowFloor = preview.dryPowderBps < DRY_POWDER_FLOOR_BPS;

  const trustTypeLabel = t(`trustType.${form.trustType}.label`);

  return (
    <section
      aria-labelledby="page-review-title"
      className="flex flex-col gap-6"
    >
      <header className="flex flex-col gap-2">
        <span className="font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground">
          {t("kicker", { page: 6, total: MULTI_PAGE_STEPS.length })}
        </span>
        <h2
          id="page-review-title"
          className="font-serif text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
        >
          {t.rich("review.title", {
            em: (chunks) => <span className="text-primary">{chunks}</span>,
          })}
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          {t("review.lead")}
        </p>
      </header>

      <div className="house-hairline" aria-hidden />

      {/* Section 1 — Trust */}
      <ReviewSection
        label={t("review.sections.trust")}
        value={form.name || "—"}
        subValue={`${trustTypeLabel} · ${form.bookCurrency}`}
      >
        <div className="flex flex-col gap-1 text-sm">
          <Row label={t("review.name")} value={form.name || "—"} />
          <Row label={t("review.type")} value={trustTypeLabel} />
          <Row label={t("review.currency")} value={form.bookCurrency} />
          {form.description.trim().length > 0 && (
            <Row
              label={t("trustDetails.description")}
              value={form.description.trim()}
              multiline
            />
          )}
        </div>
      </ReviewSection>

      {/* Section 2 — Trustee */}
      <ReviewSection
        label={t("review.sections.trustee")}
        value={form.trusteeName || "—"}
        subValue={email}
      >
        <div className="flex flex-col gap-1 text-sm">
          <Row label={t("review.name")} value={form.trusteeName || "—"} />
          <Row label={t("trusteeInfo.email")} value={email} mono />
          {form.trusteePhone.trim().length > 0 && (
            <Row label={t("trusteeInfo.phone")} value={form.trusteePhone} mono />
          )}
          {form.trusteeAddress.trim().length > 0 && (
            <Row
              label={t("trusteeInfo.address")}
              value={form.trusteeAddress}
              multiline
            />
          )}
        </div>
      </ReviewSection>

      {/* Section 3 — Beneficiaries */}
      <ReviewSection
        label={t("review.sections.beneficiaries")}
        value={t("review.namedCount", { count: completeBeneficiaries.length })}
        subValue={
          completeBeneficiaries.length === 0
            ? t("review.startsWithoutBeneficiaries")
            : t("review.oneApprovalWalletEach")
        }
      >
        {completeBeneficiaries.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("review.noBeneficiaries")}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {completeBeneficiaries.map((b, idx) => (
              <li
                key={b.id}
                className="flex flex-col gap-1 rounded-md border border-border/40 bg-muted/20 p-3 text-sm"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    {b.name}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-xs text-muted-foreground"
                  >
                    {t(`reportingLevel.${b.reportingLevel}.label`)}
                  </Badge>
                </div>
                <div className="font-mono text-xs text-muted-foreground">
                  {b.email}
                </div>
                {b.relationship.trim().length > 0 && (
                  <div className="text-xs text-muted-foreground">
                    {t("review.relationship", { relationship: b.relationship })}
                  </div>
                )}
                <div className="mt-1 text-xs uppercase tracking-widest text-muted-foreground">
                  {t("beneficiaries.rowLabel", {
                    number: String(idx + 1).padStart(2, "0"),
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </ReviewSection>

      {/* Section 4 — Wallets (the structure and the address of every wallet) */}
      <ReviewSection
        label={t("review.sections.wallets")}
        value={
          walletDefinition
            ? tWallets(`structures.${walletDefinition.id}.name`)
            : t("review.noStructure")
        }
        subValue={
          walletDefinition
            ? t("review.walletCount", { count: walletRows.length })
            : undefined
        }
      >
        {walletDefinition ? (
          <WalletStructureDiagram
            structure={walletDefinition.id}
            wallets={walletRows}
            beneficiaries={walletBeneficiaries}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("review.noStructureChosen")}
          </p>
        )}
      </ReviewSection>

      {/* Section 5 — Portfolio (pie preview + table) */}
      <ReviewSection
        label={t("review.sections.portfolio")}
        value={t("assets.count", { count: preview.positionsCount })}
        subValue={t("review.valueApprox", {
          value: fmt.money(preview.nav, { cents: false }),
        })}
      >
        <div className="flex flex-col gap-4">
          {/* Pie preview */}
          <div className="min-h-[360px]">
            <PortfolioPieChart
              opinion={opinion}
              bookCurrency={form.bookCurrency}
              mode="observe"
              aiRole="advisor"
              killSwitchActive={false}
            />
          </div>

          <Separator className="house-hairline" />

          {/* Position table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border/60 text-xs uppercase tracking-widest text-muted-foreground">
                  <th className="py-2 pr-3 text-left font-semibold">
                    {t("review.table.asset")}
                  </th>
                  <th className="py-2 px-3 text-right font-semibold">
                    {t("review.table.quantity")}
                  </th>
                  <th className="py-2 px-3 text-right font-semibold">
                    {t("review.table.entry")}
                  </th>
                  <th className="py-2 px-3 text-left font-semibold">
                    {t("review.table.venue")}
                  </th>
                  <th className="py-2 px-3 text-left font-semibold">
                    {t("review.table.category")}
                  </th>
                  <th className="py-2 pl-3 text-right font-semibold">
                    {t("review.table.value")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {completePositions.map((p) => {
                  const sleeve = previewSleeve(p.assetId);
                  const sleeveMeta = SLEEVE_META[sleeve];
                  const value = previewValue(p.assetId, p.quantity, fmt);
                  const isStable = p.assetId !== "" && sleeve === "stable";
                  const entry =
                    isStable || p.entryPrice.trim() === ""
                      ? null
                      : p.entryPrice.trim();
                  return (
                    <tr
                      key={p.id}
                      className="border-b border-border/40 last:border-b-0"
                    >
                      <td className="py-2 pr-3 font-mono font-semibold">
                        {p.assetId}
                      </td>
                      <td className="py-2 px-3 text-right font-mono house-num">
                        {p.quantity}
                      </td>
                      <td className="py-2 px-3 text-right font-mono house-num text-muted-foreground">
                        {entry === null ? (
                          <span className="text-muted-foreground/60">--</span>
                        ) : Number.isFinite(Number(entry)) ? (
                          fmt.money(Number(entry), { cents: false })
                        ) : (
                          entry
                        )}
                      </td>
                      <td className="py-2 px-3 text-muted-foreground">
                        <span className="text-xs uppercase tracking-widest text-muted-foreground">
                          {tTerms(`venueKind.${p.venueKind}.name`)}
                        </span>
                        <br />
                        {p.venue}
                      </td>
                      <td className="py-2 px-3">
                        <Badge
                          variant="outline"
                          className={`gap-1 ${sleeveMeta.chip}`}
                        >
                          <span
                            aria-hidden
                            className={`size-1.5 rounded-full ${sleeveMeta.dot}`}
                          />
                          {tTerms(`category.${sleeve}`)}
                        </Badge>
                      </td>
                      <td className="py-2 pl-3 text-right font-mono house-num text-foreground">
                        {value}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-border/60">
                  <td className="py-2 pr-3 text-left text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    {t("review.table.total")}
                  </td>
                  <td colSpan={4} />
                  <td className="py-2 pl-3 text-right font-serif text-lg font-bold text-primary house-num">
                    {fmt.money(preview.nav, { cents: false })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </ReviewSection>

      {/* Dry-powder warning */}
      {belowFloor && preview.hasPositions && (
        <DryPowderWarning onBack={onBackToAssets} />
      )}

      {/* Confirmation checkbox */}
      <div
        className={`flex items-start gap-3 rounded-lg border p-4 transition-colors ${
          form.confirmed
            ? "border-allow/40 bg-allow/5"
            : "border-border/60 bg-muted/30"
        }`}
      >
        <Checkbox
          id="confirm-holdings"
          checked={form.confirmed}
          onCheckedChange={(v) => onConfirmedChange(v === true)}
          className="mt-0.5"
        />
        <Label
          htmlFor="confirm-holdings"
          className="text-sm leading-relaxed text-foreground"
        >
          {t.rich("review.confirm", {
            em: (chunks) => <span className="font-semibold text-primary">{chunks}</span>,
          })}
        </Label>
      </div>

      <p className="text-xs text-muted-foreground">
        {t.rich("review.createHint", {
          em: (chunks) => <span className="font-semibold text-primary">{chunks}</span>,
        })}
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// ReviewSection — a summary card with a header row + body.
// ---------------------------------------------------------------------------

interface ReviewSectionProps {
  label: string;
  value: string;
  subValue?: string;
  children: React.ReactNode;
}

function ReviewSection({
  label,
  value,
  subValue,
  children,
}: ReviewSectionProps) {
  return (
    <article className="rounded-lg border border-border/60 bg-muted/20 p-4">
      <header className="mb-3 flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {label}
        </span>
        <div className="flex flex-col items-end gap-0.5 text-right">
          <span className="font-serif text-base font-semibold text-foreground">
            {value}
          </span>
          {subValue && (
            <span className="text-xs text-muted-foreground">
              {subValue}
            </span>
          )}
        </div>
      </header>
      {children}
    </article>
  );
}

// ---------------------------------------------------------------------------
// Row — a key/value row inside a review section.
// ---------------------------------------------------------------------------

interface RowProps {
  label: string;
  value: string;
  mono?: boolean;
  multiline?: boolean;
}

function Row({ label, value, mono, multiline }: RowProps) {
  return (
    <div
      className={`flex gap-3 ${multiline ? "flex-col" : "flex-row items-baseline"}`}
    >
      <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      <span
        className={`flex-1 text-foreground ${mono ? "font-mono text-xs" : ""} ${
          multiline ? "leading-relaxed" : ""
        }`}
      >
        {value}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DryPowderWarning — mirrors the advisory `WarningsList` warn-severity
// card so the trustee sees the same warning language across onboarding
// and Observe mode.
// ---------------------------------------------------------------------------

interface DryPowderWarningProps {
  onBack: () => void;
}

function DryPowderWarning({ onBack }: DryPowderWarningProps) {
  const t = useTranslations("wizard");
  return (
    <article
      className="flex flex-col gap-3 rounded-lg border border-l-2 border-border/60 border-l-warn/60 bg-card p-4"
      aria-labelledby="dry-powder-warn-title"
    >
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Snowflake className="size-4 text-warn-foreground" aria-hidden />
          <h4
            id="dry-powder-warn-title"
            className="font-serif text-base font-semibold tracking-tight"
          >
            {t("review.dryPowder.title")}
          </h4>
        </div>
        <Badge
          variant="outline"
          className="bg-warn/15 text-warn-foreground border-warn/40 text-xs"
        >
          {t("review.dryPowder.badge")}
        </Badge>
      </header>
      <p className="text-xs leading-relaxed text-foreground/90">
        {t("review.dryPowder.text")}
      </p>
      <footer className="mt-auto flex items-center justify-between gap-3 rounded-md border border-border/40 bg-muted/40 p-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            {t("review.dryPowder.remediation")}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {t("review.dryPowder.how")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onBack}
        >
          <AlertCircle className="size-3.5" aria-hidden />
          {t("review.dryPowder.back")}
        </Button>
      </footer>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Helpers — value/quantity for the portfolio table.
// ---------------------------------------------------------------------------

import { REFERENCE_PRICES } from "@/server/lib/reference-prices";
import { categorizeAsset, type RiskCategory } from "@/server/domain/bankroll";

/** Look up the sleeve for an asset (mirrors previewSleeveForAsset). */
function previewSleeve(assetId: string): RiskCategory {
  if (!assetId) return "aggressive";
  return categorizeAsset(assetId);
}

/** The est. value of a position row (quantity × reference price), rounded. */
function previewValue(assetId: string, quantity: string, fmt: Format): string {
  const qty = Number.parseFloat(quantity);
  if (!Number.isFinite(qty) || qty <= 0) return fmt.money(0, { cents: false });
  const price = REFERENCE_PRICES[assetId.toLowerCase()] ?? 1.0;
  const value = qty * price;
  if (!Number.isFinite(value) || value <= 0) return fmt.money(0, { cents: false });
  return fmt.money(value, { cents: false });
}
