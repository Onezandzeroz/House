import type { useTranslations } from "next-intl";

import { VENUE_KINDS } from "@/components/onboarding/types";

import type { RiskCategory } from "./types";

type Terms = ReturnType<typeof useTranslations<"terms">>;

/** Whether a stored value is one of the kinds of storage place House knows. */
export function isVenueKind(kind: string): kind is (typeof VENUE_KINDS)[number] {
  return (VENUE_KINDS as readonly string[]).includes(kind);
}

/** The name of a category: the text "terms.category.<category>". */
export function categoryName(tTerms: Terms, category: RiskCategory): string {
  return tTerms(`category.${category}`);
}

/**
 * The name of a storage place's kind. A kind House does not know is shown
 * as it is stored.
 */
export function venueKindName(tTerms: Terms, kind: string): string {
  return isVenueKind(kind) ? tTerms(`venueKind.${kind}.name`) : kind;
}

/** The same name in its short form, for narrow lines. */
export function venueKindShort(tTerms: Terms, kind: string): string {
  return isVenueKind(kind) ? tTerms(`venueKind.${kind}.short`) : kind;
}

/** The assets House has a line about; the lines are "terms.assetLine.<id>". */
const DESCRIBED_ASSETS = [
  "BTC",
  "ETH",
  "SOL",
  "XRP",
  "XLM",
  "FLR",
  "USDC",
  "USDT",
  "RLUSD",
  "DAI",
  "FRAX",
  "stETH",
  "rETH",
  "cbETH",
  "WBTC",
  "ARB",
  "OP",
  "AVAX",
  "UNI",
  "AAVE",
  "LDO",
  "DOGE",
] as const;

/**
 * An asset's line: its name, then " · ", then what it is. An asset
 * without a line is "{id} · a digital asset".
 */
export function assetLine(tTerms: Terms, assetId: string): string {
  const id = assetId.toUpperCase();
  if ((DESCRIBED_ASSETS as readonly string[]).includes(id)) {
    return tTerms(`assetLine.${id as (typeof DESCRIBED_ASSETS)[number]}`);
  }
  return tTerms("assetLineOther", { asset: assetId });
}

export type PortfolioTexts = ReturnType<typeof useTranslations<"portfolio">>;

/** The price sources House has a name for; the names are "portfolio.price.source.<id>". */
const PRICE_SOURCE_IDS = [
  "ftso",
  "ccxt",
  "coingecko",
  "reference-fallback",
  "reference-prices-v0",
  "unpriced",
] as const;

/** The name of a price source; one House has no name for is shown as it is stored. */
export function priceSourceName(t: PortfolioTexts, source: string): string {
  return (PRICE_SOURCE_IDS as readonly string[]).includes(source)
    ? t(`price.source.${source as (typeof PRICE_SOURCE_IDS)[number]}`)
    : source;
}

/** Several price sources by name: "Flare FTSO (on-chain), CoinGecko". */
export function priceSourceList(t: PortfolioTexts, sources: string[]): string {
  return sources.map((source) => priceSourceName(t, source)).join(", ");
}
