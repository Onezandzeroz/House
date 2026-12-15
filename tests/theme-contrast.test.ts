import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  composite,
  contrastRatio,
  parseColor,
  relativeLuminance,
} from "@/lib/color-contrast";
import {
  ASSET_COLORS,
  ASSET_COLORS_LIGHT,
  CONTRAST_GRAPHIC,
  CONTRAST_TEXT,
  DEFAULT_ASSET_COLOR,
  DEFAULT_ASSET_COLOR_LIGHT,
  PIE_STYLE,
  SLEEVE_COLORS,
  SLEEVE_COLORS_LIGHT,
  SLEEVE_GRADIENTS,
  SLEEVE_GRADIENTS_LIGHT,
  SLEEVE_ORDER,
  SLICE_INK,
  assetColor,
  assetGradientTo,
  sliceLabelInk,
  sleeveColors,
  sleeveGradients,
  toPieData,
  type ChartTheme,
  type PortfolioSnapshot,
} from "@/components/portfolio/types";

/**
 * House in light and dark mode, measured instead of eyeballed.
 *
 * The chart palette is built so that every label reaches WCAG's 4.5:1 for
 * text and every light slice 3:1 against the page. The theme tokens in
 * globals.css are checked against the same limits, with the colours
 * composited the way the browser draws them (a translucent card over the
 * page, a focus ring at half alpha).
 */

const ROOT = join(import.meta.dir, "..");
const THEMES: ChartTheme[] = ["light", "dark"];

// ---------------------------------------------------------------------------
// The colour maths itself, against published values
// ---------------------------------------------------------------------------

describe("colour maths", () => {
  test("relative luminance of the corners", () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 10);
    // WCAG 2.x definition of relative luminance, worked example.
    expect(relativeLuminance([128, 128, 128])).toBeCloseTo(0.2158, 3);
  });

  test("contrast ratio of the corners and the 4.5:1 grey", () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 10);
    // #767676 on white is the usual "just above 4.5:1" reference.
    expect(contrastRatio(parseColor("#767676")!.rgb, [255, 255, 255])).toBeGreaterThan(4.5);
    expect(contrastRatio(parseColor("#777777")!.rgb, [255, 255, 255])).toBeLessThan(4.5);
  });

  test("parse and composite", () => {
    expect(parseColor("#0b0d10")?.rgb).toEqual([11, 13, 16]);
    expect(parseColor("rgba(255, 255, 255, 0.12)")).toEqual({
      rgb: [255, 255, 255],
      alpha: 0.12,
    });
    expect(parseColor("var(--x)")).toBeNull();
    expect(composite([255, 255, 255], 0.5, [0, 0, 0])).toEqual([127.5, 127.5, 127.5]);
  });
});

// ---------------------------------------------------------------------------
// Chart palette
// ---------------------------------------------------------------------------

function rgb(hex: string) {
  return parseColor(hex)!.rgb;
}

/** Every colour a ring is drawn with in a theme: the gradient stops of
 * each slice and the fill opacities they get. */
function ringFills(theme: ChartTheme, ring: "inner" | "middle" | "outer") {
  const style = PIE_STYLE[theme];
  const sleeves = SLEEVE_ORDER.map((c) => {
    const g = sleeveGradients(theme)[c]!;
    return [g.from, g.to] as const;
  });
  const assets = Object.keys(ASSET_COLORS).map((id) => {
    const color = assetColor(id, theme);
    return [color, assetGradientTo(color, theme)] as const;
  });
  const defaults = (() => {
    const color = theme === "light" ? DEFAULT_ASSET_COLOR_LIGHT : DEFAULT_ASSET_COLOR;
    return [[color, assetGradientTo(color, theme)] as const];
  })();
  const stops =
    ring === "inner"
      ? sleeves
      : // The outer ring is a flat fill of the asset colour; the gradient
        // stops only exist on the middle ring.
        ring === "outer"
        ? [...assets, ...defaults].map(([color]) => [color, color] as const)
        : [...assets, ...defaults];
  const { ringOpacity, outerOpacity } = style;
  const opacities =
    ring === "inner"
      ? [ringOpacity.inner]
      : ring === "middle"
        ? [ringOpacity.middle]
        : [outerOpacity.normal, outerOpacity.focused];
  return { stops, opacities, inkOpacity: style.labelOpacity[ring] };
}

/** Weakest contrast of `ink` (at `inkOpacity`) over any stop at any of
 * the ring's fill opacities, on the theme's card. */
