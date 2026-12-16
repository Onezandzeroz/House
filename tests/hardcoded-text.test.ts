import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";

/**
 * No screen has words typed into it. Everything a visitor can read comes
 * from messages/da.json and messages/en.json through useTranslations()
 * (phase 0c of docs/ui-redesign-plan.md).
 *
 * The test reads the code of every component the page can reach and looks
 * for words in the places a visitor sees: between tags, in tooltips,
 * placeholders and names for screen readers, in toast messages, in the
 * label and explanation fields of the option tables, and in words a
 * screen keeps in a variable or gives back from a helper. It does not
 * look at sentences the server sends (the reasons of an advice, the
 * warnings): those are data to the screen, and they wait for the server
 * to describe them instead of wording them.
 *
 * What may stay written in a screen is listed here, so that every
 * exception is a decision that can be seen.
 */

const ROOT = join(import.meta.dir, "..");

/** Components that are never rendered. They are removed in phase 6. */
const DEAD = [
  "components/house/positions-table.tsx",
  "components/advisory/allocation-advice-table.tsx",
  "components/advisory/architecture-overview.tsx",
  "components/architecture/",
];

/**
 * Screens still waiting for their texts. The list gets shorter with every
 * step of phase 0c and is empty when the phase is done.
 */
const NOT_YET = [
  "components/house/",
  "components/portfolio/",
  "components/advisory/",
];

/** The building blocks from the component library (shadcn/ui). */
const LIBRARY = "components/ui/";

/**
 * Words that are the same in every language and say nothing to translate:
 * units, signs, the name of the app.
 */
const SAME_EVERYWHERE = new Set(["bps", "×", "House", "USDC"]);

/** Names and other data that happen to be written in a screen. */
const DATA = new Set([
  // The demo trust's name, used as the example in the name field.
  "Smith Family Reserve",
  "Family Reserve",
  // What the demo data fills in: people, a description, wallet names.
  "Demo Trustee",
  "Eleanor Smith",
  "James Smith",
  "Example — replace",
  "Family reserve — blue-chip BTC + XRPL ecosystem + stablecoin dry powder across Binance, XMagnetic DEX, and cold storage.",
  // The entry price is shown in the book currency, which the first page
  // asks for; this hint still says USDC whatever was chosen.
  "(USDC)",
  // The sign-in card of the demo build shows these. Whether it should is
  // an open question to the owner, not a text to translate.
  "trustee@house.local",
  "house-demo",
]);

// What is looked at.
const TEXT_ATTRS = new Set([
  "title",
  "placeholder",
  "alt",
  "aria-label",
  "aria-description",
  "aria-valuetext",
  "aria-placeholder",
  "aria-roledescription",
]);
/** Fields that hold data a visitor typed or the demo filled in. */
const DATA_KEYS = new Set([
  "name",
  "id",
  "assetId",
  "beneficiaryId",
  "symbol",
  "address",
  "chain",
  "email",
  "role",
  "code",
  "value",
  "key",
  "kind",
]);

const TEXT_KEYS = new Set([
  "label",
  "description",
  "title",
  "heading",
  "hint",
  "tooltip",
  "summary",
  "reason",
  "message",
  "detail",
  "details",
  "note",
  "text",
  "caption",
  "helper",
  "error",
  "action",
  "warning",
  "body",
  "subtitle",
  "legend",
  "explanation",
  "longLabel",
  "shortLabel",
  "uiLabel",
]);

type Finding = { file: string; line: number; kind: string; text: string };

/** "@/x" is relative to the source folder, "./x" to the file. */
function resolveSpec(fromFile: string, spec: string): string | null {
  if (spec.startsWith("@/")) {
    return resolve(ROOT, "src", spec.slice(2));
  }
  return spec.startsWith(".") ? resolve(dirname(fromFile), spec) : null;
}

