import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import {
  bps,
  createFormat,
  date,
  dateTime,
  decimal,
  money,
  monthDay,
  percent,
  quantity,
  relativeTime,
  utcStamp,
} from "@/lib/format";
import type { Locale } from "@/i18n/config";

/**
 * One way to write an amount, a share and a date, in both languages.
 * The strings are the point of these tests: if one changes, it should
 * be because someone decided the app writes numbers differently — and
 * then the table in src/lib/format.ts changes with it.
 *
 * The last group looks at the components: they hand their numbers to
 * this module and do not format on their own.
 */

const ROOT = join(import.meta.dir, "..");

/** Files under the components and the page that are never shown. */
const NOT_SHOWN = new Set([
  // The owner's own file with the real-time price work (phase 3).
  "components/house/positions-card-view.tsx",
  // Components no screen mounts any more (docs/ui-redesign-plan.md).
  "components/advisory/allocation-advice-table.tsx",
  "components/advisory/architecture-overview.tsx",
  "components/ui/calendar.tsx",
  "components/ui/chart.tsx",
]);

/** Where a number is turned into a string to be stored or passed on,
 * not to be read. */
const PASSED_ON: Record<string, string> = {
  "components/onboarding/types.ts": "the preview's NAV is passed on as a string",
  "components/house/mandate-editor.tsx": "the leverage cap is stored with one decimal",
  "components/portfolio/types.ts": "an asset's NAV contribution is passed on as a string",
};

