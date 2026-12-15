"use client";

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
  SLEEVE_META,
  VENUE_KIND_META,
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
        <SelectValue placeholder="Pick an asset" />
      </SelectTrigger>
      <SelectContent>
        {grouped.map((group) => (
          <SelectGroup key={group.category}>
            <SelectLabel className="uppercase tracking-widest">
              {SLEEVE_META[group.category].label}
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
            Other… (custom)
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
  const options = Object.entries(VENUE_KIND_META) as Array<
    [VenueKind, { label: string; hint: string }]
  >;
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next as VenueKind)}
    >
      <SelectTrigger aria-label={ariaLabel} className="w-full">
        {/* The label alone: a hint is too long for the row's column and
            would be cut off. The hints sit under the options in the open
            list, where there is room. */}
        <SelectValue>{VENUE_KIND_META[value].label}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map(([kind, meta]) => (
          <SelectItem key={kind} value={kind}>
            <span className="flex flex-col items-start">
              <span>{meta.label}</span>
              <span className="text-xs text-muted-foreground">
                {meta.hint}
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
