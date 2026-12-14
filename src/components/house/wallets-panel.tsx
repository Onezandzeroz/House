"use client";

import * as React from "react";
import { toast } from "sonner";
import { Pencil, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import {
  draftFromView,
  draftIssues,
  draftToSetup,
  emptyWalletDraft,
  isWalletDraftValid,
  switchDraftStructure,
  type WalletBeneficiary,
  type WalletDraft,
} from "@/components/wallets/wallet-draft";
import { WalletAddressFields } from "@/components/wallets/wallet-address-fields";
import { WalletStructureChooser } from "@/components/wallets/wallet-structure-chooser";
import { WalletStructureDiagram } from "@/components/wallets/wallet-structure-diagram";
import {
  recommendWalletStructure,
  walletStructure,
  type WalletSetupView,
  type WalletStructureId,
} from "@/server/domain/wallet-structures";

/**
 * WalletsPanel — the Wallets tab of Settings (step 2b;
 * docs/wallet-structures.md).
 *
 * Shows the trust's wallet structure with the public address of every
 * wallet, and lets the trustee change it. A trust created before wallet
 * structures existed has none: the tab starts with the choice.
 *
 * The same parts as onboarding page 4 are used — the structure cards
 * and the address fields — so what is asked for is identical, and the
 * server checks it the same way (`PUT /api/trust/wallets`).
 *
 * Saving replaces the trust's stored wallets with what is on the page.
 * Nothing is sent but public addresses.
 */

type Loaded =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ok"; view: WalletSetupView };

/** The message an error response carries, when it carries one. */
function messageOf(data: unknown): string | null {
  if (typeof data === "object" && data !== null && "message" in data) {
    const message = (data as { message: unknown }).message;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return null;
}

/** True when a response from the API is shaped like a wallet setup. */
function isWalletSetupView(data: unknown): data is WalletSetupView {
  if (typeof data !== "object" || data === null) return false;
  const view = data as Partial<WalletSetupView>;
  return Array.isArray(view.wallets) && Array.isArray(view.beneficiaries);
}

export function WalletsPanel() {
  const [state, setState] = React.useState<Loaded>({ kind: "loading" });
  // Set while the trustee is editing; null shows what the trust has stored.
  const [draft, setDraft] = React.useState<WalletDraft | null>(null);
  // Set while the structure cards are shown inside an edit.
  const [picking, setPicking] = React.useState(false);
  const [showAllErrors, setShowAllErrors] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const res = await fetch("/api/trust/wallets", { cache: "no-store" });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(messageOf(data) ?? `HTTP ${res.status} ${res.statusText}`);
      }
      if (!isWalletSetupView(data)) {
        throw new Error("The wallet setup came back in a shape House cannot read.");
      }
      setState({ kind: "ok", view: data });
    } catch (err) {
      setState({
        kind: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  // The tab's content is only mounted while the tab is open, so this
  // reads when the tab is opened — not on every dashboard load.
  React.useEffect(() => {
    void load();
  }, [load]);

  const view = state.kind === "ok" ? state.view : null;

  const beneficiaries = React.useMemo<WalletBeneficiary[]>(
    () => view?.beneficiaries.map((b) => ({ id: b.id, name: b.name })) ?? [],
    [view],
  );

  // What to point at first. The trust's type is not in the wallet setup,
  // so only the number of beneficiaries weighs in here.
  const recommendation = React.useMemo(
    () =>
      recommendWalletStructure({
        beneficiaryCount: beneficiaries.length,
        trustType: "",
      }),
    [beneficiaries],
  );

  const issues = React.useMemo(
    () => (draft ? draftIssues(draft, beneficiaries) : []),
    [draft, beneficiaries],
  );

  const startEditing = React.useCallback(() => {
    if (!view) return;
    setDraft(view.structure ? draftFromView(view) : emptyWalletDraft());
    setPicking(view.structure === null);
    setShowAllErrors(false);
    setSaveError(null);
  }, [view]);

  const cancelEditing = React.useCallback(() => {
    setDraft(null);
    setPicking(false);
    setShowAllErrors(false);
    setSaveError(null);
  }, []);

  const pick = React.useCallback(
    (id: WalletStructureId) => {
      // Switching keeps the beneficiaries' addresses; the trustee's
      // wallets are the structure's and start over.
      setDraft((current) => switchDraftStructure(current ?? emptyWalletDraft(), id));
      setPicking(false);
      setShowAllErrors(false);
    },
    [],
  );

  const save = React.useCallback(async () => {
    if (!draft) return;
    const setup = draftToSetup(draft, beneficiaries);
    if (!setup) return;

    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch("/api/trust/wallets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(setup),
        cache: "no-store",
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const message = messageOf(data) ?? `HTTP ${res.status} ${res.statusText}`;
        setSaveError(message);
        // The server refused the setup: show every problem where it is.
        setShowAllErrors(true);
        toast.error("Wallets were not saved", { description: message });
        return;
      }
      if (!isWalletSetupView(data)) {
        const message = "The wallets were saved, but the answer could not be read. Reopen the tab to see them.";
        setSaveError(message);
        toast.error("Could not read the saved wallets", { description: message });
        return;
      }
      setState({ kind: "ok", view: data });
      setDraft(null);
      setPicking(false);
      toast.success("Wallets updated", {
        description: `${walletStructure(data.structure ?? "")?.name ?? "The structure"} — ${data.wallets.length} ${
          data.wallets.length === 1 ? "wallet" : "wallets"
        }.`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Network error — try again.";
      setSaveError(message);
      toast.error("Wallets were not saved", { description: message });
    } finally {
      setSaving(false);
    }
  }, [draft, beneficiaries]);

  // ---- Loading / error ---------------------------------------------------
  if (state.kind === "loading") {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-6 w-48 rounded-md" />
        <Skeleton className="h-56 w-full rounded-xl" />
      </div>
    );
  }

  if (state.kind === "error" || !view) {
    return (
      <Alert variant="destructive">
        <TriangleAlert className="size-4" aria-hidden />
        <AlertTitle>Could not load the wallets</AlertTitle>
        <AlertDescription>
          <p>
            <code>/api/trust/wallets</code> returned an error. Nothing was
            changed.
          </p>
          <p className="mt-1 font-mono text-xs">{state.kind === "error" ? state.message : ""}</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const definition = view.structure === null ? undefined : walletStructure(view.structure);

  // ---- A trust without a structure: choose one --------------------------
  if (draft === null && !definition) {
    return (
      <div className="flex flex-col gap-5" data-panel="wallets" data-mode="choose">
        <div className="flex flex-col gap-1">
          <h3 className="font-serif text-lg font-semibold tracking-tight">
            Wallet structure
          </h3>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            This trust has no wallet structure yet. Choose one, then enter
            the public address of every wallet it needs. House stores
            addresses only — never a key.
          </p>
        </div>
        <WalletStructureChooser
          value={null}
          onChange={pick}
          recommendation={recommendation}
          name="settings-wallet-structure"
        />
      </div>
    );
  }

  // ---- Editing ----------------------------------------------------------
  if (draft !== null) {
    const editingDefinition =
      draft.structure === null ? undefined : walletStructure(draft.structure);
    const valid = isWalletDraftValid(draft, beneficiaries);
    // The structure on the page is not the one the trust has stored.
    const structureChanges = draft.structure !== view.structure;

    return (
      <div className="flex flex-col gap-5" data-panel="wallets" data-mode="edit">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="font-serif text-lg font-semibold tracking-tight">
              {editingDefinition?.name ?? "Wallet structure"}
            </h3>
            <p className="text-xs text-muted-foreground">
              Saving replaces the trust&apos;s stored wallets with what is on
              this page.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editingDefinition && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPicking((current) => !current)}
                aria-expanded={picking}
              >
                Change structure
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={cancelEditing} disabled={saving}>
              Cancel
            </Button>
          </div>
        </div>

        {picking && (
          <WalletStructureChooser
            value={draft.structure}
            onChange={pick}
            recommendation={recommendation}
            name="settings-wallet-structure"
          />
        )}

        {structureChanges && editingDefinition && definition && (
          <Alert>
            <TriangleAlert className="size-4" aria-hidden />
            <AlertTitle>
              From {definition.name} to {editingDefinition.name}
            </AlertTitle>
            <AlertDescription>
              The two structures do not have the same wallets. The
              beneficiaries&apos; addresses are kept; the trustee&apos;s
              wallets are asked for again.
            </AlertDescription>
          </Alert>
        )}

        {editingDefinition && (
          <>
            <WalletAddressFields
              draft={draft}
              beneficiaries={beneficiaries}
              issues={issues}
              onChange={(next) => {
                setDraft(next);
                setSaveError(null);
              }}
              idPrefix="wallets-panel"
              showAllErrors={showAllErrors}
            />

            {saveError && (
              <Alert variant="destructive">
                <TriangleAlert className="size-4" aria-hidden />
                <AlertTitle>Wallets were not saved</AlertTitle>
                <AlertDescription>
                  <p>{saveError}</p>
                </AlertDescription>
              </Alert>
            )}

            <div className="flex items-center gap-3">
              <Button
                type="button"
                size="sm"
                onClick={() => void save()}
                disabled={!valid || saving}
              >
                {saving ? "Saving…" : "Save wallets"}
              </Button>
              {!valid && issues.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  Fix what is marked before saving.
                </span>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  // ---- What the trust has stored ---------------------------------------
  return (
    <div className="flex flex-col gap-5" data-panel="wallets" data-mode="view">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="font-serif text-lg font-semibold tracking-tight">
            Wallet structure
          </h3>
          <p className="text-xs text-muted-foreground">
            {view.wallets.length} {view.wallets.length === 1 ? "wallet" : "wallets"} ·
            addresses are public
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={startEditing}>
          <Pencil className="size-3.5" aria-hidden />
          Edit wallets
        </Button>
      </div>

      {definition && (
        <WalletStructureDiagram
          structure={definition.id}
          wallets={view.wallets}
          beneficiaries={view.beneficiaries}
        />
      )}

      {!view.complete && (
        <Alert>
          <TriangleAlert className="size-4" aria-hidden />
          <AlertTitle>The wallets do not match the structure</AlertTitle>
          <AlertDescription>
            <p>
              The structure needs wallets the trust does not have, or the
              other way round. Edit the wallets to make them match.
            </p>
            {view.problems.length > 0 && (
              <ul className="mt-2 list-disc pl-4 text-xs">
                {view.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            )}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
