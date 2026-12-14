"use client";

import * as React from "react";
import { ListChecks } from "lucide-react";

import { Button } from "@/components/ui/button";
import { WalletAddressFields } from "@/components/wallets/wallet-address-fields";
import {
  draftIssues,
  switchDraftStructure,
  type WalletDraft,
} from "@/components/wallets/wallet-draft";
import { WalletStructureChooser } from "@/components/wallets/wallet-structure-chooser";
import { WalletStructureDiagram } from "@/components/wallets/wallet-structure-diagram";
import {
  recommendWalletStructure,
  walletsToCreate,
  walletStructure,
  type WalletBeneficiary,
  type WalletStructureId,
} from "@/server/domain/wallet-structures";

import { filterCompleteBeneficiaries, type WizardForm } from "./types";

/**
 * PageWallets — Side 4 of the multi-page onboarding.
 *
 * The trustee chooses one of the wallet structures House has ready and
 * enters the public address of every wallet it needs. The page goes
 * through three stages:
 *
 *   1. Choose     — a card per structure, with its drawing and who it
 *                   suits. One may be recommended, with the reason.
 *                   Nothing is chosen until the trustee chooses.
 *   2. Checklist  — the wallets that have to exist before any address
 *                   can be entered, and whose they are.
 *   3. Addresses  — one field per wallet, checked as they are typed.
 *
 * Validation (lifted to the wizard container): `isWalletDraftValid`
 * gates the Next button. It runs the domain's own check
 * (`validateWalletSetup`) on what will be sent, and the server runs it
 * again. The stage is only where the page is looking; the draft itself
 * lives in the wizard's form and survives leaving the page.
 */
export interface PageWalletsProps {
  /** What the page reads: the wallet draft and what shapes it. */
  form: Pick<WizardForm, "wallets" | "beneficiaries" | "trustType">;
  /** Setter called on every change to the wallet draft. */
  onFormChange: (patch: Partial<Pick<WizardForm, "wallets">>) => void;
}

type Stage = "choose" | "checklist" | "addresses";

export function PageWallets({ form, onFormChange }: PageWalletsProps) {
  // Back on the page with a structure chosen → straight to the addresses.
  const [stage, setStage] = React.useState<Stage>(
    form.wallets.structure === null ? "choose" : "addresses",
  );

  const draft = form.wallets;

  // Every beneficiary who will be on the trust needs an approval wallet.
  const beneficiaries = React.useMemo<WalletBeneficiary[]>(
    () =>
      filterCompleteBeneficiaries(form.beneficiaries).map((b) => ({
        id: b.id,
        name: b.name.trim() || "Unnamed beneficiary",
      })),
    [form.beneficiaries],
  );

  const issues = React.useMemo(() => draftIssues(draft, beneficiaries), [draft, beneficiaries]);

  // What the pages before this one already say about the trust.
  const recommendation = recommendWalletStructure({
    beneficiaryCount: beneficiaries.length,
    trustType: form.trustType,
  });

  const definition = draft.structure === null ? undefined : walletStructure(draft.structure);

  const setDraft = (next: WalletDraft) => onFormChange({ wallets: next });

  /** A structure is picked on the cards: start fresh for it, then show what to create. */
  const choose = (id: WalletStructureId) => {
    setDraft(switchDraftStructure(draft, id));
    setStage("checklist");
  };

  return (
    <section aria-labelledby="page-wallets-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-muted-foreground">
          Onboarding · page 04 of 06
        </span>
        <h2
          id="page-wallets-title"
          className="font-serif text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
        >
          Wallet <span className="text-primary">structure</span>
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          Choose how the trust&apos;s wallets are set up, then enter the
          public address of each. The trustee holds the keys to the
          trust&apos;s own wallets; every beneficiary has a wallet of their
          own. House stores addresses only — never a key.
        </p>
      </header>

      <div className="house-hairline" aria-hidden />

      {stage === "choose" && (
        <div className="flex flex-col gap-5" data-stage="choose">
          <WalletStructureChooser
            value={draft.structure}
            onChange={choose}
            recommendation={recommendation}
            name="wizard-wallet-structure"
          />
          {/* A structure was chosen before and is still the one in the
              draft: the trustee can carry on without picking it again. */}
          {definition && (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" size="sm" onClick={() => setStage("addresses")}>
                Continue with {definition.name}
              </Button>
              <span className="text-xs text-muted-foreground">
                Address fields are kept as you left them.
              </span>
            </div>
          )}
        </div>
      )}

      {stage === "checklist" && definition && (
        <div className="flex flex-col gap-5" data-stage="checklist">
          <WalletStructureDiagram structure={definition.id} beneficiaries={beneficiaries} />

          <div className="rounded-lg border border-border/60 bg-card p-4">
            <h3 className="flex items-center gap-2 font-serif text-base font-semibold tracking-tight">
              <ListChecks className="size-4 text-primary" aria-hidden />
              Create these wallets first
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              House needs the public address of each. Create them in your
              own wallets — House never holds a key — then come back and
              enter the addresses. Each beneficiary creates their own
              approval wallet on Flare and gives you its address.
            </p>
            <ul className="mt-3 flex list-disc flex-col gap-1.5 pl-5 text-sm text-foreground/90">
              {walletsToCreate(definition.id, beneficiaries).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button type="button" size="sm" onClick={() => setStage("addresses")}>
                Enter addresses
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setStage("choose")}>
                Choose another structure
              </Button>
            </div>
          </div>
        </div>
      )}

      {stage === "addresses" && definition && (
        <div className="flex flex-col gap-5" data-stage="addresses">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Structure:{" "}
              <span className="font-semibold text-foreground">{definition.name}</span>
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setStage("choose")}
            >
              Change structure
            </Button>
          </div>

          <WalletAddressFields
            draft={draft}
            beneficiaries={beneficiaries}
            issues={issues}
            onChange={setDraft}
            idPrefix="wizard-wallets"
          />
        </div>
      )}
    </section>
  );
}
