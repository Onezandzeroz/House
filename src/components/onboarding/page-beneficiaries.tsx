"use client";

import * as React from "react";
import { Plus, Trash2, Users } from "lucide-react";
import { useTranslations } from "next-intl";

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

import {
  MULTI_PAGE_STEPS,
  REPORTING_LEVEL_OPTIONS,
  isBeneficiaryEmpty,
  type Beneficiary,
  type ReportingLevel,
  type WizardForm,
} from "./types";

/**
 * PageBeneficiaries — Side 3 of the multi-page onboarding (Task 47-49).
 *
 * The trustee names the parties the trust is for. Each beneficiary row
 * carries name + email + optional relationship + reporting level.
 * The list is dynamic — the user can add and remove rows; a "Start
 * without beneficiaries" link starts the trust with zero beneficiaries.
 *
 * Two things are true today, and the page says so rather than promise
 * otherwise: beneficiaries are set here and cannot be added or removed
 * once the trust exists (the service creates them only when it creates
 * the trust), and no reports are sent yet. Every beneficiary needs an
 * approval wallet; page 4 asks for its address.
 *
 * Validation (lifted to the wizard container):
 *   - If ANY non-empty row exists, every started row must be complete
 *     (name + valid email). Empty rows are skipped on submit so the
 *     user can leave the last partial row blank.
 *   - The wizard uses `isBeneficiariesValid(form.beneficiaries)` to
 *     gate the Next button.
 *
 * Visual language:
 *   - Hero heading in serif: "Beneficiaries".
 *   - Subtitle: who they are, the wallet each one needs, and that the
 *      list cannot be changed after creation.
 *   - Each row is a bordered card with 4 inputs (name, email,
 *     relationship, reporting-level select) + a remove button.
 *   - On desktop the row is a 4-column grid; on mobile it stacks
 *     vertically inside the card.
 *   - Below the rows: "Add another beneficiary" (Plus icon) + "Start
 *     without beneficiaries" link.
 *
 * Accessibility:
 *   - Each input has an associated <Label htmlFor> pair (the label is
 *      visually hidden on desktop via sr-only but visible on mobile).
 *   - The remove button has an aria-label with the row number.
 */
export interface PageBeneficiariesProps {
  /** The beneficiaries slice of the wizard form. */
  form: Pick<WizardForm, "beneficiaries">;
  /** Setter called on every mutation. */
  onFormChange: (
    patch: Partial<Pick<WizardForm, "beneficiaries">>,
  ) => void;
}

/**
 * Render Side 3 — the beneficiaries list.
 */
