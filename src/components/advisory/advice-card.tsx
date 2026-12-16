"use client";

import * as React from "react";
import {
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  AlertOctagon,
  Sparkles,
  Newspaper,
  type LucideIcon,
} from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useFormat, type Format } from "@/hooks/use-format";
import { useTranslations } from "next-intl";
import { assetLine, categoryName } from "@/components/portfolio/portfolio-texts";

import type { AllocationAdvice } from "@/server/domain/advisory";
import type { RiskCategory } from "@/server/domain/bankroll";

/**
 * AdviceCard — a refined, wealth-management-style recommendation card
 * for a single allocation advice item. Reads like a private banker's
 * memo, not a crypto trading signal:
 *
 *   - Serif typography for the asset name + headline recommendation
 *   - Descriptive section labels ("Current Allocation", "Target
 *     Allocation", "Recommended Action")
 *   - The Trustee AI explanation reads like a personal wealth advisor's
 *     note — WHY the recommendation is made, in natural language
 *   - A "Market Context" placeholder (italic, muted) for future news
 *   - Subtle, muted tones — no loud green/red
 *   - Refined left accent matching the action type
 *
 *   ┌──────────────────────────────────────────────────────┐
 *   │  Bitcoin                                  ↑ ADD       │
 *   │  BTC · Conservative sleeve                            │
 *   │  ──────────────────────────────────────────────────── │
 *   │  RECOMMENDATION                                      │
 *   │  Increase allocation to Bitcoin by 6.30%              │
 *   │  (+15,802.45 USDC)                                    │
 *   │  ──────────────────────────────────────────────────── │
 *   │  CURRENT ALLOCATION    TARGET ALLOCATION              │
 *   │  28.70%                 35.00%                        │
 *   │  ──────────────────────────────────────────────────── │
 *   │  ✦ TRUSTEE AI — ADVISORY NOTE                        │
 *   │  Bitcoin is the dominant store-of-value asset...     │
 *   │  [full explanation]                                   │
 *   │  ──────────────────────────────────────────────────── │
 *   │  📰 MARKET CONTEXT                                    │
 *   │  Market context will appear here when news is         │
 *   │  connected.                                          │
 *   └──────────────────────────────────────────────────────┘
 */

// ---------------------------------------------------------------------------
// Action metadata (refined — subtle, muted tones)
// ---------------------------------------------------------------------------

/** How an action looks. Its name and its line are the texts
 * "advisory.advice.action.<action>.*". */
interface ActionMeta {
  icon: LucideIcon;
  accent: string; // left-border accent
  tone: string; // text tone for the action word
}

const ACTION_META: Record<AllocationAdvice["action"], ActionMeta> = {
  add: {
    icon: ArrowUpRight,
    accent: "before:bg-allow/30",
    tone: "text-allow-foreground/80",
  },
  reduce: {
    icon: ArrowDownRight,
    accent: "before:bg-warn/30",
    tone: "text-warn-foreground/80",
  },
  hold: {
    icon: Minus,
    accent: "before:bg-border/30",
    tone: "text-muted-foreground",
  },
  exit: {
    icon: AlertOctagon,
    accent: "before:bg-reject/30",
    tone: "text-reject-foreground/80",
  },
};

// An asset's name is the first part of its line, "terms.assetLine.<id>"
// (src/components/portfolio/portfolio-texts.ts).

// ---------------------------------------------------------------------------
// A notional with its sign
// ---------------------------------------------------------------------------

/** An advice's notional with its sign in front and no currency sign —
 * the text next to it names the currency: "+15.337,87". */
function signedNotional(raw: string, fmt: Format): string {
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  const sign = raw.trim().startsWith("+") ? "+" : n < 0 ? "-" : "";
  return sign + fmt.decimal(Math.abs(n), { minDecimals: 2, maxDecimals: 2 });
}

// ---------------------------------------------------------------------------
// The card
// ---------------------------------------------------------------------------

export interface AdviceCardProps {
  advice: AllocationAdvice;
  bookCurrency: string;
}

