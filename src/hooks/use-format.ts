"use client";

import * as React from "react";
import { useLocale } from "next-intl";

import { createFormat, type Format } from "@/lib/format";

// Components that take the formatter as a parameter name this type.
export type { Format };

/**
 * The app's way of writing amounts, shares and dates, bound to the
 * language in use: `const fmt = useFormat()`, then `fmt.money(nav)`.
 *
 * The object only changes when the language does, so it can go in
 * dependency lists like any other stable value. The functions
 * themselves live in src/lib/format.ts, without React.
 */
export function useFormat(): Format {
  const locale = useLocale();
  return React.useMemo(() => createFormat(locale), [locale]);
}
