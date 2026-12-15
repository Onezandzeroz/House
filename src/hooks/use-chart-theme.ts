"use client";

import { useTheme } from "next-themes";

import type { ChartTheme } from "@/components/portfolio/types";

/**
 * The theme charts draw with.
 *
 * next-themes resolves the theme after mount, so this is `undefined` on
 * the first render. Charts only draw once their data has arrived, which
 * is later; until then they get the palette House shipped with.
 */
export function useChartTheme(): ChartTheme {
  const { resolvedTheme } = useTheme();
  return resolvedTheme === "light" ? "light" : "dark";
}
