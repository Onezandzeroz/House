"use client";

import {
  Snowflake,
  Bot,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  Info,
} from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

import type { NormalizedPortfolio, TrustMode } from "./types";
import {
  DRY_POWDER_STATUS_META,
  TRUST_MODE_META,
} from "./types";
import { useAnimatedCounter } from "./use-animated-counter";
import { useFormat } from "@/hooks/use-format";
import { useTranslations } from "next-intl";

/**
 * PortfolioSummaryStrip (Task 20 modernization) — the horizontal KPI
 * strip rendered BELOW the pie chart. Four cells, low-noise: dry powder +
 * NAV + positions count + AI role. Together they summarise the trust
 * state in one glance.
 *
 * Modernized for Task 20:
 *   - Each cell uses `.house-glass` (frosted glass) — modern, not flat.
 *   - Dry powder cell pulses:
 *       * `.house-pulse-emerald` if above-target / at-target (healthy)
 *       * no pulse if below-floor (amber — attention needed, not urgent)
 *       * `.house-pulse-operator` (rose) if critical (force de-risk)
 *   - AI role cell pulses `.house-pulse-operator` (rose) when the AI is
 *     operating (House mode / operator-active) — surfaces "AI live" so
 *     the owner sees at a glance that the AI is in the loop.
 *   - Hero numerals (dry powder %, NAV, positions count) animate via
 *     `useAnimatedCounter` so values "count up/down" smoothly when the
 *     underlying data changes.
 *
 * Plan coverage:
 *   - owner direction (Task 6): dry powder % front-and-centre because the
 *     stable sleeve is the bankroll's cushion ("altid parat til en god
 *     handel").
 *   - plan §2: AI role surfaces whether the AI is advising (Observe /
 *     Advise / Confirm / Rules) or operating (House).
 *
 * The strip is a SUMMARY, not the hero — the pie's centre label carries
 * the NAV as the visual anchor. The NAV cell here is a smaller echo for
 * consistency with the bankroll-snapshot pattern (Task 9).
 */

export interface PortfolioSummaryStripProps {
  /** The normalised trust state — typically the same `NormalizedPortfolio`
   * the pie chart received. */
  data: NormalizedPortfolio;
}

/**
 * Render the four KPI cells. The dry powder cell carries a status chip
 * whose colour matches the five-zone classification (allow/warn/reject).
 *
 * Two columns on a phone, four from 1024 px. A phone's cell is about
 * 143 px wide — too narrow for the NAV and for the AI role's sentence —
 * so those two span both columns there (`col-span-2 sm:col-span-1` on
 * their cards), with the NAV moved to the top (`order-first`). On a
 * phone the strip reads: NAV, then dry powder beside the positions
 * count, then the AI role. From 640 px the order and widths are the
 * DOM's.
 */
