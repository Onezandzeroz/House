import type { Locale } from "@/i18n/config";

/**
 * How House writes an amount, a share and a date — in one place, so the
 * same number never looks different on two screens.
 *
 *                Danish        English
 *   amount       $197.994,00   $197,994.00
 *   rounded      $197.994      $197,994
 *   quantity     75.000        75,000
 *                1,2           1.2
 *   share        63,10 %       63.10%
 *   day          15. dec. 2026 15 Dec 2026
 *   time ago     2 d           2d
 *
 * Every function is a plain one of (value, locale): no hooks and no
 * clock of its own, so it can be used from a component, a test or the
 * server, and `createFormat` binds a language once. Components get
 * that from `useFormat()` (src/hooks/use-format.ts).
 *
 * Nothing here goes through `Intl`. The characters come from small
 * tables and `toFixed`, so the server and the browser — and any two
 * browsers — write exactly the same string, and English stays as it
 * reads today.
 */

/** What the app hands around as an amount: a number, or a string from
 * the database or the screen — "75000", "0.02", "$1,234.50". */
export type Amount = number | string;

/** A moment: a Date, an ISO string, or milliseconds since the epoch. */
export type Moment = Date | string | number;

export interface Separator {
  /** Between thousands: 251.500 / 251,500. */
  group: string;
  /** Before the decimals: 0,02 / 0.02. */
  decimal: string;
  /** Between a share and its sign: 63,10 % / 63.10%. */
  beforePercent: string;
  /** Between a duration and its unit: 2 d / 2d. */
  beforeUnit: string;
}

const SEPARATORS: Record<Locale, Separator> = {
  da: {
    group: ".",
    decimal: ",",
    // Not a line-break opportunity: the sign stays with its number.
    beforePercent: "\u00a0",
    beforeUnit: " ",
  },
  en: { group: ",", decimal: ".", beforePercent: "", beforeUnit: "" },
};

