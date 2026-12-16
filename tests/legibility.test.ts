import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Nothing in House is set smaller than 12 px, and text sizes come from
 * the type scale (Tailwind's sizes plus `text-page-title` and
 * `text-hero` in globals.css), not from a number typed into a class.
 */

const SRC = join(import.meta.dir, "..", "src");

/**
 * Screens still waiting for their sizes, if one ever needs to wait again.
 * Empty since phase 0c: the owner's own file with the real-time price
 * work (positions-card-view.tsx) had one line at 11 px, now 12 px.
 */
const NOT_YET = new Set<string>();

/** Root font size: `text-[0.8rem]` is read against it. */
const ROOT_PX = 16;

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.(tsx|ts)$/.test(name) && !name.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

/** `text-[10px]`, `text-[0.8rem]`, `text-[13PX]` … */
const ARBITRARY_TEXT = /\btext-\[([0-9]*\.?[0-9]+)(px|rem)\]/gi;
/** A font size set in code: a chart tick, an SVG label. */
const CODE_FONT_SIZE = /\bfontSize\s*[:=]\s*\{?\s*([0-9]*\.?[0-9]+)\b/g;

function px(value: string, unit: string): number {
  const n = Number(value);
  return unit === "rem" ? n * ROOT_PX : n;
}

describe("no text under 12 px", () => {
  const files = sourceFiles(SRC).filter(
    (path) => !NOT_YET.has(relative(SRC, path).replace(/\\/g, "/")),
  );

  test("in class names", () => {
    const tooSmall: string[] = [];
    for (const file of files) {
      if (!file.endsWith(".tsx")) continue;
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => {
        for (const match of line.matchAll(ARBITRARY_TEXT)) {
          tooSmall.push(
            `${relative(SRC, file)}:${i + 1} ${match[0]}`,
          );
        }
      });
    }
    // Any typed-in size is a size off the scale; the scale starts at 12.
    expect(tooSmall).toEqual([]);
  });

  test("set in code (chart ticks and labels)", () => {
    const tooSmall: string[] = [];
    for (const file of files) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, i) => {
        for (const match of line.matchAll(CODE_FONT_SIZE)) {
          if (px(match[1]!, "px") < 12) {
            tooSmall.push(`${relative(SRC, file)}:${i + 1} ${match[0]}`);
          }
        }
      });
    }
    expect(tooSmall).toEqual([]);
  });

  test("in the stylesheet", () => {
    const css = readFileSync(join(SRC, "app", "globals.css"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    const sizes = [...css.matchAll(/font-size:\s*([0-9.]+)(px|rem)/g)].map(
      (m) => `${m[0]} (${px(m[1]!, m[2]!)}px)`,
    );
    for (const size of sizes) expect(px(size.match(/([\d.]+)px\)$/)![1]!, "px")).toBeGreaterThanOrEqual(12);
  });
});

describe("the type scale", () => {
  test("has the two named roles the plan asks for", () => {
    const css = readFileSync(join(SRC, "app", "globals.css"), "utf8");
    expect(css).toMatch(/--text-page-title:\s*2rem;/);
    expect(css).toMatch(/--text-hero:\s*3rem;/);
  });

  test("the smallest Tailwind size is still 12 px", () => {
    // Tailwind's default. If someone lowers it, every `text-xs` in the
    // app follows — so it is pinned here.
    const defaults = readFileSync(
      join(import.meta.dir, "..", "node_modules", "tailwindcss", "theme.css"),
      "utf8",
    );
    expect(defaults).toMatch(/--text-xs:\s*0\.75rem;/);
  });
});