export function PageBeneficiaries({
  form,
  onFormChange,
}: PageBeneficiariesProps) {
  const t = useTranslations("wizard");
  const beneficiaries = form.beneficiaries;

  // ---- Mutations ---------------------------------------------------------
  const addRow = () => {
    onFormChange({
      beneficiaries: [
        ...beneficiaries,
        {
          id: makeRowId(),
          name: "",
          email: "",
          relationship: "",
          reportingLevel: "full" as ReportingLevel,
        },
      ],
    });
  };

  const removeRow = (id: string) => {
    onFormChange({
      beneficiaries: beneficiaries.filter((b) => b.id !== id),
    });
  };

  const updateRow = (id: string, patch: Partial<Beneficiary>) => {
    onFormChange({
      beneficiaries: beneficiaries.map((b) =>
        b.id === id ? { ...b, ...patch } : b,
      ),
    });
  };

  const skipAll = () => {
    onFormChange({ beneficiaries: [] });
  };

  // ---- Render ------------------------------------------------------------
  return (
    <section
      aria-labelledby="page-beneficiaries-title"
      className="flex flex-col gap-6"
    >
      <header className="flex flex-col gap-2">
        <span className="font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground">
          {t("kicker", { page: 3, total: MULTI_PAGE_STEPS.length })}
        </span>
        <h2
          id="page-beneficiaries-title"
          className="font-serif text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
        >
          {t("beneficiaries.title")}
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          {t("beneficiaries.lead")}
        </p>
        <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
          {t("beneficiaries.leadNote")}
        </p>
      </header>

      <div className="house-hairline" aria-hidden />

      {/* Empty state — when the user chose to start without beneficiaries. */}
      {beneficiaries.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border/60 px-4 py-12 text-center">
          <div
            aria-hidden
            className="flex size-12 items-center justify-center rounded-full border border-border bg-muted/40"
          >
            <Users className="size-5 text-muted-foreground" aria-hidden />
          </div>
          <div className="flex flex-col gap-1">
            <p className="font-serif text-lg font-semibold text-foreground">
              {t("beneficiaries.emptyTitle")}
            </p>
            <p className="max-w-md text-xs text-muted-foreground">
              {t("beneficiaries.emptyText")}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addRow}
          >
            <Plus className="size-4" aria-hidden />
            {t("beneficiaries.addOne")}
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {beneficiaries.map((b, idx) => (
            <BeneficiaryRow
              key={b.id}
              beneficiary={b}
              index={idx}
              onChange={(patch) => updateRow(b.id, patch)}
              onRemove={() => removeRow(b.id)}
              canRemove={beneficiaries.length > 1}
            />
          ))}
        </ul>
      )}

      {/* Footer actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          <Plus className="size-4" aria-hidden />
          {t("beneficiaries.addAnother")}
        </Button>
        {beneficiaries.length > 0 && (
          <button
            type="button"
            onClick={skipAll}
            className="self-start text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline sm:self-auto"
          >
            {t("beneficiaries.startWithout")}
          </button>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// BeneficiaryRow — one editable beneficiary card.
// ---------------------------------------------------------------------------

interface BeneficiaryRowProps {
  beneficiary: Beneficiary;
  index: number;
  onChange: (patch: Partial<Beneficiary>) => void;
  onRemove: () => void;
  canRemove: boolean;
}

function BeneficiaryRow({
  beneficiary,
  index,
  onChange,
  onRemove,
  canRemove,
}: BeneficiaryRowProps) {
  const t = useTranslations("wizard");
  const isEmpty = isBeneficiaryEmpty(beneficiary);
  const number = String(index + 1).padStart(2, "0");

  return (
    <li className="relative rounded-lg border border-border/60 bg-muted/20 p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          {t("beneficiaries.rowLabel", { number })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onRemove}
          disabled={!canRemove}
          aria-label={t("beneficiaries.remove", { number })}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Name */}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={`bene-${beneficiary.id}-name`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("beneficiaries.name")} <span className="text-destructive">*</span>
          </Label>
          <Input
            id={`bene-${beneficiary.id}-name`}
            type="text"
            value={beneficiary.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder={t("beneficiaries.namePlaceholder")}
            autoComplete="off"
            aria-label={t("beneficiaries.nameAria", { number })}
          />
        </div>

        {/* Email */}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={`bene-${beneficiary.id}-email`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("beneficiaries.email")} <span className="text-destructive">*</span>
          </Label>
          <Input
            id={`bene-${beneficiary.id}-email`}
            type="email"
            value={beneficiary.email}
            onChange={(e) => onChange({ email: e.target.value })}
            placeholder={t("beneficiaries.emailPlaceholder")}
            autoComplete="off"
            aria-label={t("beneficiaries.emailAria", { number })}
          />
        </div>

        {/* Relationship */}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={`bene-${beneficiary.id}-relationship`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("beneficiaries.relationship")}{" "}
            <span className="text-muted-foreground/60">{t("optional")}</span>
          </Label>
          <Input
            id={`bene-${beneficiary.id}-relationship`}
            type="text"
            value={beneficiary.relationship}
            onChange={(e) => onChange({ relationship: e.target.value })}
            placeholder={t("beneficiaries.relationshipPlaceholder")}
            autoComplete="off"
            aria-label={t("beneficiaries.relationshipAria", { number })}
          />
        </div>

        {/* Reporting level */}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={`bene-${beneficiary.id}-reporting`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("beneficiaries.reportingLevel")}
          </Label>
          <Select
            value={beneficiary.reportingLevel}
            onValueChange={(v) =>
              onChange({ reportingLevel: v as ReportingLevel })
            }
          >
            <SelectTrigger
              id={`bene-${beneficiary.id}-reporting`}
              aria-label={t("beneficiaries.reportingLevelAria", { number })}
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REPORTING_LEVEL_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  <span className="flex flex-col items-start">
                    <span>{t(`reportingLevel.${opt.value}.label`)}</span>
                    <span className="text-xs text-muted-foreground">
                      {t(`reportingLevel.${opt.value}.hint`)}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {isEmpty && (
        <p className="mt-3 text-xs text-muted-foreground">
          {t("beneficiaries.emptyRow")}
        </p>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Stable id for new beneficiary rows (re-exported only for this file). */
function makeRowId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
