/**
 * Reference-priser for v1 Observe (owner direction Task 11; plan §6 —
 * MarketService kommer i Phase 1).
 *
 * Hardkodete reference-priser i USDC (book currency). Byttes ut med
 * MarketService i Phase 1 når live data er koblet. Verdier er
 * realistiske per oktober 2026 — de er IKKE for handel; de er bare
 * rådgivnings-NAV-regning.
 *
 * Konvensjoner:
 *   - Stablecoins (USDC/USDT/DAI/FRAX) = 1.0
 *   - Liquid staking receipts (stETH/rETH/cbETH) = 2500 (paritet med ETH)
 *   - BTC/WBTC = 60000
 *   - ETH = 2500
 *   - SOL = 130
 *   - Andre kjente assets — se tabellen under.
 *   - Ukjente assets: INGEN pris. `referencePrice` returnerer
 *     `price: null`. Den pleide å returnere 1.0 med et `known: false`-
 *     flagg som caller skulle videreformidle — ingen gjorde det, så en
 *     million PEPE sto som en $1 000 000-posisjon. Null kan ikke droppes
 *     på samme måte; typetvinger caller til å håndtere det.
 *
 * Math caveat: v0 bruker JS Number. Produksjon MÅ bruke fixed-point
 * decimal lib (decimal.js / bignumber.js). Ikke installer i v0 — dette
 * er den eksplisitte JSDoc-advarselen.
 */

/**
 * Map av assetId (lowercase) → reference price i USDC.
 *
 * Case-insensitive lookup via `referencePrice(assetId)`. Verdier er
 * statiske konstanter — aldri endre uten en ny commit og en melding
 * i worklog (rådgivnings-NAV må være deterministisk for replay).
 */
export const REFERENCE_PRICES: Readonly<Record<string, number>> = Object.freeze({
  // stablecoins — exactly 1.0 USDC
  usdc: 1.0,
  usdt: 1.0,
  dai: 1.0,
  frax: 1.0,
  rlusd: 1.0, // Ripple's stablecoin
  // liquid staking receipts — paritet med ETH
  steth: 2500,
  reth: 2500,
  cbeth: 2500,
  // conservative
  btc: 60000,
  wbtc: 60000,
  eth: 2500,
  // balanced
  sol: 130,
  arb: 0.8,
  op: 1.5,
  avax: 25,
  uni: 7.5,
  aave: 100,
  ldo: 2.0,
  // XRP-ecosystem L1s (per eier direction — default portfolio)
  xrp: 2.30,
  xlm: 0.35,
  flr: 0.020,
  // aggressive (demo)
  doge: 0.1,
});

/**
 * Result av reference-price-oppslag. `price` er null hvis assetet ikke
 * er i tabellen — det er ingen fallback-pris.
 */
export interface ReferencePriceResult {
  /** Pris i USDC (book currency), eller null hvis assetet er ukjent. */
  price: number | null;
  /** True hvis asset er i REFERENCE_PRICES. */
  known: boolean;
  /** Source-string for audit / display. "unpriced" hvis ukjent. */
  source: string;
}

/**
 * Slå opp reference-pris for en asset. Case-insensitive. For ukjente
 * assets returneres `price: null` — 1.0 USDC er ikke et anslag på
 * noe som helst, så det lages ikke en pris. Callere som verdisetter
 * posisjoner går via `resolveAssetPrice` (price-aggregator.ts), som
 * foretrekker live priser og lar ukjente assets være upriserte.
 *
 * Pure function; ingen side-effects eller I/O. Trygg å kalle fra både
 * server og seed-script.
 */
export function referencePrice(assetId: string): ReferencePriceResult {
  const key = assetId.toLowerCase();
  const price = Object.hasOwn(REFERENCE_PRICES, key)
    ? REFERENCE_PRICES[key]
    : undefined;
  if (typeof price === "number") {
    return {
      price,
      known: true,
      source: "reference-prices-v0",
    };
  }
  return {
    price: null,
    known: false,
    source: "unpriced",
  };
}
