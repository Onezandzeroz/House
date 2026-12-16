"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import {
  AssetSelect,
  VenueKindSelect,
} from "./asset-selects";
import { XlsxUpload } from "./xlsx-upload";
import { useFormat } from "@/hooks/use-format";
import {
  DEFI_POSITION_TYPE_OPTIONS,
  MULTI_PAGE_STEPS,
  SLEEVE_META,
  isPositionV2Complete,
  makeEmptyPositionV2,
  previewPortfolio,
  previewSleeveForAsset,
  type DeFiPositionType,
  type WizardForm,
  type WizardPositionV2,
} from "./types";
import { categorizeAsset } from "@/server/domain/bankroll";

/**
 * PageAssets — Side 5 of the multi-page onboarding (Task 47-49).
 *
 * The trustee enters the crypto assets and DeFi positions they
 * already hold. Each row becomes a position in the trust's book.
 *
 * Each row has:
 *   - Asset         : Select dropdown of known universe + "Other…"
 *   - Quantity      : Number input
 *   - Entry price   : Number input (only for non-stablecoin assets —
 *                      Task 57 per eier direction; stables are $1.00
 *                      by definition so the field is hidden entirely)
 *   - Venue kind    : Select with the six AccountKind values
 *   - Venue label   : Free-text input
 *   - Sleeve preview: A small badge showing the sleeve this asset
 *                      lands in (via categorizeAsset).
 *   - Remove        : Trash button per row
 *
 * When venueKind === "stake-defi" the row expands to show:
 *   - Protocol        : free-text ("Aave", "Lido", "XMagnetic")
 *   - Position type   : Select (Staking / Lending / LP / Vault)
 *   - APY             : Number input (percent; converted to bps on submit)
 *   - Lock end        : Date input (yyyy-mm-dd)
 *   - Contract address: free-text input (optional)
 *
 * Validation (lifted to the wizard container):
 *   - At least one complete row (asset + quantity > 0 + venue label).
 *   - Empty rows are skipped on submit so the user can leave the last
 *     partial row blank.
 *
 * Visual language:
 *   - Hero heading: "Your starting portfolio".
 *   - Subtitle: "Enter the crypto assets and DeFi positions you
 *      already hold."
 *   - Live summary at the top: "X assets · estimated NAV ~$Y" with NAV
 *     in gold (.text-primary .house-num).
 *   - Each row is a border-bottom-separated line on desktop (single
 *      row, grid layout); stacks on mobile.
 *   - DeFi rows expand vertically when venueKind === "stake-defi" so
 *      the extra fields don't crowd the top row.
 */
export interface PageAssetsProps {
  /** The positions slice of the wizard form. */
  form: Pick<WizardForm, "positions">;
  /** Setter called on every mutation. */
  onFormChange: (
    patch: Partial<Pick<WizardForm, "positions">>,
  ) => void;
}

/**
 * Render Side 5 — the assets & DeFi positions list.
 */
