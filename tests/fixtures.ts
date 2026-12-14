/**
 * Shared fixtures for the unit tests.
 *
 * Everything here is built through the domain's own zod schemas or typed
 * against its interfaces, so a fixture cannot drift from the contract it
 * is meant to exercise.
 */

import {
  AccountKind,
  Confidence,
  KeyScope,
  MarkKind,
  PositionState,
  type BookState,
} from "@/server/domain/book";
import {
  BankrollPrinciplesSchema,
  type BankrollPrinciples,
} from "@/server/domain/bankroll";
import { EthicsListSchema, type EthicsList } from "@/server/domain/ethics";
import { MandateSchema, type Mandate } from "@/server/domain/mandate";
import { OperatingMode } from "@/server/domain/modes";
import { MarketRegime, type RegimeState } from "@/server/domain/regime";

const NOW = new Date("2026-12-14T00:00:00.000Z");

/** One holding in a test book: how much, and at what price per unit.
 *  `price: null` is a holding no price source covers — it gets a
 *  position and no mark. */
export interface HeldAsset {
  assetId: string;
  quantity: string;
  price: string | null;
}

/**
 * A one-account book with one free position per asset and a reference
 * mark for every asset that has a price. Enough for the policy engine
 * (which reads marks) and the advisor (which reads positions and marks).
 */
export function makeBookState(
  assets: HeldAsset[],
  killSwitchActive = false,
): BookState {
  const account = {
    id: "acct-1",
    bookId: "book-1",
    kind: AccountKind.Cex,
    venue: "binance",
    ref: "kms-ref-1",
    keyScope: KeyScope.Read,
    withdrawAllow: [],
    active: true,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const positions = assets.map((a, i) => ({
    id: `pos-${i + 1}`,
    bookId: "book-1",
    accountId: account.id,
    assetId: a.assetId,
    state: PositionState.Free,
    quantity: a.quantity,
    source: "user-manual",
    confidence: Confidence.Low,
    asOf: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  }));

  const marks: BookState["marks"] = {};
  for (const [i, a] of assets.entries()) {
    if (a.price === null) continue;
    marks[a.assetId] = {
      id: `mark-${i + 1}`,
      bookId: "book-1",
      assetId: a.assetId,
      kind: MarkKind.Reference,
      price: a.price,
      liquidity: null,
      source: "test",
      observedAt: NOW,
      createdAt: NOW,
    };
  }

  return {
    bookId: "book-1",
    mode: OperatingMode.Observe,
    bookCurrency: "USDC",
    accounts: [account],
    positions,
    lots: [],
    marks,
    asOf: NOW,
    killSwitchActive,
  };
}

/** A moderate mandate whose universe is the default demo portfolio. */
export function makeMandate(overrides: Partial<Mandate> = {}): Mandate {
  return MandateSchema.parse({
    riskBudget: {
      maxSingleAssetWeightBps: 4000,
      maxStablecoinFloorBps: 3000,
      maxVenueConcentrationBps: 5000,
      maxPortfolioDrawdownBps: 2000,
      leverageCap: 1.0,
    },
    allowedActions: ["hold", "rebalance-spot", "stake", "unstake"],
    universe: ["usdc", "btc", "xrp", "xlm", "flr", "rlusd", "sol"],
    version: 1,
    ...overrides,
  });
}

/** What `makeEthics` accepts: any section may be given in part. */
export interface EthicsOverrides {
  version?: number;
  hardExclude?: {
    sanctionedAddresses?: string[];
    knownMixers?: string[];
    unverifiedContracts?: { chainId: string; address: string }[];
    userBlockedAssets?: string[];
  };
  softPrefer?: Partial<EthicsList["softPrefer"]>;
  toggles?: Partial<EthicsList["toggles"]>;
}

/** An ethics list with the schema defaults, plus any overrides. */
export function makeEthics(overrides: EthicsOverrides = {}): EthicsList {
  return EthicsListSchema.parse({
    hardExclude: {},
    softPrefer: {},
    toggles: {},
    version: 1,
    ...overrides,
  });
}

/** The owner-set bankroll principles at their defaults. */
export const DEFAULT_PRINCIPLES: BankrollPrinciples =
  BankrollPrinciplesSchema.parse({});

/** A regime call with no signal detail — for advisor tests. */
export function makeRegime(
  regime: MarketRegime = MarketRegime.Ranging,
): RegimeState {
  return {
    regime,
    confidence: 1,
    signals: [],
    observedAt: NOW,
    summary: `${regime} (test fixture)`,
  };
}
