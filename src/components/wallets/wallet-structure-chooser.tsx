"use client";

import { Badge } from "@/components/ui/badge";
import {
  WALLET_STRUCTURES,
  type WalletStructureId,
} from "@/server/domain/wallet-structures";

import { WalletStructureDiagram } from "./wallet-structure-diagram";

/**
 * WalletStructureChooser — the cards a trust's wallet structure is
 * chosen from.
 *
 * Every structure House has is a card: its name, what sets it apart,
 * the drawing of its wallets, and who it suits. One card can carry a
 * recommendation with its reason. Nothing is chosen until the person
 * creating the trust chooses: both structures can always be picked.
 *
 * The cards are plain radio buttons, so they work with a keyboard and
 * a screen reader like any other choice.
 */
export interface WalletStructureChooserProps {
  /** The structure chosen, or null until someone chooses one. */
  value: WalletStructureId | null;
  onChange: (next: WalletStructureId) => void;
  /** The structure to point at first, and why — or null for no pointer. */
  recommendation: { id: WalletStructureId; reason: string } | null;
  /** Groups the cards under one name. Unique on the page. */
  name: string;
}

export function WalletStructureChooser({
  value,
  onChange,
  recommendation,
  name,
}: WalletStructureChooserProps) {
  return (
    // Two cards side by side where there is room for both, one under the
    // other in a narrow window (the Settings dialog, a phone).
    <div className="@container">
      <fieldset className="grid gap-4 @2xl:grid-cols-2">
        <legend className="sr-only">Wallet structure</legend>
        {WALLET_STRUCTURES.map((structure) => {
          const recommended = recommendation?.id === structure.id;
          return (
            <label
              key={structure.id}
              className="block cursor-pointer"
              data-structure={structure.id}
            >
              <input
                type="radio"
                name={name}
                value={structure.id}
                checked={value === structure.id}
                onChange={() => onChange(structure.id)}
                className="peer sr-only"
              />
              <div className="flex h-full flex-col gap-3 rounded-xl border border-border/60 bg-card p-4 transition-colors hover:border-border peer-checked:border-primary peer-checked:ring-2 peer-checked:ring-primary/30 peer-focus-visible:ring-2 peer-focus-visible:ring-primary/60">
                {recommended && (
                  <Badge
                    variant="outline"
                    className="self-start border-primary/40 bg-primary/10 text-primary"
                  >
                    Recommended
                  </Badge>
                )}
                <div>
                  <h3 className="font-serif text-lg font-semibold tracking-tight text-foreground">
                    {structure.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {structure.tagline}
                  </p>
                </div>

                <WalletStructureDiagram structure={structure.id} compact />

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                    Suits when
                  </p>
                  <ul className="mt-1.5 flex flex-col gap-1">
                    {structure.fitsWhen.map((line) => (
                      <li
                        key={line}
                        className="flex gap-2 text-xs leading-relaxed text-foreground/90"
                      >
                        <span
                          aria-hidden
                          className="mt-[7px] size-1 shrink-0 rounded-full bg-primary"
                        />
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>

                {recommended && recommendation && (
                  <p className="rounded-md bg-primary/5 px-3 py-2 text-[11px] leading-relaxed text-primary">
                    <span className="font-semibold">Why: </span>
                    {recommendation.reason}
                  </p>
                )}
              </div>
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}