/** Writing a number on the screen without this module. */
const OWN_WAY = /\b(?:toFixed|toExponential|toPrecision|toLocale(?:Date|Time)?String)\s*\(|\bIntl\./;
/** The helpers this module replaced. */
const OLD_HELPER =
  /\bfunction (?:formatMoney|formatNumber|formatRelative|formatMoneyShort|formatMoneyFull|formatNavShort|formatAsOf|formatPreviewCost|trimMoney|trimNumber|bpsToPercent)\b/;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

const BOTH = ["da", "en"] as const satisfies readonly Locale[];

describe("amounts", () => {
  test("with cents", () => {
    expect(money(251_500, "da")).toBe("$251.500,00");
    expect(money(251_500, "en")).toBe("$251,500.00");
    expect(money(0.02, "da")).toBe("$0,02");
    expect(money(0.02, "en")).toBe("$0.02");
    expect(money(999.995, "en")).toBe("$1,000.00");
    expect(money(1234.5, "da")).toBe("$1.234,50");
  });

  test("rounded, for the large figure on a screen", () => {
    expect(money(251_500.4, "da", { cents: false })).toBe("$251.500");
    expect(money(251_500.5, "en", { cents: false })).toBe("$251,501");
    expect(money(0, "da", { cents: false })).toBe("$0");
    expect(money(999, "en", { cents: false })).toBe("$999");
    expect(money(1000, "en", { cents: false })).toBe("$1,000");
  });

  test("a loss carries its sign in front of the currency", () => {
    expect(money(-1234.5, "da")).toBe("-$1.234,50");
    expect(money(-1234.5, "en")).toBe("-$1,234.50");
    expect(money(-0.001, "en")).toBe("$0.00");
    expect(money(-0.4, "en", { cents: false })).toBe("$0");
  });

  test("read from the database or the screen", () => {
    // The book keeps amounts as plain strings; intents and fills carry
    // them already written out.
    expect(money("75000", "en")).toBe("$75,000.00");
    expect(money("0.02", "en")).toBe("$0.02");
    expect(money("$1,234.50", "en")).toBe("$1,234.50");
    expect(money("$1 234.50", "da")).toBe("$1.234,50");
  });

  test("what is not a number is shown as nothing, in both languages", () => {
    for (const locale of BOTH) {
      expect(money("", locale)).toBe(money(0, locale));
      expect(money("—", locale)).toBe(money(0, locale));
      expect(money(Number.NaN, locale)).toBe(money(0, locale));
    }
  });
});

describe("quantities and bare numbers", () => {
  test("whole numbers are grouped, decimals show only when there are any", () => {
    expect(quantity(75_000, "da")).toBe("75.000");
    expect(quantity(75_000, "en")).toBe("75,000");
    expect(quantity(1.2, "da")).toBe("1,2");
    expect(quantity(1.2, "en")).toBe("1.2");
    expect(quantity(0.02, "en")).toBe("0.02");
    expect(quantity(1.5, "en")).toBe("1.5");
    // A crypto amount can be finer than cents.
    expect(quantity(0.12345678, "en")).toBe("0.12345678");
    expect(quantity(0.12345678, "en", { maxDecimals: 6 })).toBe("0.123457");
  });

  test("a quantity that is not a number is given back as it came", () => {
    expect(quantity("", "en")).toBe("0");
    expect(quantity("—", "en")).toBe("—");
  });

  test("a bare number for what is not an amount", () => {
    expect(decimal(2.5, "da")).toBe("2,5");
    expect(decimal(2.5, "en")).toBe("2.5");
    expect(decimal(2, "en", { minDecimals: 1 })).toBe("2.0");
    expect(decimal(0.4, "da")).toBe("0,4");
  });
});

describe("shares", () => {
  test("in percent, with the language's way of writing it", () => {
    expect(percent(28.36, "da")).toBe("28,36\u00a0%");
    expect(percent(28.36, "en")).toBe("28.36%");
    // Danish keeps a space before the sign, and it is not a place to
    // break the line.
    expect(percent(63.1, "da", { decimals: 1 })).toBe("63,1\u00a0%");
    expect(percent(63.1, "en", { decimals: 1 })).toBe("63.1%");
  });

  test("in basis points, as the book keeps them", () => {
    expect(bps(2836, "en")).toBe("28.36%");
    expect(bps(2836, "da")).toBe("28,36\u00a0%");
    expect(bps(10, "en")).toBe("0.10%");
    expect(bps(6310, "da", { decimals: 1 })).toBe("63,1\u00a0%");
    expect(bps(631, "da", { decimals: 2 })).toBe("6,31\u00a0%");
    expect(bps(-123, "en")).toBe("-1.23%");
  });
});

describe("days and moments", () => {
  test("a day", () => {
    expect(date(new Date(2026, 11, 15), "da")).toBe("15. dec. 2026");
    expect(date(new Date(2026, 11, 15), "en")).toBe("15 Dec 2026");
    expect(date(new Date(2026, 0, 5), "da")).toBe("5. jan. 2026");
    expect(date(new Date(2026, 4, 1), "da")).toBe("1. maj 2026");
  });

  test("a day with its time", () => {
    expect(dateTime(new Date(2026, 11, 15, 14, 5), "da")).toBe("15. dec. 2026 14:05");
    expect(dateTime(new Date(2026, 11, 15, 14, 5), "en")).toBe("15 Dec 2026 14:05");
  });

  test("a day without its year, as an axis writes it", () => {
    expect(monthDay(new Date(2026, 11, 15), "da")).toBe("15. dec.");
    expect(monthDay(new Date(2026, 11, 15), "en")).toBe("Dec 15");
    expect(monthDay(new Date(2026, 0, 5), "da")).toBe("5. jan.");
  });

  test("a moment in UTC is written the same in both languages", () => {
    expect(utcStamp("2026-12-15T14:30:00Z")).toBe("2026-12-15 14:30 UTC");
    // A time with its own offset is moved to UTC first.
    expect(utcStamp("2026-12-15T16:30:00+02:00")).toBe("2026-12-15 14:30 UTC");
    expect(utcStamp(new Date(0))).toBe("1970-01-01 00:00 UTC");
  });

  test("what is not a date is a dash", () => {
    for (const locale of BOTH) {
      expect(date("not a date", locale)).toBe("—");
      expect(dateTime("not a date", locale)).toBe("—");
      expect(relativeTime("not a date", locale)).toBe("—");
    }
    expect(utcStamp("not a date")).toBe("—");
  });
});

describe("how long ago", () => {
  // Local noon, so the test reads the same in every time zone.
  const now = new Date(2026, 11, 15, 12, 0, 0).getTime();
  const ago = (ms: number) => now - ms;
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;

  test("shortly, in the language's own units", () => {
    expect(relativeTime(ago(90_000), "da", now)).toBe("2 min");
    expect(relativeTime(ago(90_000), "en", now)).toBe("2m");
    expect(relativeTime(ago(5 * HOUR), "da", now)).toBe("5 t");
    expect(relativeTime(ago(5 * HOUR), "en", now)).toBe("5h");
    expect(relativeTime(ago(2 * DAY), "da", now)).toBe("2 d");
    expect(relativeTime(ago(2 * DAY), "en", now)).toBe("2d");
  });

  test("under a minute, and in the future, it is now", () => {
    expect(relativeTime(ago(30_000), "da", now)).toBe("nu");
    expect(relativeTime(ago(30_000), "en", now)).toBe("now");
    expect(relativeTime(now + 3_600_000, "en", now)).toBe("now");
  });

  test("from a month back it is the day itself", () => {
    expect(relativeTime(ago(45 * DAY), "da", now)).toBe("31. okt. 2026");
    expect(relativeTime(ago(45 * DAY), "en", now)).toBe("31 Oct 2026");
  });

  test("takes the clock as a parameter, and works without it", () => {
    expect(typeof relativeTime(Date.now() - 3_600_000, "en")).toBe("string");
  });
});

describe("bound to a language", () => {
  test("createFormat gives the same functions with the language filled in", () => {
    const da = createFormat("da");
    const en = createFormat("en");
    expect(da.money("251500")).toBe("$251.500,00");
    expect(en.money("251500")).toBe("$251,500.00");
    expect(da.bps(2836)).toBe("28,36\u00a0%");
    expect(en.quantity(75000)).toBe("75,000");
    expect(da.decimal(2.5)).toBe("2,5");
    expect(da.date(new Date(2026, 11, 15))).toBe("15. dec. 2026");
    expect(da.utcStamp("2026-12-15T14:30:00Z")).toBe("2026-12-15 14:30 UTC");
    expect(en.relativeTime(new Date(2026, 11, 15, 7), new Date(2026, 11, 15, 12).getTime())).toBe("5h");
  });
});

describe("in the components", () => {
  const src = join(ROOT, "src");
  const files = ["components", "app"].flatMap((dir) => sourceFiles(join(src, dir)));

  test("a shown number is written by this module, nowhere else", () => {
    const ownWay: string[] = [];
    for (const file of files) {
      const path = relative(src, file).replace(/\\/g, "/");
      // The API routes answer with data, not with text for the screen.
      if (NOT_SHOWN.has(path) || path.startsWith("app/api/")) continue;
      if (path in PASSED_ON) continue;
      readFileSync(file, "utf8").split("\n").forEach((line, i) => {
        if (OWN_WAY.test(line)) ownWay.push(`${path}:${i + 1} ${line.trim().slice(0, 60)}`);
      });
    }
    expect(ownWay).toEqual([]);
  });

  test("the strings that are passed on are the only exceptions, and they exist", () => {
    for (const path of Object.keys(PASSED_ON)) {
      const source = readFileSync(join(src, path), "utf8");
      expect(OWN_WAY.test(source), `${path} still has its passed-on number`).toBe(true);
    }
    for (const path of NOT_SHOWN) {
      expect(sourceFiles(src).some((file) => relative(src, file).replace(/\\/g, "/") === path), `${path} exists`).toBe(true);
    }
  });

  test("none of the old per-file helpers comes back", () => {
    const back: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      if (OLD_HELPER.test(source)) back.push(relative(src, file).replace(/\\/g, "/"));
    }
    expect(back).toEqual([]);
  });
});
