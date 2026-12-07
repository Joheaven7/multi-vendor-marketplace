// Usage:  node scripts/contrast-check.mjs  [path to globals.css]
// Lists every colour variable in the stylesheet and the contrast ratio of each one
// against the page background (and surface #ffffff).
import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "src/app/globals.css";
const css = readFileSync(file, "utf8");

const toRgb = (hex) => {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
};
const luminance = (hex) =>
  toRgb(hex)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const extractVars = (block) =>
  [...block.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g)].map((m) => [m[1], m[2]]);

// Read @theme or :root for the default storefront palette, plus any [data-area] overrides.
const themeBlock = css.match(/(?:@theme|:root)\s*\{([^}]*)\}/)?.[1] ?? "";
const vars = extractVars(themeBlock);
const background =
  vars.find(([name]) => name === "color-canvas" || name === "background" || name === "canvas")?.[1] ??
  "#ffffff";

const textTokens = vars.filter(([name]) =>
  ["ink", "muted", "subtle", "accent", "accent-hover", "success", "warning", "danger", "info"].some(
    (suffix) => name === `color-${suffix}` || name === suffix,
  ),
);

console.log(`Background (canvas): ${background}\n`);
console.table(
  textTokens.map(([name, hex]) => {
    const r = ratio(hex, background);
    return {
      token: `--${name}`,
      colour: hex,
      contrast: r.toFixed(2),
      text: r >= 4.5 ? "AA text" : r >= 3 ? "large/icons only" : "FAILS",
    };
  }),
);
console.log("Text needs 4.5:1 (3:1 for large text and icons).");
