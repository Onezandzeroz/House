/**
 * Colour maths for charts and for the theme's contrast test (WCAG 2.x).
 *
 * Pure functions, no I/O. Charts draw a slice as a translucent fill over
 * the page, and a label as translucent ink over the slice. Whether the
 * label is readable can only be known from the colours as the browser
 * actually composites them, so these helpers do that mixing first.
 */

export type Rgb = readonly [number, number, number];

const HEX6 = /^#([0-9a-f]{6})$/i;
const HEX3 = /^#([0-9a-f]{3})$/i;
const FUNC = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i;

/**
 * Parse `#rgb`, `#rrggbb`, `rgb(r, g, b)` or `rgba(r, g, b, a)`.
 * The alpha is returned separately (1 when absent). Null for anything else.
 */
export function parseColor(
  color: string,
): { rgb: Rgb; alpha: number } | null {
  const text = color.trim();
  const hex6 = HEX6.exec(text);
  if (hex6) {
    const num = parseInt(hex6[1]!, 16);
    return {
      rgb: [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff],
      alpha: 1,
    };
  }
  const hex3 = HEX3.exec(text);
  if (hex3) {
    const [r, g, b] = hex3[1]!;
    return {
      rgb: [
        parseInt(r + r, 16),
        parseInt(g + g, 16),
        parseInt(b + b, 16),
      ],
      alpha: 1,
    };
  }
  const func = FUNC.exec(text);
  if (func) {
    return {
      rgb: [Number(func[1]), Number(func[2]), Number(func[3])],
      alpha: func[4] === undefined ? 1 : Number(func[4]),
    };
  }
  return null;
}

/** `#rrggbb` from 0–255 channels. */
export function toHex(rgb: Rgb): string {
  const channel = (c: number) =>
    Math.round(Math.min(255, Math.max(0, c)))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`;
}

/** `rgba(r, g, b, a)` from 0–255 channels. */
export function toRgba(rgb: Rgb, alpha: number): string {
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(
    rgb[2],
  )}, ${alpha})`;
}

/**
 * Composite `foreground` at `alpha` over an opaque `background`. Channels
 * are mixed in sRGB, which is what the browser does when it blends a
 * translucent slice with the page behind it.
 */
export function composite(
  foreground: Rgb,
  alpha: number,
  background: Rgb,
): Rgb {
  return [
    foreground[0] * alpha + background[0] * (1 - alpha),
    foreground[1] * alpha + background[1] * (1 - alpha),
    foreground[2] * alpha + background[2] * (1 - alpha),
  ];
}

/** WCAG 2.x relative luminance (0 = black, 1 = white). */
export function relativeLuminance(rgb: Rgb): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
  );
}

/** WCAG 2.x contrast ratio, 1:1 (identical) to 21:1 (black on white). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Parse and composite a CSS colour string over an opaque background. */
export function resolveColor(
  color: string,
  background: Rgb,
  alpha = 1,
): Rgb {
  const parsed = parseColor(color);
  if (!parsed) return background;
  return composite(parsed.rgb, parsed.alpha * alpha, background);
}

/** Contrast between two CSS colour strings, each composited over `background`. */
export function colorContrast(
  a: string,
  b: string,
  background: Rgb,
  alphaA = 1,
  alphaB = 1,
): number {
  return contrastRatio(
    resolveColor(a, background, alphaA),
    resolveColor(b, background, alphaB),
  );
}
