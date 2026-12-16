import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import type { Messages } from "next-intl";
import { createTranslator } from "use-intl";

import {
  LOCALE_COOKIE,
  defaultLocale,
  isLocale,
  localeCookie,
  localeFromCookie,
  locales,
} from "@/i18n/config";

/**
 * House in two languages, from two files: messages/da.json and
 * messages/en.json.
 *
 * The Danish file is the pattern the types are checked against (see
 * src/i18n/messages.d.ts), so a text that is missing in Danish is a type
 * error. These tests look the other way: nothing may be missing in
 * English, a text may not be empty, a text with a placeholder in one
 * language has it in the other too, and every text a component asks for
 * exists.
 */

// A key that is not in messages/da.json does not type-check, so the
// error is expected here. (If it stopped being an error, the directive
// itself would be reported and the typecheck would fail.)
// @ts-expect-error
type Missing = Messages["theme"]["nope"];

const ROOT = join(import.meta.dir, "..");
const SRC = join(ROOT, "src");

type Tree = { [key: string]: string | Tree };

const FILES = Object.fromEntries(
  locales.map((locale) => [locale, load(locale)]),
) as Record<(typeof locales)[number], Tree>;

function load(locale: string): Tree {
  return JSON.parse(
    readFileSync(join(ROOT, "messages", `${locale}.json`), "utf8"),
  );
}

/** Every text as its path: "theme.light". */
function texts(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else for (const [nested, text] of texts(value, path)) out.set(nested, text);
  }
  return out;
}