const MONTHS: Record<Locale, readonly string[]> = {
  da: ["jan.", "feb.", "mar.", "apr.", "maj", "jun", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

const UNITS: Record<Locale, { seconds: string; minutes: string; hours: string; days: string; now: string }> = {
  da: { seconds: "s", minutes: "min", hours: "t", days: "d", now: "nu" },
  en: { seconds: "s", minutes: "m", hours: "h", days: "d", now: "now" },
};

/** The number in an amount, or null when it is not one. */
function toNumber(value: Amount): number | null {
  const n = typeof value === "number" ? value : Number(String(value).replace(/[$\s,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/**
 * A number with between `minDecimals` and `maxDecimals` decimals —
 * trailing zeros are dropped, but never below the minimum — grouped by
 * thousands and written with the language's separators.
 */
function withSeparators(
  value: number,
  locale: Locale,
  minDecimals: number,
  maxDecimals: number,
): string {
  const { group, decimal } = SEPARATORS[locale];
  const fixed = value.toFixed(maxDecimals);
  const negative = fixed.startsWith("-");
  const [whole = "0", fraction = ""] = (negative ? fixed.slice(1) : fixed).split(".");
  const kept = Math.max(minDecimals, fraction.replace(/0+$/, "").length);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  const rest = fraction.slice(0, kept);
  return `${negative ? "-" : ""}${grouped}${rest ? decimal + rest : ""}`;
}

/** A bare number, for the few values that are not an amount: a
 * multiple ("2,5x"), a count of days. */
export function decimal(
  value: number,
  locale: Locale,
  options: { minDecimals?: number; maxDecimals?: number } = {},
): string {
  const max = options.maxDecimals ?? 2;
  return withSeparators(value, locale, Math.min(options.minDecimals ?? 0, max), max);
}

/** An amount in the trust's currency, with cents: $197.994,00. The sign
 * of a loss goes in front of the currency: -$12,50. */
export function money(value: Amount, locale: Locale, options: { cents?: boolean } = {}): string {
  const n = toNumber(value) ?? 0;
  const body =
    options.cents === false
      ? withSeparators(Math.round(Math.abs(n)), locale, 0, 0)
      : withSeparators(Math.abs(n), locale, 2, 2);
  // A loss too small to show is no loss: not "-$0,00".
  const loss = n < 0 && !/^0/.test(body);
  return `${loss ? "-" : ""}$${body}`;
}

/** How much of an asset: whole numbers are grouped, and up to
 * `maxDecimals` decimals show only when there are any — 75.000, 1,2. */
export function quantity(
  value: Amount,
  locale: Locale,
  options: { maxDecimals?: number } = {},
): string {
  const n = toNumber(value);
  if (n === null) return typeof value === "string" && value !== "" ? value : "0";
  return withSeparators(n, locale, 0, options.maxDecimals ?? 8);
}

/** A share given in percent: 28.36 → 28,36 %. */
export function percent(
  value: number,
  locale: Locale,
  options: { decimals?: number } = {},
): string {
  const digits = options.decimals ?? 2;
  return `${withSeparators(value, locale, digits, digits)}${SEPARATORS[locale].beforePercent}%`;
}

/** A share given in basis points, as the book keeps them: 2836 → 28,36 %. */
export function bps(
  value: number,
  locale: Locale,
  options: { decimals?: number } = {},
): string {
  return percent(value / 100, locale, options);
}

function toDate(value: Moment): Date | null {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** A day in the viewer's own time: 15. dec. 2026. Unknown → "—". */
export function date(value: Moment, locale: Locale): string {
  const d = toDate(value);
  if (!d) return "—";
  const month = MONTHS[locale][d.getMonth()];
  return locale === "da"
    ? `${d.getDate()}. ${month} ${d.getFullYear()}`
    : `${d.getDate()} ${month} ${d.getFullYear()}`;
}

/** A day with its time: 15. dec. 2026 14:30. */
export function dateTime(value: Moment, locale: Locale): string {
  const d = toDate(value);
  if (!d) return "—";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${date(d, locale)} ${hh}:${mm}`;
}

/** A day without its year, for an axis: 15. dec. / Dec 15. */
export function monthDay(value: Moment, locale: Locale): string {
  const d = toDate(value);
  if (!d) return "—";
  const month = MONTHS[locale][d.getMonth()];
  return locale === "da" ? `${d.getDate()}. ${month}` : `${month} ${d.getDate()}`;
}

/**
 * A moment in UTC, the way the book keeps its times: 2026-12-15 14:30 UTC.
 * The same for everyone, in both languages, so two people reading a
 * stamp compare the same moment. Not a number to parse: unknown → "—".
 */
export function utcStamp(value: Moment): string {
  const d = toDate(value);
  if (!d) return "—";
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ` +
    `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/**
 * How long ago a moment was, shortly: 2 d / 2d. Under a minute — or in
 * the future — it is "nu" / "now"; from a month back it is the day
 * itself. `now` is a parameter so a test can ask about a fixed moment.
 */
export function relativeTime(value: Moment, locale: Locale, now: number = Date.now()): string {
  const d = toDate(value);
  if (!d) return "—";
  const diff = now - d.getTime();
  const units = UNITS[locale];
  const gap = SEPARATORS[locale].beforeUnit;
  if (diff < 60_000) return units.now;
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `${minutes}${gap}${units.minutes}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}${gap}${units.hours}`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}${gap}${units.days}`;
  return date(d, locale);
}

/** The functions above, bound to one language — what a component uses. */
export interface Format {
  /** An amount with cents; `{ cents: false }` rounds it. */
  money(value: Amount, options?: { cents?: boolean }): string;
  /** How much of an asset. */
  quantity(value: Amount, options?: { maxDecimals?: number }): string;
  /** A share in percent. */
  percent(value: number, options?: { decimals?: number }): string;
  /** A share in basis points, as the book keeps them. */
  bps(value: number, options?: { decimals?: number }): string;
  /** A bare number. */
  decimal(value: number, options?: { minDecimals?: number; maxDecimals?: number }): string;
  /** A day: 15. dec. 2026. */
  date(value: Moment): string;
  /** A day with its time. */
  dateTime(value: Moment): string;
  /** A day without its year: 15. dec. */
  monthDay(value: Moment): string;
  /** A moment in UTC: 2026-12-15 14:30 UTC. */
  utcStamp(value: Moment): string;
  /** How long ago. */
  relativeTime(value: Moment, now?: number): string;
}

export function createFormat(locale: Locale): Format {
  return {
    money: (value, options) => money(value, locale, options),
    quantity: (value, options) => quantity(value, locale, options),
    percent: (value, options) => percent(value, locale, options),
    bps: (value, options) => bps(value, locale, options),
    decimal: (value, options) => decimal(value, locale, options),
    date: (value) => date(value, locale),
    dateTime: (value) => dateTime(value, locale),
    monthDay: (value) => monthDay(value, locale),
    utcStamp,
    relativeTime: (value, now) => relativeTime(value, locale, now),
  };
}
