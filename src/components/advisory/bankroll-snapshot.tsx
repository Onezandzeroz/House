"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Info, ShieldCheck, ShieldAlert } from "lucide-react";

import type { BankrollSnapshotProps } from "./types";
import { useFormat } from "@/hooks/use-format";
import { useTranslations } from "next-intl";

/**
 * BankrollSnapshot — three small cards in a row at the top of the
 * Advisory Dashboard, just under the RegimeBanner.
 *
 *   - NAV          — mark-to-book-currency net asset value, large serif
 *                    numeral with .house-num so columns align.
 *   - House Edge   — weighted sum of (sleeve.edge × sleeve.weight) per
 *                    rebalance cycle, in bps. Compared against
 *                    `principles.targetHouseEdgeBps` ("stable profit").
 *   - Mode         — the current operating mode. v0 hardcodes
 *                    "Observe (foundation)" because /api/foundation does
 *                    not surface a mode field yet (Phase 1 Observe
 *                    wires it). When a real BookState.mode is exposed,
 *                    the snapshot reads it from the foundation payload.
 *
 * Plan coverage:
 *   - owner direction (Task 6): "gro værdien af porteføljen" — the
 *     house edge card makes the expected growth rate visible.
 *   - plan §2: the mode ladder (Observe is the v0 mode).
 *   - src/server/domain/advisory.ts: AdvisoryOpinion.nav +
 *     AdvisoryOpinion.houseEdgeBps + AdvisoryOpinion.principles.
 *
 * Layout: a 1-column grid on mobile, 3 columns on desktop. The cards
 * stay short so the dry-powder meter below is the visual anchor.
 */

// The mode card shows the mode this screen is written for: Observe. The
// advisory route does not say which mode the trust is in, so the card
// does not read it from the trust (a known gap, in the interface plan).

export function BankrollSnapshot({
  nav,
  houseEdgeBps,
  principles,
  killSwitchActive,
}: BankrollSnapshotProps) {
  // Edge vs the "stable profit" target. Above-target = healthy
  // (emerald); at-target ± 10 bps = healthy; below = warn (amber).
  const fmt = useFormat();
  const t = useTranslations("advisory");
  const tTerms = useTranslations("terms");
  const targetEdge = principles.targetHouseEdgeBps;
  const edgeDelta = houseEdgeBps - targetEdge;
  const edgeHealthy =
    Number.isFinite(edgeDelta) && Math.abs(edgeDelta) <= 10;
  const edgeAbove = Number.isFinite(edgeDelta) && edgeDelta > 10;
  const edgeTint = edgeHealthy
    ? "border-allow/40 bg-allow/5"
    : edgeAbove
      ? "border-allow/40 bg-allow/10"
      : "border-warn/40 bg-warn/5";

  return (
    <section
      aria-label={t("snapshot.label")}
      className="grid grid-cols-1 gap-4 md:grid-cols-3"
    >
      {/* NAV card. */}
      <Card
        aria-labelledby="snapshot-nav-label"
        className="relative overflow-hidden"
      >
        <CardContent className="flex flex-col gap-1 p-5">
          <div className="flex items-center justify-between">
            <span
              id="snapshot-nav-label"
              className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
            >
              {t("snapshot.nav")}
            </span>
            <Badge
              variant="outline"
              className="border-border bg-muted text-xs text-muted-foreground"
            >
              {t("snapshot.markToBook")}
            </Badge>
          </div>
          <p className="font-serif text-4xl font-semibold tracking-tight house-num text-primary">
            {fmt.money(nav)}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("snapshot.navNote")}
          </p>
        </CardContent>
      </Card>

      {/* House edge card. */}
      <Card
        aria-labelledby="snapshot-edge-label"
        className={`relative overflow-hidden ${edgeTint}`}
      >
        <CardContent className="flex flex-col gap-1 p-5">
          <div className="flex items-center justify-between">
            <span
              id="snapshot-edge-label"
              className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
            >
              {t("snapshot.edge")}
            </span>
            <TooltipProvider delayDuration={200}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="text-muted-foreground transition-colors hover:text-foreground"
                    aria-label={t("snapshot.edgeInfoAria")}
                  >
                    <Info className="size-3.5" aria-hidden />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-[16rem]">
                  <p className="text-xs leading-relaxed">
                    {t("snapshot.edgeInfo", { target: targetEdge })}
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          <p className="font-serif text-4xl font-semibold tracking-tight house-num text-primary">
            {fmt.decimal(houseEdgeBps, { minDecimals: 2, maxDecimals: 2 })}
            <span className="ml-1 text-base text-muted-foreground">bps</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {edgeHealthy && t("snapshot.edgeAt")}
            {edgeAbove && t("snapshot.edgeAbove")}
            {!edgeHealthy && !edgeAbove && t("snapshot.edgeBelow")}
          </p>
        </CardContent>
      </Card>

      {/* Mode card. */}
      <Card
        aria-labelledby="snapshot-mode-label"
        className={`relative overflow-hidden ${
          killSwitchActive
            ? "border-reject/60 bg-reject/10"
            : "border-allow/40 bg-allow/5"
        }`}
      >
        <CardContent className="flex flex-col gap-1 p-5">
          <div className="flex items-center justify-between">
            <span
              id="snapshot-mode-label"
              className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
            >
              {t("snapshot.mode")}
            </span>
            {killSwitchActive ? (
              <ShieldAlert
                className="size-4 text-reject-foreground"
                aria-hidden
              />
            ) : (
              <ShieldCheck
                className="size-4 text-allow-foreground"
                aria-hidden
              />
            )}
          </div>
          <p className="font-serif text-4xl font-semibold tracking-tight text-primary">
            {tTerms("mode.observe.name")}
            <span className="ml-2 text-base text-muted-foreground">
              ({t("snapshot.modeQualifier")})
            </span>
          </p>
          <p className="text-xs text-muted-foreground">
            {killSwitchActive ? t("snapshot.halted") : t("snapshot.modeDetail")}
          </p>
        </CardContent>
      </Card>
    </section>
  );
}
