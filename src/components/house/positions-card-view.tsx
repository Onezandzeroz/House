"use client";

import * as React from "react";
import { AlertCircle, Radio } from "lucide-react";
import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import type {
  PortfolioSnapshot,
  PortfolioSnapshotAsset,
  PortfolioSnapshotSleeve,
  PortfolioSnapshotVenue,
} from "@/components/portfolio/types";
import { categorizeAsset, type RiskCategory } from "@/server/domain/bankroll";
import { useRealtimePrices } from "@/hooks/use-realtime-prices";
import { useFormat } from "@/hooks/use-format";
import { PositionCardGrid, type PositionCardData } from "./position-card";

/**
 * PositionsCardView — fetches /api/portfolio (same as PositionsTable)
 * but renders each position as a rich PositionCard in a responsive grid
 * instead of a flat table. Each card shows the asset, sleeve, quantity,
 * entry price, current price (+ source), market value, P&L, weight, and
 * venue — all at a glance.
 */

type State =
  | { kind: "loading" }
  | { kind: "ok"; data: PortfolioSnapshot }
  | { kind: "error"; message: string };

/** Flatten the 3-level sleeves → assets → venues into card rows. */
function flattenToCards(snapshot: PortfolioSnapshot): PositionCardData[] {
  const source = snapshot.priceSource === "live" ? "live" : "fallback";
  const out: PositionCardData[] = [];
  for (const sleeve of snapshot.sleeves as PortfolioSnapshotSleeve[]) {
    for (const asset of sleeve.assets as PortfolioSnapshotAsset[]) {
      const isStable = categorizeAsset(asset.assetId) === "stable";
      const assetEntry = isStable ? null : (asset.entryPrice ?? null);
      for (const venue of asset.venues as PortfolioSnapshotVenue[]) {
        out.push({
          assetId: asset.assetId,
          sleeve: sleeve.category,
          venue: venue.venue,
          venueKind: venue.venueKind,
          quantity: venue.quantity,
          price: asset.price,
          value: venue.value,
          weightBps: venue.weightBps,
          source,
          priceSource: asset.priceSource,
          priceConfidence: asset.priceConfidence,
          priceIsFallback: asset.priceIsFallback,
          entryPrice: assetEntry,
        });
      }
    }
  }
  // Sort by value descending (largest position first)
  return out.sort((a, b) => Number(b.value) - Number(a.value));
}

export function PositionsCardView() {
  const [state, setState] = React.useState<State>({ kind: "loading" });
  const [refetchKey, setRefetchKey] = React.useState(0);
  const t = useTranslations("portfolio");
  const fmt = useFormat();

  // Realtime price push — triggers a portfolio refetch every 30s
  const realtime = useRealtimePrices(() => {
    setRefetchKey((k) => k + 1);
  });

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/portfolio", { cache: "no-store" });
        const data = (await res.json().catch(() => null)) as
          | { error?: string }
          | PortfolioSnapshot
          | null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (
          !data ||
          typeof data !== "object" ||
          !("sleeves" in data) ||
          !("nav" in data)
        ) {
          throw new Error("Malformed portfolio response.");
        }
        if (!cancelled) {
          setState({ kind: "ok", data: data as PortfolioSnapshot });
        }
      } catch (err) {
        if (!cancelled) {
          setState({
            kind: "error",
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refetchKey]);

  const rows = React.useMemo(() => {
    if (state.kind !== "ok") return [];
    return flattenToCards(state.data);
  }, [state]);

  if (state.kind === "loading") {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-48 rounded-xl" />
        ))}
      </div>
    );
  }

  if (state.kind === "error") {
    return (
      <Alert variant="destructive">
        <AlertCircle className="size-4" aria-hidden />
        <AlertTitle>{t("panel.loadFailed")}</AlertTitle>
        <AlertDescription>{state.message}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {realtime.connected && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Radio className="size-3 text-allow-foreground animate-pulse" aria-hidden />
          <span>
            {t("price.realtime")}{" "}
            {realtime.lastUpdate
              ? t("price.updatedAt", { time: fmt.dateTime(realtime.lastUpdate) })
              : t("price.connecting")}
          </span>
        </div>
      )}
      <PositionCardGrid rows={rows} />
    </div>
  );
}
