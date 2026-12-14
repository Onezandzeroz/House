import { describe, expect, test } from "bun:test";

import { MarketRegime } from "@/server/domain/regime";
import {
  createRegimeDetector,
  type RegimeMark,
} from "@/server/services/regime-detector";

const DAY_MS = 86_400_000;
const END = new Date("2026-12-14T00:00:00.000Z");

/**
 * `days` daily closes that compound at `dailyLogReturn` from `start`.
 * At +0.8% a day a 30-day window is about +27% and 90 days about +92%,
 * comfortably beyond the detector's ±20% / ±30% momentum thresholds.
 */
function trendingHistory(
  days: number,
  dailyLogReturn: number,
  start = 100,
): NonNullable<RegimeMark["history"]> {
  return Array.from({ length: days }, (_, i) => ({
    t: new Date(END.getTime() - (days - 1 - i) * DAY_MS),
    price: String(start * Math.exp(dailyLogReturn * i)),
  }));
}

function mark(assetId: string, history?: RegimeMark["history"]): RegimeMark {
  return { assetId, price: history?.at(-1)?.price ?? "100", history };
}

describe("regime detector", () => {
  const detector = createRegimeDetector();

  test("no marks defaults to ranging with no signals", () => {
    const regime = detector.detect([]);

    expect(regime.regime).toBe(MarketRegime.Ranging);
    expect(regime.confidence).toBe(0);
    expect(regime.signals).toEqual([]);
  });

  test("fewer than 7 samples is not enough history: ranging, neutral signals, no confidence", () => {
    const regime = detector.detect([mark("btc", trendingHistory(6, 0.008))]);

    expect(regime.regime).toBe(MarketRegime.Ranging);
    expect(regime.confidence).toBe(0);
    expect(regime.signals.length).toBeGreaterThan(0);
    expect(regime.signals.every((s) => s.direction === "neutral")).toBe(true);
  });

  test("a sustained uptrend is a bull regime", () => {
    const regime = detector.detect([mark("btc", trendingHistory(200, 0.008))]);

    expect(regime.regime).toBe(MarketRegime.Bull);
    expect(regime.confidence).toBeGreaterThan(0.5);
    expect(regime.signals.filter((s) => s.direction === "bull").length).toBeGreaterThanOrEqual(3);
    expect(regime.signals.filter((s) => s.direction === "bear").length).toBeLessThanOrEqual(1);
  });

  test("a sustained downtrend is a bear regime", () => {
    const regime = detector.detect([mark("btc", trendingHistory(200, -0.008))]);

    expect(regime.regime).toBe(MarketRegime.Bear);
    expect(regime.confidence).toBeGreaterThan(0.5);
    expect(regime.signals.filter((s) => s.direction === "bear").length).toBeGreaterThanOrEqual(3);
  });

  test("a flat market is ranging", () => {
    const flat = Array.from({ length: 200 }, (_, i) => ({
      t: new Date(END.getTime() - (199 - i) * DAY_MS),
      price: "100",
    }));

    const regime = detector.detect([mark("btc", flat)]);

    expect(regime.regime).toBe(MarketRegime.Ranging);
    expect(regime.signals.every((s) => s.direction === "neutral")).toBe(true);
  });

  test("BTC is the reference asset when it is present", () => {
    // SOL is in a bear trend, BTC in a bull trend: the call must follow BTC.
    const regime = detector.detect([
      mark("sol", trendingHistory(200, -0.008)),
      mark("btc", trendingHistory(200, 0.008)),
    ]);

    expect(regime.regime).toBe(MarketRegime.Bull);
  });

  test("falls back to ETH when BTC is absent, and to the first mark when neither is held", () => {
    const eth = detector.detect([
      mark("sol", trendingHistory(200, -0.008)),
      mark("eth", trendingHistory(200, 0.008)),
    ]);
    const first = detector.detect([mark("sol", trendingHistory(200, -0.008))]);

    expect(eth.regime).toBe(MarketRegime.Bull);
    expect(first.regime).toBe(MarketRegime.Bear);
  });

  test("every signal carries evidence a person can read", () => {
    const regime = detector.detect([mark("btc", trendingHistory(200, 0.008))]);

    for (const signal of regime.signals) {
      expect(signal.evidence.length).toBeGreaterThan(10);
      expect(signal.weight).toBeGreaterThan(0);
    }
    expect(regime.summary.length).toBeGreaterThan(0);
  });
});