export function AdviceCard({ advice, bookCurrency }: AdviceCardProps) {
  const meta = ACTION_META[advice.action];
  const ActionIcon = meta.icon;
  const fmt = useFormat();
  const t = useTranslations("advisory");
  const tTerms = useTranslations("terms");
  const name = assetLine(tTerms, advice.assetId).split(" · ")[0]!;
  const category = categoryName(tTerms, advice.riskCategory);
  // What the advice rests on. The server's own reason is quoted as it is.
  const aiNote = t(`advice.note.${advice.action}`, {
    name,
    current: fmt.bps(advice.currentWeightBps),
    target: fmt.bps(advice.targetWeightBps),
    delta: fmt.bps(Math.abs(advice.deltaBps)),
    notional: signedNotional(advice.notionalChange, fmt),
    currency: bookCurrency,
    category,
    reason: advice.reason,
  });

  const deltaSign = advice.deltaBps > 0 ? "+" : "";

  return (
    <Card
      className={cn(
        "relative overflow-hidden border-border/40 bg-card/30 transition-colors hover:bg-card/50",
        "before:absolute before:left-0 before:top-0 before:bottom-0 before:w-[3px]",
        meta.accent,
      )}
    >
      <CardContent className="flex flex-col gap-4 p-5 sm:p-6">
        {/* ── Header: asset name + action ───────────────────── */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="font-serif text-xl font-bold tracking-tight text-foreground">
              {name}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {t("advice.sleeveLine", { asset: advice.assetId, category })}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <ActionIcon className={cn("size-4", meta.tone)} aria-hidden />
            <span className={cn("text-xs font-semibold uppercase tracking-[0.2em]", meta.tone)}>
              {t(`advice.action.${advice.action}.label`)}
            </span>
          </div>
        </div>

        {/* ── Fading gradient banner under the title ────────── */}
        <div
          aria-hidden
          className={cn(
            "h-[2px] w-full rounded-full",
            "bg-gradient-to-r from-transparent via-primary/40 to-transparent",
            advice.action === "add" && "from-transparent via-allow/40 to-transparent",
            advice.action === "reduce" && "from-transparent via-warn/40 to-transparent",
            advice.action === "exit" && "from-transparent via-reject/40 to-transparent",
          )}
        />

        {/* ── Trustee AI advisory note (right under the title) ─ */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="size-3 text-primary/60" aria-hidden />
            <span className="text-xs font-medium uppercase tracking-[0.2em] text-primary/70">
              {t("advice.noteLabel")}
            </span>
          </div>
          <p className="text-lg leading-[1.7] text-foreground/80">
            {aiNote}
          </p>
        </div>

        {/* ── Hairline divider ──────────────────────────────── */}
        <div className="house-hairline" aria-hidden />

        {/* ── Recommendation ────────────────────────────────── */}
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground/60">
            {t("advice.recommendation")}
          </span>
          <p className="text-base leading-relaxed text-foreground/90">
            {t.rich("advice.line", {
              verb: t(`advice.action.${advice.action}.line`),
              name,
              delta: fmt.bps(Math.abs(advice.deltaBps)),
              notional: signedNotional(advice.notionalChange, fmt),
              currency: bookCurrency,
              num: (chunks) => (
                <span className="font-mono font-semibold house-num">{chunks}</span>
              ),
              muted: (chunks) => (
                <span className="text-muted-foreground"> {chunks}</span>
              ),
            })}
          </p>
        </div>

        {/* ── Current + Target allocation ───────────────────── */}
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground/60">
              {t("advice.current")}
            </span>
            <span className="font-serif text-xl font-semibold text-foreground house-num">
              {fmt.bps(advice.currentWeightBps)}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground/60">
              {t("advice.target")}
            </span>
            <span className="font-serif text-xl font-semibold text-muted-foreground house-num">
              {fmt.bps(advice.targetWeightBps)}
            </span>
          </div>
        </div>

        {/* ── Delta indicator ───────────────────────────────── */}
        <div className="flex items-center justify-between text-xs">
          <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground/60">
            {t("advice.adjustment")}
          </span>
          <span
            className={cn(
              "font-mono house-num font-medium",
              advice.deltaBps > 0
                ? "text-allow-foreground/70"
                : advice.deltaBps < 0
                  ? "text-warn-foreground/70"
                  : "text-muted-foreground",
            )}
          >
            {deltaSign}
            {fmt.bps(advice.deltaBps)}
          </span>
        </div>

        {/* ── Engine rationale ──────────────────────────────── */}
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground/60">
            {t("advice.rationale")}
          </span>
          <p className="text-sm italic leading-relaxed text-muted-foreground/70">
            {advice.reason}
          </p>
        </div>

        {/* ── Market context (placeholder for news) ─────────── */}
        <div className="house-hairline" aria-hidden />
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <Newspaper className="size-3 text-muted-foreground/50" aria-hidden />
            <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground/60">
              {t("advice.context")}
            </span>
          </div>
          <p className="text-sm italic leading-relaxed text-muted-foreground/50">
            {t("advice.contextNote", { name })}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// AdviceCardGrid — single-column stack (full width, one under another)
// ---------------------------------------------------------------------------

export function AdviceCardGrid({
  advice,
  bookCurrency,
}: {
  advice: AllocationAdvice[];
  bookCurrency: string;
}) {
  const t = useTranslations("advisory");
  if (advice.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border/60 px-3 py-6 text-center text-sm text-muted-foreground">
        {t("advice.none")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {advice.map((item, i) => (
        <AdviceCard key={`${item.assetId}-${i}`} advice={item} bookCurrency={bookCurrency} />
      ))}
    </div>
  );
}