/** The names a text leaves open for a value: {page}, {count, plural, …}. */
function placeholders(text: string): string[] {
  // A plural's branches hold words, not values: "{count, plural, one
  // {asset} other {assets}}" leaves room for "count" alone.
  const plural = /\{\s*(\w+)\s*,\s*plural\s*(?:,[^{}]*)?(?:\{[^{}]*\}[^{}]*)*\}/g;
  const plain = text.replace(plural, "{$1}");
  return [...new Set([...plain.matchAll(/\{\s*([\w]+)/g)].map((m) => m[1]!))].sort();
}

/** Whether every brace in a text opens a value and closes it again. */
function bracesWellFormed(text: string): boolean {
  let open = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") {
      // A brace opens a value or a branch only when a name, "=0" or "#"
      // follows it at once.
      if (!/[\w=#]/.test(text[i + 1] ?? "")) return false;
      open += 1;
    } else if (ch === "}") {
      open -= 1;
      if (open < 0) return false;
    }
  }
  return open === 0;
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

describe("the languages", () => {
  test("Danish is the default, English can be chosen", () => {
    expect(defaultLocale).toBe("da");
    expect(locales).toEqual(["da", "en"]);
    expect(isLocale("da")).toBe(true);
    expect(isLocale("no")).toBe(false);
  });

  test("an unknown or missing cookie falls back to Danish", () => {
    expect(localeFromCookie(undefined)).toBe("da");
    expect(localeFromCookie("")).toBe("da");
    expect(localeFromCookie("xx")).toBe("da");
    expect(localeFromCookie("en")).toBe("en");
  });

  test("the cookie is written for the whole site and lasts a year", () => {
    const cookie = localeCookie("en");
    expect(cookie.startsWith(`${LOCALE_COOKIE}=en; path=/;`)).toBe(true);
    expect(cookie).toContain(`max-age=${60 * 60 * 24 * 365}`);
  });
});

describe("the message files", () => {
  const da = texts(FILES.da);
  const en = texts(FILES.en);

  test("English has exactly the Danish texts, and the other way round", () => {
    const missingInEnglish = [...da.keys()].filter((path) => !en.has(path));
    const onlyInEnglish = [...en.keys()].filter((path) => !da.has(path));
    expect({ missingInEnglish, onlyInEnglish }).toEqual({
      missingInEnglish: [],
      onlyInEnglish: [],
    });
  });

  test("no text is empty or only spaces", () => {
    for (const [name, map] of [["da", da], ["en", en]] as const) {
      const empty = [...map].filter(([, text]) => text.trim() === "").map(([path]) => path);
      expect(empty, name).toEqual([]);
    }
  });

  test("a text that leaves room for a value does so in both languages", () => {
    const differs = [...da.keys()].filter(
      (path) =>
        en.has(path) &&
        placeholders(da.get(path)!).join(",") !== placeholders(en.get(path)!).join(","),
    );
    expect(differs).toEqual([]);
  });

  test("every text can be said, with a value in every place it leaves open", () => {
    // A brace in the wrong place, a tag with no name, a value asked for
    // and not given: each shows on a screen as the text's name instead of
    // its words. Here every text is said once, and anything the library
    // complains about is listed.
    const complaints: string[] = [];
    for (const locale of locales) {
      const onError = (error: { code?: string; originalMessage?: string }) => {
        complaints.push(`${locale}: ${error.code} in ${error.originalMessage}`);
      };
      const say = createTranslator({ locale, messages: FILES[locale], onError });
      const t = say as unknown as (key: string, values?: Record<string, unknown>) => string;
      const rich = (say as unknown as {
        rich: (key: string, values?: Record<string, unknown>) => unknown;
      }).rich;
      for (const [path, text] of texts(FILES[locale])) {
        if (!bracesWellFormed(text)) complaints.push(`${locale}: a brace in "${path}" is not closed or opens nothing`);
        const values: Record<string, unknown> = {};
        for (const name of placeholders(text)) values[name] = name === "count" ? 2 : "X";
        // A text with a tag in it is said with a handler for that tag.
        for (const [, tag] of text.matchAll(/<(\w+)/g)) {
          (values as Record<string, unknown>)[tag!] = (chunks: unknown) => chunks;
        }
        try {
          const said = text.includes("<") ? rich(path, values) : t(path, values);
          if (typeof said === "string" && (said === "" || said === path || said.includes(path))) {
            complaints.push(`${locale}: "${path}" came back as "${said}"`);
          }
        } catch (error) {
          complaints.push(`${locale}: "${path}" could not be said: ${String(error)}`);
        }
      }
    }
    expect(complaints).toEqual([]);
  });
});

describe("what the components ask for", () => {
  const uses: Array<{ file: string; namespaces: string[]; keys: string[] }> = [];
  for (const file of sourceFiles(SRC)) {
    const source = readFileSync(file, "utf8");
    const namespaces = [...source.matchAll(/useTranslations\(\s*["']([\w.-]+)["']\s*\)/g)].map(
      (m) => m[1]!,
    );
    // `t("key")`, `tTab("key")`, `t.rich("key", …)` — a key written out.
    const keys = [...source.matchAll(/\bt(?:\.[a-z]+)?\(\s*["']([\w.-]+)["']/g)].map(
      (m) => m[1]!,
    );
    if (namespaces.length > 0 || keys.length > 0) {
      uses.push({ file: relative(SRC, file).replace(/\\/g, "/"), namespaces, keys });
    }
  }

  /** Whether `path` ("" for the group itself) leads to a text below
   * `namespace` in a file. Either may itself be a path, "auth.title". */
  function has(locale: (typeof locales)[number], namespace: string, path: string): boolean {
    let node: string | Tree = FILES[locale];
    for (const part of [namespace, path].filter(Boolean).join(".").split(".")) {
      if (typeof node !== "object" || !(part in node)) return false;
      node = node[part]!;
    }
    return path === "" ? typeof node === "object" : typeof node === "string";
  }

  test("every group a component asks for exists", () => {
    expect(uses.length).toBeGreaterThan(0);
    const missing: string[] = [];
    for (const { file, namespaces } of uses) {
      for (const namespace of namespaces) {
        for (const locale of locales) {
          if (!has(locale, namespace, "")) missing.push(`${locale} ${file}: ${namespace}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  test("every text a component asks for by name exists", () => {
    const missing: string[] = [];
    for (const { file, namespaces, keys } of uses) {
      // A module that is handed its translator (the wallet forms' words)
      // names no group of its own: its keys are looked for in every group.
      const scopes = namespaces.length > 0 ? namespaces : Object.keys(FILES.da);
      for (const key of keys) {
        for (const locale of locales) {
          if (!scopes.some((namespace) => has(locale, namespace, key))) {
            missing.push(`${locale} ${file}: ${key}`);
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
