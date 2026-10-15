import fs from "node:fs";
import path from "node:path";
import type { KidsPuzzleReskin } from "./types.js";

const INLINE_STYLE = /\bstyle\s*=/i;
const INLINE_TAG_STYLE = /<style\b/i;
const GOOGLE_FONTS = /fonts\.googleapis\.com/i;

const FORBIDDEN_AD_MARKERS = [
  /googlesyndication\.com/i,
  /doubleclick\.net/i,
  /admob/i,
  /facebook\.com\/.*audience/i,
  /unityads/i,
  /applovin/i,
];

export function validateReskin(raw: unknown): { ok: true; reskin: KidsPuzzleReskin } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "reskin must be an object" };
  const r = raw as KidsPuzzleReskin;
  if (r.schemaVersion !== 1) return { ok: false, error: "reskin.schemaVersion must be 1" };
  if (!r.appTitle?.trim()) return { ok: false, error: "reskin.appTitle required" };
  if (!Array.isArray(r.tiles) || r.tiles.length < 4) return { ok: false, error: "reskin.tiles needs at least 4 entries" };
  if (!r.colors || typeof r.colors !== "object") return { ok: false, error: "reskin.colors required" };
  if (!r.monetization?.mode) return { ok: false, error: "reskin.monetization.mode required" };
  return { ok: true, reskin: r };
}

export function assertHtmlPolicy(html: string, label: string): void {
  if (INLINE_STYLE.test(html)) throw new Error(`${label}: inline style attributes are not allowed`);
  if (INLINE_TAG_STYLE.test(html)) throw new Error(`${label}: inline style blocks are not allowed`);
  if (GOOGLE_FONTS.test(html)) throw new Error(`${label}: Google Fonts are not allowed`);
}

export function assertJsCompliance(js: string, label: string): void {
  if (GOOGLE_FONTS.test(js)) throw new Error(`${label}: Google Fonts are not allowed`);
  if (/\bstyle\s*=\s*['"]/.test(js)) throw new Error(`${label}: inline style assignments in JS are not allowed`);
  if (/ADS_ENABLED\s*=\s*true/.test(js)) throw new Error(`${label}: ADS_ENABLED must stay false`);
  if (/DATA_COLLECTION_ENABLED\s*=\s*true/.test(js)) throw new Error(`${label}: DATA_COLLECTION_ENABLED must stay false`);
  for (const re of FORBIDDEN_AD_MARKERS) {
    if (re.test(js)) throw new Error(`${label}: forbidden ad network marker ${re}`);
  }
}

export function walkFiles(dir: string, ext: string): string[] {
  const out: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full, ext));
    else if (name.endsWith(ext)) out.push(full);
  }
  return out;
}

export function assertTemplateTree(appDir: string): void {
  const required = [
    "index.html",
    "styles.css",
    "js/compliance.js",
    "js/monetization.js",
    "js/parent-gate.js",
    "js/app.js",
  ];
  for (const rel of required) {
    if (!fs.existsSync(path.join(appDir, rel))) {
      throw new Error(`missing required file: ${rel}`);
    }
  }
  const html = fs.readFileSync(path.join(appDir, "index.html"), "utf8");
  assertHtmlPolicy(html, "index.html");
  for (const file of walkFiles(path.join(appDir, "js"), ".js")) {
    const js = fs.readFileSync(file, "utf8");
    assertJsCompliance(js, path.relative(appDir, file));
  }
}
