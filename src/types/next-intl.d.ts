import type da from "../../messages/da.json";

/**
 * The texts are checked by the compiler: a `t("…")` key that is not in
 * messages/da.json is a type error, in every language, and `useLocale()`
 * only ever returns a language from `locales` in src/i18n/config.ts.
 * (The test in tests/i18n.test.ts checks the other way round: that the
 * English file has exactly the Danish keys.)
 *
 * `AppConfig` is `next-intl`'s hook for this; it lives in `use-intl/core`,
 * which `next-intl` is built on.
 */
declare module "use-intl/core" {
  interface AppConfig {
    Locale: import("@/i18n/config").Locale;
    Messages: typeof da;
  }
}
