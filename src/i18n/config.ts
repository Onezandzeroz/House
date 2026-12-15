/**
 * The languages House speaks, and which one it starts in.
 *
 * There is no automatic language detection on purpose. House starts in
 * Danish and keeps the chosen language — also on a computer that is set
 * to English. The choice travels in a cookie, so the server knows the
 * language before the first paint (the texts and `<html lang>` are right
 * from the start) and it is the same next time.
 *
 * This file is used from the server (the root layout) and from the
 * browser (the language switch), so it imports nothing from Next.
 */

export const locales = ["da", "en"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "da";

/** The cookie that remembers the chosen language. */
export const LOCALE_COOKIE = "NEXT_LOCALE";

/** One year, like the theme choice; the language is not a session thing. */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isLocale(value: unknown): value is Locale {
  return locales.some((locale) => locale === value);
}

/** The language in a cookie's value, or the default when it is unset or
 * not one of ours. */
export function localeFromCookie(value: string | undefined): Locale {
  return isLocale(value) ? value : defaultLocale;
}

/** What the language switch writes to `document.cookie`. */
export function localeCookie(locale: Locale): string {
  return `${LOCALE_COOKIE}=${encodeURIComponent(locale)}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
}