export function PortfolioSummaryStrip({ data }: PortfolioSummaryStripProps) {
  const t = useTranslations("portfolio");
  return (
    <section
      aria-label={t("summaryLabel")}
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      <DryPowderCell
        dryPowderBps={data.dryPowderBps}
        dryPowderStatus={data.dryPowderStatus}
      />
      <NavCell nav={data.nav} currency={data.bookCurrency} />
      <PositionsCell count={data.positionsCount} />
      <AiRoleCell
        mode={data.mode}
        aiRole={data.aiRole}
        killSwitchActive={data.killSwitchActive}
      />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Per-cell sub-components. Kept in this file (not separate files) because
// they are tightly coupled to the strip's layout — splitting them would
// fragment the styling.
// ---------------------------------------------------------------------------

/** The pulse-class for the dry powder cell based on its status. */
function dryPowderPulse(
  status: NormalizedPortfolio["dryPowderStatus"],
): string {
  switch (status) {
    case "above-target":
    case "at-target":
      return "house-pulse-emerald";
    case "critical":
      return "house-pulse-operator";
    case "above-floor":
    case "below-floor":
    default:
      return "";
  }
}

/**
 * Dry powder cell — the hero. Large % numeral in gold + status chip per
 * the advisor's five-zone classification. Pulses emerald when healthy,
 * rose when critical, no pulse when in the in-between amber zones.
 */
function DryPowderCell({
  dryPowderBps,
  dryPowderStatus,
}: {
  dryPowderBps: number;
  dryPowderStatus: NormalizedPortfolio["dryPowderStatus"];
}) {
  const meta = DRY_POWDER_STATUS_META[dryPowderStatus];
  const fmt = useFormat();
  const t = useTranslations("portfolio");
  const tTerms = useTranslations("terms");
  const targetPct = dryPowderBps / 100;
  const animatedPct = useAnimatedCounter(targetPct, 800, 2);
  const toneClass =
    meta.tone === "allow"
      ? "bg-allow/15 text-allow-foreground border-allow/40"
      : meta.tone === "warn"
        ? "bg-warn/15 text-warn-foreground border-warn/40"
        : "bg-reject/15 text-reject-foreground border-reject/40";

  return (
    <Card
      aria-labelledby="strip-dry-powder-label"
      className={`relative overflow-hidden border border-border/60 bg-card/60 rounded-xl border-l-2 border-l-allow/60 ${dryPowderPulse(
        dryPowderStatus,
      )}`}
    >
      <CardContent className="flex flex-col gap-1 p-4">
        <div className="flex items-center justify-between">
          <span
            id="strip-dry-powder-label"
            className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
          >
            {t("summary.dryPowder")}
          </span>
          <Snowflake className="size-3.5 text-muted-foreground" aria-hidden />
        </div>
        <p
          className="font-serif text-3xl font-bold tracking-tight house-num house-text-gradient-gold"
          aria-label={t("summary.dryPowderAria", {
            value: fmt.bps(dryPowderBps),
            status: tTerms(`dryPowder.${dryPowderStatus}.label`),
          })}
        >
          {fmt.decimal(animatedPct, { minDecimals: 2, maxDecimals: 2 })}
          <span className="ml-0.5 text-sm text-muted-foreground">%</span>
        </p>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className={`text-xs ${toneClass}`}>
            {tTerms(`dryPowder.${dryPowderStatus}.label`)}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {fmt.decimal(dryPowderBps, { maxDecimals: 0 })}{"\u00a0"}bps
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {tTerms(`dryPowder.${dryPowderStatus}.note`)}
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * NAV cell — an echo of the pie's centre label. Smaller serif numeral so
 * the strip reads as a coherent summary, not a duplicate hero.
 */
function NavCell({ nav, currency }: { nav: string; currency: string }) {
  const fmt = useFormat();
  // The NAV comes in as a string ("264500.00"); the animated counter
  // works in numbers. We tween the underlying number, then write it
  // the way the pie's centre label does: rounded, without cents.
  const navNumber = Number.parseFloat(nav) || 0;
  const animatedNav = useAnimatedCounter(navNumber, 800, 2);
  const display = fmt.money(animatedNav, { cents: false });
  const t = useTranslations("portfolio");
  return (
    <Card
      aria-labelledby="strip-nav-label"
      className="relative overflow-hidden border border-border/60 bg-card/60 rounded-xl border-l-2 border-l-primary/60 col-span-2 order-first sm:order-none sm:col-span-1"
    >
      <CardContent className="flex flex-col gap-1 p-4">
        <div className="flex items-center justify-between">
          <span
            id="strip-nav-label"
            className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
          >
            {t("summary.nav")}
          </span>
          <Wallet className="size-3.5 text-muted-foreground" aria-hidden />
        </div>
        <p
          className="font-serif text-3xl font-bold tracking-tight house-num house-text-gradient-gold"
          aria-label={t("summary.navAria", { value: display, currency })}
        >
          {display}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("summary.bookCurrency", { currency })}
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * Positions cell — the count of distinct assets held. The number is the
 * "breadth" signal: a thin book (1–3 positions) is concentrated; a wide
 * book (10+) is diversified. Animated counter tweens the count on change.
 */
function PositionsCell({ count }: { count: number }) {
  const animatedCount = useAnimatedCounter(count, 600, 0);
  const t = useTranslations("portfolio");
  return (
    <Card
      aria-labelledby="strip-positions-label"
      className="relative overflow-hidden border border-border/60 bg-card/60 rounded-xl border-l-2 border-l-warn/60"
    >
      <CardContent className="flex flex-col gap-1 p-4">
        <div className="flex items-center justify-between">
          <span
            id="strip-positions-label"
            className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
          >
            {t("summary.positions")}
          </span>
          <Info className="size-3.5 text-muted-foreground" aria-hidden />
        </div>
        <p
          className="font-serif text-3xl font-bold tracking-tight house-num text-foreground"
          aria-label={t("summary.positionsAria", { count })}
        >
          {Math.round(animatedCount)}
        </p>
        <p className="text-xs text-muted-foreground">
          {t("summary.positionsNote")}
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * AI role cell — surfaces whether the AI inside the trust is proposing
 * (Advisor) or operating (Operator). The chip colour flips from emerald
 * (advisory) to gold (operating) so the owner can see the AI's posture
 * at a glance. The cell pulses `.house-pulse-operator` (rose) when the
 * AI is operating — the "AI live" indicator. A kill-switch state
 * overrides everything to a rose chip because the kill switch blocks
 * ALL trade paths.
 */
function AiRoleCell({
  mode,
  aiRole,
  killSwitchActive,
}: {
  mode: TrustMode;
  aiRole: NormalizedPortfolio["aiRole"];
  killSwitchActive: boolean;
}) {
  const modeMeta = TRUST_MODE_META[mode];
  const isOperating = modeMeta.aiOperates || aiRole === "operator";
  const aiOff = aiRole === "advisor-off";
  const t = useTranslations("portfolio");
  const tTerms = useTranslations("terms");

  // Kill switch overrides everything — trade permission is revoked.
  if (killSwitchActive) {
    return (
      <Card
        aria-labelledby="strip-ai-role-label"
        className="relative overflow-hidden border border-border/60 bg-card/60 rounded-xl border-l-2 border-l-reject/80 bg-reject/5 house-pulse-operator col-span-2 sm:col-span-1"
      >
        <CardContent className="flex flex-col gap-1 p-4">
          <div className="flex items-center justify-between">
            <span
              id="strip-ai-role-label"
              className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
            >
              {t("summary.ai")}
            </span>
            <ShieldAlert
              className="size-3.5 text-reject-foreground"
              aria-hidden
            />
          </div>
          <p className="font-serif text-3xl font-bold tracking-tight text-reject-foreground">
            {t("summary.halted")}
          </p>
          <Badge
            variant="outline"
            className="w-fit bg-reject/15 text-reject-foreground border-reject/40 text-xs"
          >
            {t("summary.killSwitch")}
          </Badge>
          <p className="text-xs text-muted-foreground">{t("summary.haltedNote")}</p>
        </CardContent>
      </Card>
    );
  }

  const chipClass = aiOff
    ? "bg-muted text-muted-foreground border-border/60"
    : isOperating
      ? "bg-primary/15 text-primary border-primary/40"
      : "bg-allow/15 text-allow-foreground border-allow/40";

  const roleLabel = t("summary.aiNone");

  const Icon = isOperating ? Bot : ShieldCheck;
  const iconClass = isOperating ? "text-primary" : "text-allow-foreground";

  return (
    <Card
      aria-labelledby="strip-ai-role-label"
      className={`relative overflow-hidden border border-border/60 bg-card/60 rounded-xl border-l-2 col-span-2 sm:col-span-1 ${
        isOperating
          ? "border-l-primary/80 house-pulse-operator"
          : "border-l-allow/60"
      }`}
    >
      <CardContent className="flex flex-col gap-1 p-4">
        <div className="flex items-center justify-between">
          <span
            id="strip-ai-role-label"
            className="text-xs font-semibold uppercase tracking-widest text-muted-foreground"
          >
            {t("summary.ai")}
          </span>
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                  aria-label={t("summary.aiInfoAria")}
                >
                  <Info className="size-3.5" aria-hidden />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-[16rem]">
                <p className="text-xs leading-relaxed">{t("summary.aiInfo")}</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
        <div className="flex items-center gap-2">
          <Icon className={`size-5 ${iconClass}`} aria-hidden />
          <p
            className={`font-serif text-3xl font-bold tracking-tight ${
              isOperating ? "text-primary" : "text-foreground"
            }`}
          >
            {roleLabel}
          </p>
        </div>
        <Badge variant="outline" className={`w-fit text-xs ${chipClass}`}>
          {t("summary.modeChip", { mode: tTerms(`mode.${mode}.name`) })}
        </Badge>
        <p className="text-xs text-muted-foreground">{t("summary.aiNote")}</p>
      </CardContent>
    </Card>
  );
}