/** The files a page imports, directly or through others. */
function reachable(): string[] {
  const seen = new Set<string>();
  const queue = ["src/app/page.tsx", "src/app/layout.tsx"]
    .map((f) => join(ROOT, f))
    .filter(existsSync);
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const specs: string[] = [];
    const visit = (node: ts.Node) => {
      const specifier =
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
          ? node.moduleSpecifier.text
          : null;
      if (specifier) specs.push(specifier);
      ts.forEachChild(node, visit);
    };
    visit(source);
    for (const spec of specs) {
      const base = resolveSpec(file, spec);
      // A folder is imported through its index file.
      const names = base && [
        base + ".tsx",
        base + ".ts",
        join(base, "index.tsx"),
        join(base, "index.ts"),
      ];
      for (const name of names ?? []) {
        if (existsSync(name) && statSync(name).isFile() && !seen.has(name)) {
          queue.push(name);
        }
      }
    }
  }
  return [...seen];
}

function isWords(text: string): boolean {
  return /[A-Za-z\u00C0-\u024F]{2}/.test(text);
}

/** A sentence a visitor could read, wherever it is written. */
function isSentence(text: string): boolean {
  return /^[A-Z][a-z]+\s+\S/.test(text) || (/[.!?…]$/.test(text) && isWords(text));
}

/** A name in the message files ("trustName", "sleeve.stable.name"). */
function isMessageKey(text: string): boolean {
  return /^[a-z][\w.-]*$/.test(text);
}

/** Two written words with a space between: "cold storage", not "cex". */
function hasTwoWords(text: string): boolean {
  return /[A-Za-z\u00C0-\u024F]+\s+[A-Za-z\u00C0-\u024F]+/.test(text);
}

/** A list of style classes, as Tailwind writes them. */
function looksLikeClasses(text: string): boolean {
  return /(^|\s)(flex|grid|text|bg|border|rounded|px|py|p|gap|w|h|size|font|items|justify|transition|hover|focus|sm|md|lg|absolute|relative|cursor|list|leading|tracking|uppercase|inline|whitespace)-/.test(text);
}

function mayStay(kind: string, text: string): boolean {
  if (SAME_EVERYWHERE.has(text) || DATA.has(text)) return true;
  // A label or an explanation in an option table holds the name of a text.
  return kind === "table" && isMessageKey(text);
}

/** A call that asks for a text: t("x"), tTab("x"), t.rich("x", …). */
function isTranslatorCall(node: ts.Node, source: ts.SourceFile): node is ts.CallExpression {
  if (!ts.isCallExpression(node)) return false;
  const callee = node.expression.getText(source);
  return /^t([A-Z]\w*)?$/.test(callee) || /^t\.(rich|markup|raw|has)$/.test(callee);
}

function isComparison(node: ts.Node): node is ts.BinaryExpression {
  return (
    ts.isBinaryExpression(node) &&
    [
      ts.SyntaxKind.EqualsEqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsEqualsToken,
      ts.SyntaxKind.EqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsToken,
      ts.SyntaxKind.LessThanToken,
      ts.SyntaxKind.GreaterThanToken,
      ts.SyntaxKind.LessThanEqualsToken,
      ts.SyntaxKind.GreaterThanEqualsToken,
    ].includes(node.operatorToken.kind)
  );
}

function isLogical(node: ts.Node): node is ts.BinaryExpression {
  return (
    ts.isBinaryExpression(node) &&
    [
      ts.SyntaxKind.AmpersandAmpersandToken,
      ts.SyntaxKind.BarBarToken,
      ts.SyntaxKind.QuestionQuestionToken,
    ].includes(node.operatorToken.kind)
  );
}

function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" ");
  }
  return null;
}

/**
 * Where a word sits, seen from the tag that shows it. "Visible" is where
 * a visitor reads it; the kind names the place.
 */