function weakestOnRing(
  ink: string,
  inkOpacity: number,
  stops: readonly (readonly [string, string])[],
  opacities: readonly number[],
  theme: ChartTheme,
) {
  const backdrop = rgb(PIE_STYLE[theme].backdrop);
  let weakest = Infinity;
  for (const pair of stops) {
    for (const fill of pair) {
      for (const opacity of opacities) {
        const slice = composite(rgb(fill), opacity, backdrop);
        const label = composite(rgb(ink), inkOpacity, slice);
        weakest = Math.min(weakest, contrastRatio(label, slice));
      }
    }
  }
  return weakest;
}

/** The weakest contrast of a slice against the card it is drawn on. */
function weakestSliceVsPage(
  stops: readonly (readonly [string, string])[],
  opacities: readonly number[],
  theme: ChartTheme,
) {
  const backdrop = rgb(PIE_STYLE[theme].backdrop);
  let weakest = Infinity;
  for (const pair of stops) {
    for (const fill of pair) {
      for (const opacity of opacities) {
        weakest = Math.min(
          weakest,
          contrastRatio(composite(rgb(fill), opacity, backdrop), backdrop),
        );
      }
    }
  }
  return weakest;
}

describe("chart palette", () => {
  test("the light palette covers exactly the dark one", () => {
    expect(Object.keys(ASSET_COLORS_LIGHT).sort()).toEqual(
      Object.keys(ASSET_COLORS).sort(),
    );
    expect(Object.keys(SLEEVE_COLORS_LIGHT).sort()).toEqual(
      Object.keys(SLEEVE_COLORS).sort(),
    );
    expect(Object.keys(SLEEVE_GRADIENTS_LIGHT)).toEqual(
      Object.keys(SLEEVE_GRADIENTS),
    );
  });

  test("a light colour is its dark colour darkened — the hue is kept", () => {
    // Each channel is scaled by one factor, so the channel ratios are. A
    // channel that is zero stays zero; it carries no factor.
    const sameHue = (dark: string, light: string) => {
      const d = rgb(dark);
      const l = rgb(light);
      const factors: Array<{ factor: number; slack: number }> = [];
      for (let i = 0; i < 3; i++) {
        // A channel that is next to zero carries no factor; it may only
        // stay where it is or shrink.
        if (d[i]! <= 8) {
          if (l[i]! > d[i]!) return false;
          continue;
        }
        // Rounding to a whole channel allows a little slack.
        factors.push({ factor: l[i]! / d[i]!, slack: 1.5 / d[i]! + 0.02 });
      }
      const mid = factors.reduce((sum, f) => sum + f.factor, 0) / factors.length;
      return factors.every((f) => Math.abs(f.factor - mid) <= f.slack);
    };
    for (const [id, dark] of Object.entries(ASSET_COLORS)) {
      expect(sameHue(dark, ASSET_COLORS_LIGHT[id]!), id).toBe(true);
      expect(sameHue(assetColor(id, "dark"), assetColor(id, "light")), id).toBe(true);
      expect(sameHue(assetColor(id.toLowerCase(), "light"), ASSET_COLORS_LIGHT[id]!), id).toBe(true);
    }
    for (const category of SLEEVE_ORDER) {
      expect(sameHue(SLEEVE_COLORS[category], SLEEVE_COLORS_LIGHT[category]), category).toBe(true);
      expect(
        sameHue(SLEEVE_GRADIENTS[category].to, SLEEVE_GRADIENTS_LIGHT[category].to),
        `${category} to`,
      ).toBe(true);
    }
  });

  test("the sleeve gradient starts at the sleeve colour", () => {
    for (const theme of THEMES) {
      for (const category of SLEEVE_ORDER) {
        expect(sleeveGradients(theme)[category].from).toBe(
          sleeveColors(theme)[category],
        );
      }
    }
  });

  test("toPieData draws with the theme's colours", () => {
    const snapshot: PortfolioSnapshot = {
      trustId: "t",
      trustName: "Test Reserve",
      mode: "observe",
      aiRole: "advisor",
      killSwitchActive: false,
      nav: "100000.00",
      bookCurrency: "USDC",
      dryPowderBps: 6310,
      dryPowderStatus: "above-target",
      positionsCount: 2,
      asOf: "2026-12-15T00:00:00.000Z",
      sleeves: [
        {
          category: "stable",
          currentWeightBps: 6310,
          navContribution: "63100.00",
          assets: [
            {
              assetId: "usdc",
              quantity: "63100",
              price: "1.00",
              value: "63100.00",
              weightBps: 6310,
              venues: [
                {
                  venue: "cold storage",
                  venueKind: "self-custody",
                  quantity: "63100",
                  value: "63100.00",
                  weightBps: 6310,
                  shareOfAssetBps: 10000,
                },
              ],
            },
          ],
        },
        {
          category: "conservative",
          currentWeightBps: 3690,
          navContribution: "36900.00",
          assets: [
            {
              assetId: "pepe",
              quantity: "1",
              price: "36900.00",
              value: "36900.00",
              weightBps: 3690,
              venues: [],
            },
          ],
        },
      ],
    };
    const light = toPieData({ snapshot }, "light");
    const dark = toPieData({ snapshot }, "dark");
    expect(light.assetData[0]).toMatchObject({ color: ASSET_COLORS_LIGHT.USDC });
    expect(dark.assetData[0]).toMatchObject({ color: ASSET_COLORS.USDC });
    // An asset without a brand colour gets the theme's neutral.
    expect(light.assetData[1]!.color).toBe(DEFAULT_ASSET_COLOR_LIGHT);
    expect(dark.assetData[1]!.color).toBe(DEFAULT_ASSET_COLOR);
    expect(light.venueData[0]!.parentColor).toBe(ASSET_COLORS_LIGHT.USDC);
    expect(light.pieData[0]).toMatchObject({
      color: SLEEVE_COLORS_LIGHT.stable,
      gradientId: SLEEVE_GRADIENTS_LIGHT.stable.id,
    });
    expect(dark.pieData[0]).toMatchObject({
      color: SLEEVE_COLORS.stable,
      gradientId: SLEEVE_GRADIENTS.stable.id,
    });
    // Default is the palette House shipped with.
    expect(toPieData({ snapshot })).toEqual(dark);
  });

  test("in light, every slice stands at least 3:1 against the white card", () => {
    for (const ring of ["inner", "middle", "outer"] as const) {
      const { stops, opacities } = ringFills("light", ring);
      const weakest = weakestSliceVsPage(stops, opacities, "light");
      console.log(`light ${ring} ring, slice vs card: ${weakest.toFixed(2)}:1`);
      expect(weakest).toBeGreaterThanOrEqual(CONTRAST_GRAPHIC);
    }
  });

  test("in dark, the fade is the owner's — recorded so it cannot drift", () => {
    // The outer ring fades to 50 % in dark, which takes its faintest
    // slices below 3:1 against the card. That is the look the owner
    // chose; changing it is their call.
    const floors = { inner: 5, middle: 2.7, outer: 1.8 };
    for (const ring of ["inner", "middle", "outer"] as const) {
      const { stops, opacities } = ringFills("dark", ring);
      const weakest = weakestSliceVsPage(stops, opacities, "dark");
      console.log(`dark ${ring} ring, slice vs card: ${weakest.toFixed(2)}:1`);
      expect(weakest).toBeGreaterThanOrEqual(floors[ring]);
    }
  });

  test("every label keeps 4.5:1 wherever an ink can", () => {
    for (const theme of THEMES) {
      const style = PIE_STYLE[theme];
      for (const ring of ["inner", "middle", "outer"] as const) {
        const { stops, opacities, inkOpacity } = ringFills(theme, ring);
        for (const pair of stops) {
          for (const fill of pair) {
            const ink = sliceLabelInk([fill], opacities, inkOpacity, theme);
            const chosen = weakestOnRing(
              ink,
              ink === SLICE_INK[theme] ? inkOpacity : 1,
              [[fill, fill]],
              opacities,
              theme,
            );
            const own = weakestOnRing(
              SLICE_INK[theme],
              inkOpacity,
              [[fill, fill]],
              opacities,
              theme,
            );
            const other = weakestOnRing(
              SLICE_INK[theme === "light" ? "dark" : "light"],
              1,
              [[fill, fill]],
              opacities,
              theme,
            );
            const best = Math.max(own, other);
            const where = `${theme} ${ring} ${fill}`;
            // The theme's own ink when it is good enough, otherwise the
            // better of the two.
            expect(ink, where).toBe(own >= CONTRAST_TEXT ? SLICE_INK[theme] : other > own ? SLICE_INK[theme === "light" ? "dark" : "light"] : SLICE_INK[theme]);
            expect(chosen, where).toBeCloseTo(best, 10);
            if (best >= CONTRAST_TEXT) {
              expect(chosen, where).toBeGreaterThanOrEqual(CONTRAST_TEXT);
            }
          }
        }
      }
    }
  });

  test("in light every label takes the dark ink (no half-white ring)", () => {
    // The light palette is built for dark ink. If a colour slips into
    // the band where dark ink is below 4.5:1, its label flips to white
    // while its neighbours stay dark.
    for (const ring of ["inner", "middle", "outer"] as const) {
      const { stops, opacities, inkOpacity } = ringFills("light", ring);
      for (const pair of stops) {
        for (const fill of pair) {
          expect(sliceLabelInk([fill], opacities, inkOpacity, "light"), `${ring} ${fill}`).toBe(
            SLICE_INK.light,
          );
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Theme tokens in globals.css
// ---------------------------------------------------------------------------

interface TokenMaps {
  light: Map<string, string>;
  dark: Map<string, string>;
  /** Names declared in the light semantic block and in `.dark`. */
  semantic: { light: Set<string>; dark: Set<string> };
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Declarations of the first `:root` / `.dark` block that starts after
 * `from`. Values keep their parentheses; a `;` inside them is not a
 * separator. */
function declarations(block: string): Map<string, string> {
  const open = block.indexOf("{");
  const close = block.lastIndexOf("}");
  const out = new Map<string, string>();
  let depth = 0;
  let start = 0;
  const body = block.slice(open + 1, close);
  for (let i = 0; i <= body.length; i++) {
    const ch = body[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if ((ch === ";" || i === body.length) && depth === 0) {
      const decl = body.slice(start, i).trim();
      start = i + 1;
      const colon = decl.indexOf(":");
      if (colon > 0 && decl.startsWith("--")) {
        out.set(decl.slice(0, colon).trim(), decl.slice(colon + 1).trim());
      }
    }
  }
  return out;
}

function readTokens(): TokenMaps {
  const css = stripComments(
    readFileSync(join(ROOT, "src/app/globals.css"), "utf8"),
  );
  // A block starts at a selector that opens a line. (`.dark` also appears
  // inside the custom-variant definition at the top of the file.)
  const blockAfter = (selector: string, from: number) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp(`^${escaped}\\s*\\{`, "m").exec(css.slice(from));
    if (!match) throw new Error(`No ${selector} block in globals.css`);
    const at = from + match.index;
    return { block: css.slice(at, css.indexOf("}", at) + 1), end: at };
  };
  const first = blockAfter(":root", 0);
  const second = blockAfter(":root", first.end + 1);
  const dark = blockAfter(".dark", 0);
  const light = new Map([...declarations(first.block), ...declarations(second.block)]);
  const darkMap = declarations(dark.block);
  // `.dark` overrides; everything else comes from `:root`.
  for (const [name, value] of light) if (!darkMap.has(name)) darkMap.set(name, value);
  return {
    light,
    dark: darkMap,
    semantic: {
      light: new Set(declarations(second.block).keys()),
      dark: new Set(
        [...declarations(dark.block).keys()].filter((name) => light.has(name)),
      ),
    },
  };
}

const TOKENS = readTokens();

/** `var(--x)` references resolved inside a theme, or null when the value
 * is not a plain colour. */
function tokenColor(theme: ChartTheme, name: string) {
  const map = TOKENS[theme];
  let value = map.get(name);
  if (value === undefined) throw new Error(`No token ${name} for ${theme}`);
  for (let i = 0; i < 10 && value.includes("var("); i++) {
    value = value.replace(/var\((--[a-z0-9-]+)\)/g, (m, ref: string) => {
      const next = map.get(ref);
      if (next === undefined) throw new Error(`${name} refers to missing ${ref}`);
      return next;
    });
  }
  return parseColor(value);
}

function contrast(
  theme: ChartTheme,
  fg: string,
  bg: string,
  options: { fgAlpha?: number; over?: string } = {},
) {
  const base = tokenColor(theme, options.over ?? "--background")!.rgb;
  const backdrop = composite(tokenColor(theme, bg)!.rgb, tokenColor(theme, bg)!.alpha, base);
  const front = tokenColor(theme, fg)!;
  const ink = composite(front.rgb, front.alpha * (options.fgAlpha ?? 1), backdrop);
  return contrastRatio(ink, backdrop);
}

describe("theme tokens (globals.css)", () => {
  test("light and dark declare the same semantic colours", () => {
    const missingInDark = [...TOKENS.semantic.light].filter(
      (name) => !TOKENS.semantic.dark.has(name) && !name.startsWith("--glow") && name !== "--focus-outline",
    );
    const missingInLight = [...TOKENS.semantic.dark].filter(
      (name) => !TOKENS.semantic.light.has(name),
    );
    expect(missingInDark).toEqual([]);
    expect(missingInLight).toEqual([]);
  });

  test("text on its surface reaches 4.5:1 in both themes", () => {
    const pairs: Array<[string, string]> = [
      ["--foreground", "--background"],
      ["--muted-foreground", "--background"],
      ["--muted-foreground", "--card"],
      ["--card-foreground", "--card"],
      ["--popover-foreground", "--popover"],
      ["--primary-foreground", "--primary"],
      ["--secondary-foreground", "--secondary"],
      ["--accent-foreground", "--accent"],
      ["--success-foreground", "--success"],
      ["--allow-foreground", "--allow"],
      ["--warn-foreground", "--warn"],
      ["--reject-foreground", "--reject"],
      // Coloured text is only used where it holds on the page itself.
      ["--primary", "--background"],
      ["--primary", "--card"],
      ["--success", "--background"],
      ["--destructive", "--background"],
      ["--allow-foreground", "--background"],
      ["--warn-foreground", "--background"],
      ["--reject-foreground", "--background"],
    ];
    for (const theme of THEMES) {
      for (const [fg, bg] of pairs) {
        const ratio = contrast(theme, fg, bg);
        console.log(`${theme} ${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
        expect(ratio, `${theme}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(CONTRAST_TEXT);
      }
    }
  });

  test("the edge of an input and the focus ring reach 3:1 in both themes", () => {
    // A field's edge is how you find the field. Dark's used to be 12 %
    // white (1.4:1), which left fields without a visible edge.
    for (const theme of THEMES) {
      for (const surface of ["--card", "--background"]) {
        const edge = contrast(theme, "--input", surface);
        const ring = contrast(theme, "--ring", surface, { fgAlpha: 0.5 });
        console.log(`${theme} on ${surface}: input edge ${edge.toFixed(2)}:1, focus ring at 50 % ${ring.toFixed(2)}:1`);
        expect(edge, `${theme} input edge on ${surface}`).toBeGreaterThanOrEqual(CONTRAST_GRAPHIC);
        expect(ring, `${theme} focus ring on ${surface}`).toBeGreaterThanOrEqual(CONTRAST_GRAPHIC);
      }
    }
  });

  test("chart token colours reach 3:1 against the page in both themes", () => {
    for (const theme of THEMES) {
      for (const name of ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"]) {
        const ratio = contrast(theme, name, "--background");
        console.log(`${theme} ${name}: ${ratio.toFixed(2)}:1`);
        expect(ratio, `${theme} ${name}`).toBeGreaterThanOrEqual(CONTRAST_GRAPHIC);
      }
    }
  });

  test("secondary text in a highlighted select option takes the bar's own colour", () => {
    // An option's hint is muted grey. On the accent bar the option gets
    // when it is highlighted that grey is close to invisible (1.4:1 in
    // light), so the stylesheet gives it the bar's own foreground.
    const css = stripComments(
      readFileSync(join(ROOT, "src/app/globals.css"), "utf8"),
    );
    for (const theme of THEMES) {
      const muted = contrast(theme, "--muted-foreground", "--accent");
      const own = contrast(theme, "--accent-foreground", "--accent");
      console.log(`${theme} on a highlighted option: muted ${muted.toFixed(2)}:1, the bar's own foreground ${own.toFixed(2)}:1`);
      expect(own, `${theme} accent-foreground on accent`).toBeGreaterThanOrEqual(CONTRAST_TEXT);
      if (muted >= CONTRAST_TEXT) continue;
      const rule = css.indexOf(
        '[data-slot="select-item"][data-highlighted] .text-muted-foreground',
      );
      expect(rule, `${theme}: the highlighted-option rule`).toBeGreaterThan(-1);
      // Outside the layers, or the text-muted-foreground utility wins.
      expect(css.lastIndexOf("@layer")).toBeLessThan(rule);
    }
  });
});

describe("the theme switch", () => {
  test("the page no longer forces dark mode", () => {
    const layout = readFileSync(join(ROOT, "src/app/layout.tsx"), "utf8");
    expect(layout).not.toMatch(/className="[^"]*\bdark\b/);
    // next-themes sets the class before paint; React must not undo it.
    expect(layout).toMatch(/<html[^>]*suppressHydrationWarning/);
    const providers = readFileSync(join(ROOT, "src/components/providers/providers.tsx"), "utf8");
    expect(providers).toMatch(/<ThemeProvider[\s\S]*attribute="class"/);
    expect(providers).toMatch(/defaultTheme="system"/);
    expect(providers).toMatch(/enableSystem/);
  });
});