export function PageAssets({ form, onFormChange }: PageAssetsProps) {
  const fmt = useFormat();
  const t = useTranslations("wizard");
  const positions = form.positions;

  // The preview uses the legacy WizardPosition shape — WizardPositionV2
  // extends it, so we can pass the array directly. The DeFi fields are
  // ignored by the preview helpers (they only read assetId + quantity).
  const preview = React.useMemo(
    () => previewPortfolio(positions),
    [positions],
  );

  // ---- Mutations ---------------------------------------------------------
  const addRow = () => {
    onFormChange({ positions: [...positions, makeEmptyPositionV2()] });
  };

  const removeRow = (id: string) => {
    onFormChange({
      positions: positions.filter((p) => p.id !== id),
    });
  };

  const updateRow = (id: string, patch: Partial<WizardPositionV2>) => {
    onFormChange({
      positions: positions.map((p) =>
        p.id === id ? { ...p, ...patch } : p,
      ),
    });
  };

  /**
   * Handle an XLSX import: replace wipes the current rows and uses only the
   * parsed ones; append adds the parsed rows after the existing ones. In
   * append mode we drop the last row if it's still the empty placeholder
   * (so the trustee doesn't end up with a blank row sandwiched between
   * their typed rows and the imported ones).
   */
  const handleImport = (
    imported: WizardPositionV2[],
    mode: "replace" | "append",
  ) => {
    if (mode === "replace") {
      // Ensure there's always at least one row so the "Add another asset"
      // button has something to clone and the table never collapses to
      // zero rows (the wizard gates Next on >= 1 complete row).
      onFormChange({
        positions: imported.length > 0 ? imported : [makeEmptyPositionV2()],
      });
      return;
    }
    // append
    const cleaned = [...positions];
    // Drop a trailing empty placeholder row (assetId + quantity both blank).
    const last = cleaned[cleaned.length - 1];
    if (
      last &&
      last.assetId.trim() === "" &&
      last.quantity.trim() === "" &&
      last.venue.trim() === ""
    ) {
      cleaned.pop();
    }
    onFormChange({ positions: [...cleaned, ...imported] });
  };

  return (
    <section
      aria-labelledby="page-assets-title"
      className="flex flex-col gap-5"
    >
      <header className="flex flex-col gap-2">
        <span className="font-mono text-xs uppercase tracking-[0.25em] text-muted-foreground">
          {t("kicker", { page: 5, total: MULTI_PAGE_STEPS.length })}
        </span>
        <h2
          id="page-assets-title"
          className="font-serif text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
        >
          {t.rich("assets.title", {
            em: (chunks) => <span className="text-primary">{chunks}</span>,
          })}
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          {t("assets.lead")}
        </p>
      </header>

      {/* Live summary — assets + NAV preview. */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-4 py-3">
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            {t("assets.summary")}
          </span>
          <span className="font-serif text-lg font-semibold text-foreground house-num">
            {preview.positionsCount}
          </span>
          <span className="text-sm text-muted-foreground">
            {t("assets.count", { count: preview.positionsCount })}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            {t("assets.estimatedNav")}
          </span>
          <span className="font-serif text-2xl font-bold text-primary house-num">
            {fmt.money(preview.nav, { cents: false })}
          </span>
        </div>
      </div>

      {/* XLSX import — optional fast-path: upload a spreadsheet instead of
          typing each row by hand. Sits between the live summary and the row
          list so the trustee sees it before they start typing. */}
      <XlsxUpload onImport={handleImport} />

      {/* Row list */}
      <div className="flex flex-col">
        {/* Header row — visible on md+ only. Six columns: Asset + Qty +
            Entry price + Venue kind + Venue + Sleeve/Remove. The Entry
            price column is always rendered in the header (even for
            stable rows) so the column alignment stays stable across
            mixed-asset portfolios. */}
        <div className="hidden grid-cols-[1.3fr_0.9fr_0.9fr_0.9fr_0.9fr_auto] items-center gap-3 border-b border-border/60 px-1 pb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground md:grid">
          <span>{t("assets.asset")}</span>
          <span>{t("assets.quantity")}</span>
          <span>{t("assets.entryPrice")}</span>
          <span>{t("assets.venueKind")}</span>
          <span>{t("assets.venueName")}</span>
          <span className="text-right">{t("assets.category")}</span>
        </div>

        <ul className="flex flex-col">
          {positions.map((p, idx) => (
            <PositionRow
              key={p.id}
              position={p}
              index={idx}
              onChange={(patch) => updateRow(p.id, patch)}
              onRemove={() => removeRow(p.id)}
              canRemove={positions.length > 1}
            />
          ))}
        </ul>

        {positions.length === 0 && (
          <p className="rounded-md border border-dashed border-border/60 px-3 py-6 text-center text-sm text-muted-foreground">
            {t("assets.noneYet")}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={addRow}>
          <Plus className="size-4" aria-hidden />
          {t("assets.addAnother")}
        </Button>
        <span className="text-xs text-muted-foreground">{t("assets.required")}</span>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// PositionRow — one editable row. Border-bottom-separated, stacks on
// mobile, single row on desktop. Expands to show DeFi metadata fields
// when venueKind === "stake-defi".
// ---------------------------------------------------------------------------

interface PositionRowProps {
  position: WizardPositionV2;
  index: number;
  onChange: (patch: Partial<WizardPositionV2>) => void;
  onRemove: () => void;
  canRemove: boolean;
}

function PositionRow({
  position,
  index,
  onChange,
  onRemove,
  canRemove,
}: PositionRowProps) {
  const fmt = useFormat();
  const t = useTranslations("wizard");
  const tTerms = useTranslations("terms");
  const sleeve = previewSleeveForAsset(position.assetId);
  const sleeveMeta = SLEEVE_META[sleeve];
  const isComplete = isPositionV2Complete(position);
  const showIncompleteDot =
    position.assetId !== "" || position.quantity !== "";
  const isDefi = position.venueKind === "stake-defi";
  // Entry price is only collected for non-stablecoin assets (per eier
  // direction Task 57 — "I need to know entry prices of the assets (not
  // stable coins)"). Stablecoins are $1.00 by definition; the field is
  // hidden entirely so the trustee never sees a redundant input.
  const isStableAsset =
    position.assetId.trim().length > 0 &&
    categorizeAsset(position.assetId.trim()) === "stable";
  const showEntryPrice = position.assetId.trim().length > 0 && !isStableAsset;

  // Live cost preview: qty × entryPrice (only when both are valid numbers).
  // We don't auto-clear entryPrice when the asset becomes a stable; the
  // submit helper (`positionsV2ToInput`) strips entryPrice for stables
  // anyway, and keeping the value preserves the user's input if they
  // swap back to the original non-stable asset.
  const category = tTerms(`category.${sleeve}`);
  const row = (text: string) => t("assets.row", { number: index + 1, text });

  const entryPricePreview = React.useMemo(() => {
    if (!showEntryPrice) return null;
    const qty = Number.parseFloat(position.quantity);
    const px = Number.parseFloat(position.entryPrice);
    if (!Number.isFinite(qty) || qty <= 0) return null;
    if (!Number.isFinite(px) || px <= 0) return null;
    const cost = qty * px;
    if (!Number.isFinite(cost) || cost <= 0) return null;
    return cost;
  }, [showEntryPrice, position.quantity, position.entryPrice]);

  return (
    <li className="border-b border-border/40 px-1 py-3 last:border-b-0">
      {/* Top row — the always-shown fields. Six columns: Asset + Qty +
          Entry price + Venue kind + Venue + Sleeve/Remove. Entry price
          is hidden entirely for stablecoin rows (USDC, USDT, DAI, FRAX,
          RLUSD, stETH, rETH, cbETH — all categorised as "stable"). */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1.3fr_0.9fr_0.9fr_0.9fr_0.9fr_auto] md:items-end">
        {/* Asset select / custom input. */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground md:hidden">
            {t("assets.asset")}
          </span>
          {position.isCustomAsset ? (
            <Input
              type="text"
              value={position.assetId}
              onChange={(e) => onChange({ assetId: e.target.value })}
              placeholder={t("assets.customIdPlaceholder")}
              autoComplete="off"
              spellCheck={false}
              aria-label={row(t("assets.customId"))}
            />
          ) : (
            <AssetSelect
              value={position.assetId}
              onChange={(assetId, isCustom) =>
                onChange({
                  assetId: isCustom ? "" : assetId,
                  isCustomAsset: isCustom,
                })
              }
              ariaLabel={row(t("assets.asset"))}
            />
          )}
          {position.isCustomAsset && (
            <button
              type="button"
              onClick={() => onChange({ isCustomAsset: false, assetId: "" })}
              className="self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
            >
              {t("assets.useListInstead")}
            </button>
          )}
        </div>

        {/* Quantity. */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground md:hidden">
            {t("assets.quantity")}
          </span>
          <Input
            type="number"
            inputMode="decimal"
            step="any"
            min="0"
            value={position.quantity}
            onChange={(e) => onChange({ quantity: e.target.value })}
            placeholder="0.00"
            aria-label={row(t("assets.quantity"))}
            className="house-num"
          />
        </div>

        {/* Entry price — only shown for non-stablecoin assets. */}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={`pos-${position.id}-entryPrice`}
            className="text-xs uppercase tracking-widest text-muted-foreground md:hidden"
          >
            {t("assets.entryPrice")}{" "}
            {isStableAsset ? t("assets.notForStables") : "(USDC)"}
          </Label>
          {showEntryPrice ? (
            <>
              <Input
                id={`pos-${position.id}-entryPrice`}
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={position.entryPrice}
                onChange={(e) => onChange({ entryPrice: e.target.value })}
                placeholder="0.00"
                aria-label={row(t("assets.entryPricePerUnit"))}
                className="house-num"
              />
              {entryPricePreview !== null ? (
                <span className="text-xs text-muted-foreground house-num">
                  {/* The amount stays in one piece: in a narrow column the
                      line breaks after "Cost:", never inside the number. */}
                  {t("assets.cost")}{" "}
                  <span className="whitespace-nowrap">{fmt.money(entryPricePreview)}</span>
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {t("assets.perUnitCost")}
                </span>
              )}
            </>
          ) : (
            <div
              className="flex h-9 items-center rounded-md border border-dashed border-border/40 bg-muted/20 px-3 text-xs text-muted-foreground"
              aria-label={row(t("assets.entryPriceNotApplicable"))}
            >
              {position.assetId.trim() === ""
                ? t("assets.pickAnAssetFirst")
                : t("assets.stablesAre", { amount: fmt.money(1) })}
            </div>
          )}
        </div>

        {/* Venue kind. `min-w-0` keeps the column at its grid share: the
            select's one-line hint would otherwise widen the column and
            squeeze the amount columns beside it. */}
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground md:hidden">
            {t("assets.venueKind")}
          </span>
          <VenueKindSelect
            value={position.venueKind}
            onChange={(next) => onChange({ venueKind: next })}
            ariaLabel={row(t("assets.venueKind"))}
          />
        </div>

        {/* Venue label. */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground md:hidden">
            {t("assets.venueName")}
          </span>
          <Input
            type="text"
            value={position.venue}
            onChange={(e) => onChange({ venue: e.target.value })}
            placeholder={t(`assets.venuePlaceholder.${position.venueKind}`)}
            autoComplete="off"
            spellCheck={false}
            aria-label={row(t("assets.venueName"))}
          />
        </div>

        {/* Sleeve preview + remove. */}
        <div className="flex items-center justify-between gap-2 md:justify-end">
          <div className="flex items-center gap-2">
            {showIncompleteDot && !isComplete && (
              <span
                aria-label={t("assets.rowIncomplete")}
                className="size-1.5 rounded-full bg-warn-foreground"
              />
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="cursor-default"
                  aria-label={t("assets.categoryPreview", { category })}
                  tabIndex={-1}
                >
                  <Badge
                    variant="outline"
                    className={`gap-1 ${sleeveMeta.chip}`}
                  >
                    <span
                      aria-hidden
                      className={`size-1.5 rounded-full ${sleeveMeta.dot}`}
                    />
                    {category}
                  </Badge>
                </button>
              </TooltipTrigger>
              <TooltipContent side="left" className="max-w-[14rem]">
                <p className="text-xs leading-relaxed">
                  {t("assets.categoryExplanation", {
                    category,
                    aggressive: tTerms("category.aggressive"),
                  })}
                </p>
              </TooltipContent>
            </Tooltip>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onRemove}
            disabled={!canRemove}
            aria-label={t("assets.removeRow", { number: index + 1 })}
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-4" aria-hidden />
          </Button>
        </div>
      </div>

      {/* DeFi metadata — only shown when venueKind === "stake-defi". */}
      {isDefi && (
        <DeFiMetadataFields
          position={position}
          index={index}
          onChange={onChange}
        />
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// DeFiMetadataFields — protocol, positionType, APY, lockEnd, contractAddress.
// Rendered inline below the top row when venueKind === "stake-defi".
// ---------------------------------------------------------------------------

interface DeFiMetadataFieldsProps {
  position: WizardPositionV2;
  index: number;
  onChange: (patch: Partial<WizardPositionV2>) => void;
}

function DeFiMetadataFields({
  position,
  index,
  onChange,
}: DeFiMetadataFieldsProps) {
  const t = useTranslations("wizard");
  const tTerms = useTranslations("terms");
  const row = (text: string) => t("assets.row", { number: index + 1, text });
  return (
    <div className="mt-4 rounded-lg border border-primary/20 bg-primary/[0.03] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-widest text-primary">
          {t("assets.defi.title")}
        </span>
        <span className="text-xs text-muted-foreground">{t("assets.defi.note")}</span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
        {/* Protocol */}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={`pos-${position.id}-protocol`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("assets.defi.protocol")}
          </Label>
          <Input
            id={`pos-${position.id}-protocol`}
            type="text"
            value={position.protocol}
            onChange={(e) => onChange({ protocol: e.target.value })}
            placeholder={t("assets.defi.protocolPlaceholder")}
            autoComplete="off"
            aria-label={row(t("assets.defi.protocol"))}
          />
        </div>

        {/* Position type */}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={`pos-${position.id}-positionType`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("assets.defi.positionType")}
          </Label>
          <Select
            value={position.positionType === "" ? undefined : position.positionType}
            onValueChange={(v) =>
              onChange({ positionType: v as DeFiPositionType })
            }
          >
            <SelectTrigger
              id={`pos-${position.id}-positionType`}
              aria-label={row(t("assets.defi.positionType"))}
              className="w-full"
            >
              <SelectValue placeholder={t("assets.defi.pickType")} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel className="uppercase tracking-widest">
                  {t("assets.defi.typeGroup")}
                </SelectLabel>
                {DEFI_POSITION_TYPE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    <span className="flex flex-col items-start">
                      <span>{tTerms(`positionType.${opt.value}.name`)}</span>
                      <span className="text-xs text-muted-foreground">
                        {tTerms(`positionType.${opt.value}.hint`)}
                      </span>
                    </span>
                  </SelectItem>
                ))}
                <SelectSeparator />
                <SelectItem value="__none__">
                  <span className="italic text-muted-foreground">
                    {t("assets.defi.clearSelection")}
                  </span>
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        {/* APY */}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={`pos-${position.id}-apy`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("assets.defi.apy")}
          </Label>
          <div className="relative">
            <Input
              id={`pos-${position.id}-apy`}
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={position.apyPercent}
              onChange={(e) => onChange({ apyPercent: e.target.value })}
              placeholder="5.2"
              aria-label={row(t("assets.defi.apyAria"))}
              className="house-num pr-8"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground"
            >
              %
            </span>
          </div>
        </div>

        {/* Lock end */}
        <div className="flex flex-col gap-1.5">
          <Label
            htmlFor={`pos-${position.id}-lockEnd`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("assets.defi.lockEnd")}{" "}
            <span className="text-muted-foreground/60">{t("optional")}</span>
          </Label>
          <Input
            id={`pos-${position.id}-lockEnd`}
            type="date"
            value={position.lockEnd}
            onChange={(e) => onChange({ lockEnd: e.target.value })}
            aria-label={row(t("assets.defi.lockEnd"))}
            className="house-num"
          />
        </div>

        {/* Contract address */}
        <div className="flex flex-col gap-1.5 sm:col-span-2 md:col-span-2">
          <Label
            htmlFor={`pos-${position.id}-contract`}
            className="text-xs uppercase tracking-widest text-muted-foreground"
          >
            {t("assets.defi.contractAddress")}{" "}
            <span className="text-muted-foreground/60">{t("optional")}</span>
          </Label>
          <Input
            id={`pos-${position.id}-contract`}
            type="text"
            value={position.contractAddress}
            onChange={(e) => onChange({ contractAddress: e.target.value })}
            placeholder={t("assets.defi.contractPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            aria-label={row(t("assets.defi.contractAddress"))}
            className="font-mono text-xs"
          />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// The placeholder for the venue name is the text "assets.venuePlaceholder.<kind>".