function where(node: ts.Node, source: ts.SourceFile): { visible: boolean; kind: string } {
  let current: ts.Node = node;
  for (let parent = node.parent; ; parent = current.parent) {
    current = parent;
    // Still on the way out: (x), x as T, x!, a ? b : c, a && b, a ?? b.
    if (
      ts.isParenthesizedExpression(parent) ||
      ts.isAsExpression(parent) ||
      ts.isNonNullExpression(parent) ||
      ts.isConditionalExpression(parent) ||
      isLogical(parent) ||
      ts.isCommaListExpression(parent) ||
      ts.isSatisfiesExpression(parent) ||
      ts.isTypeAssertionExpression(parent)
    ) {
      continue;
    }
    const grandparent = parent.parent;
    if (ts.isJsxExpression(parent)) {
      // {words} between tags shows; attr={words} belongs to the attribute.
      return grandparent && ts.isJsxAttribute(grandparent)
        ? { visible: false, kind: "attribute" }
        : { visible: true, kind: "text" };
    }
    if (ts.isJsxAttribute(parent)) {
      return { visible: TEXT_ATTRS.has(parent.name.getText(source)), kind: "attribute" };
    }
    if (ts.isPropertyAssignment(parent)) {
      // A name, an id or an address is data a screen shows, not a word it says.
      const key = parent.name.getText(source);
      if (DATA_KEYS.has(key)) return { visible: false, kind: "data" };
      return { visible: TEXT_KEYS.has(key), kind: "table" };
    }
    if (ts.isVariableDeclaration(parent)) return { visible: true, kind: "variable" };
    if (ts.isReturnStatement(parent)) return { visible: true, kind: "return" };
    if (ts.isArrayLiteralExpression(parent)) return { visible: true, kind: "list" };
    if (ts.isCallExpression(parent)) {
      const callee = parent.expression.getText(source);
      return { visible: /^toast(\.\w+)?$/.test(callee), kind: "toast" };
    }
    if (isComparison(parent)) return { visible: false, kind: "comparison" };
    // "Total: " + x builds a sentence of its own.
    if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      return { visible: true, kind: "concatenation" };
    }
    return { visible: false, kind: "other" };
  }
}

function scan(file: string): Finding[] {
  const findings: Finding[] = [];
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const add = (kind: string, text: string, node: ts.Node) => {
    const trimmed = text.replace(/\s+/g, " ").trim();
    // Between tags, in an attribute, a toast or a label table, every word
    // counts. In a variable, a list or a helper's answer, only a phrase
    // does: a lone id there is a value the code compares, not a text.
    const everyWord = kind === "text" || kind === "attribute" || kind === "toast" || kind === "table";
    const readsAsWords = everyWord || isSentence(trimmed) || hasTwoWords(trimmed);
    if (!isWords(trimmed) || !readsAsWords || looksLikeClasses(trimmed)) return;
    if (mayStay(kind, trimmed)) return;
    findings.push({
      file: relative(ROOT, file).replace(/\\/g, "/"),
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      kind,
      text: trimmed,
    });
  };

  const visit = (node: ts.Node) => {
    // Names of texts, imports, developer messages and types are not texts.
    if (
      ts.isImportDeclaration(node) ||
      ts.isExportDeclaration(node) ||
      node.kind === ts.SyntaxKind.LiteralType ||
      isTranslatorCall(node, source) ||
      (ts.isCallExpression(node) &&
        /^(useTranslations|require|console\.\w+)$/.test(node.expression.getText(source))) ||
      (ts.isNewExpression(node) && node.expression.getText(source) === "Error")
    ) {
      return;
    }
    if (ts.isJsxText(node)) add("text", node.text, node);
    else if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateExpression(node)
    ) {
      const text = literalText(node);
      if (text === null) return;
      const place = where(node, source);
      if (place.visible) add(place.kind, text, node);
      else if (place.kind !== "data" && isSentence(text)) add("sentence", text, node);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
}

describe("words typed into a screen", () => {
  const findings: Finding[] = [];
  for (const file of reachable()) {
    const name = relative(ROOT, file).replace(/\\/g, "/");
    if (!name.startsWith("src/components/") && name !== "src/app/page.tsx") continue;
    if (DEAD.some((part) => name.includes(part))) continue;
    if (name.includes(LIBRARY)) continue;
    if (NOT_YET.some((part) => name.includes(part))) continue;
    findings.push(...scan(file));
  }

  test("every screen a visitor can reach takes its words from the message files", () => {
    expect(findings.map((f) => `${f.file}:${f.line} [${f.kind}] ${f.text}`)).toEqual([]);
  });
});
