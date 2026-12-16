"use client";

import { useTranslations } from "next-intl";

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
  ONBOARDING_UNIVERSE,
  VENUE_KINDS,
  type VenueKind,
} from "./types";

// ---------------------------------------------------------------------------
// Shared selects — used by the onboarding asset page (Side 5) and the
// "Add funds" panel, so neither has to duplicate the universe list or the
// venue-kind metadata.
// ---------------------------------------------------------------------------

export interface AssetSelectProps {
  value: string;
  onChange: (assetId: string, isCustom: boolean) => void;
  ariaLabel?: string;
}

export function AssetSelect({ value, onChange, ariaLabel }: AssetSelectProps) {
  const t = useTranslations("wizard");
  const tTerms = useTranslations("terms");
  // Group by sleeve so the dropdown reads low-to-high risk.
  const grouped = groupUniverseBySleeve();

  // The "Other…" sentinel value — when selected, the parent swaps the row
  // to the custom-asset text input.
  const OTHER_SENTINEL = "__other__";

  return (
    <Select
      value={value === "" ? undefined : value}
      onValueChange={(next) => {
        if (next === OTHER_SENTINEL) {
          onChange("", true);
        } else {
          onChange(next, false);
        }
      }}
    >
      <SelectTrigger aria-label={ariaLabel} className="w-full">
        <SelectValue placeholder={t("assets.pickAsset")} />
      </SelectTrigger>
      <SelectContent>
        {grouped.map((group) => (
          <SelectGroup key={group.category}>
            <SelectLabel className="uppercase tracking-widest">
              {tTerms(`category.${group.category}`)}
            </SelectLabel>
            {group.assets.map((asset) => (
              <SelectItem key={asset.id} value={asset.id}>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-xs">{asset.id}</span>
                  <span className="text-muted-foreground">{asset.name}</span>
                </span>
              </SelectItem>
            ))}
            <SelectSeparator />
          </SelectGroup>
        ))}
        <SelectItem value={OTHER_SENTINEL}>
          <span className="flex items-center gap-2 italic text-muted-foreground">
            {t("assets.otherCustom")}
          </span>
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

export interface VenueKindSelectProps {
  value: VenueKind;
  onChange: (next: VenueKind) => void;
  ariaLabel?: string;
}

export function VenueKindSelect({ value, onChange, ariaLabel }: VenueKindSelectProps) {
  const tTerms = useTranslations("terms");
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as VenueKind)}
    >
      <SelectTrigger aria-label={ariaLabel} className="w-full">
        {/* The label alone: a hint is too long for the row's column and
            would be cut off. The hints sit under the options in the open
            list, where there is room. */}
        <SelectValue>{tTerms(`venueKind.${value}.name`)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {VENUE_KINDS.map((kind) => (
          <SelectItem key={kind} value={kind}>
            <span className="flex flex-col items-start">
              <span>{tTerms(`venueKind.${kind}.name`)}</span>
              <span className="text-xs text-muted-foreground">
                {tTerms(`venueKind.${kind}.hint`)}
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Group the universe by sleeve so the AssetSelect reads low-to-high risk. */
function groupUniverseBySleeve(): Array<{
  category: (typeof ONBOARDING_UNIVERSE)[number]["category"];
  assets: ReadonlyArray<(typeof ONBOARDING_UNIVERSE)[number]>;
}> {
  const order = ["stable", "conservative", "balanced", "aggressive"] as const;
  return order.map((category) => ({
    category,
    assets: ONBOARDING_UNIVERSE.filter((a) => a.category === category),
  }));
}
