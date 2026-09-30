#!/usr/bin/env node
/**
 * Repair-6/10: generate ONE browser lifecycle IIFE from the canonical ESM lib.
 * Eliminates R4/R5 closure override split-brain.
 * Repair-10: publish ONLY RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS allowlist.
 *
 * Usage:
 *   node scripts/generate-rick-chat-ux-lifecycle-browser.mjs
 *   node scripts/generate-rick-chat-ux-lifecycle-browser.mjs --check
 *
 * --check: generate expected output in memory and compare byte-for-byte with
 * public/rick-chat-ux-lifecycle.js. Exit nonzero on drift. Does not mutate.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "lib/rick-chat-ux-lifecycle.js");
const DEST = path.join(ROOT, "public/rick-chat-ux-lifecycle.js");
const CHECK = process.argv.includes("--check");

function parseBrowserExportAllowlist(src) {
  const m = src.match(
    /export const RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS\s*=\s*Object\.freeze\(\[([\s\S]*?)\]\)/,
  );
  if (!m) {
    throw new Error(
      "RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS allowlist missing from " + SRC,
    );
  }
  const names = [];
  for (const part of m[1].matchAll(/"([A-Za-z0-9_]+)"/g)) {
    names.push(part[1]);
  }
  if (!names.length) {
    throw new Error("RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS allowlist is empty");
  }
  return names;
}

function collectExportedNames(src) {
  const exportNames = new Set();
  for (const m of src.matchAll(/^export const (\w+)\s*=/gm)) {
    exportNames.add(m[1]);
  }
  for (const m of src.matchAll(/^export function (\w+)\s*\(/gm)) {
    exportNames.add(m[1]);
  }
  for (const m of src.matchAll(/^export \{([^}]+)\}/gm)) {
    for (const part of m[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop().trim();
      if (name) exportNames.add(name);
    }
  }
  return exportNames;
}

function buildBrowserArtifact(src) {
  const allowlist = parseBrowserExportAllowlist(src);
  const exportNames = collectExportedNames(src);

  for (const name of allowlist) {
    if (!exportNames.has(name)) {
      throw new Error(
        `BROWSER_EXPORTS allowlist name not exported from source: ${name}`,
      );
    }
  }

  let body = src
    .replace(/^export const /gm, "const ")
    .replace(/^export function /gm, "function ")
    .replace(/^export \{[^}]+\};?\n?/gm, "");

  const names = [...allowlist].sort();
  const assign = names.map((n) => `    ${n}: ${n}`).join(",\n");

  const out = `/**
 * Rick Chat UX lifecycle — CANONICAL browser build (Repair-6/10).
 * Generated from control-center/lib/rick-chat-ux-lifecycle.js
 * DO NOT hand-edit. Regenerate via:
 *   node scripts/generate-rick-chat-ux-lifecycle-browser.mjs
 *
 * Single implementation authority — no R4/R5/R6/R7/R8/R9/R10 override chain.
 * Browser surface filtered by RICK_CHAT_LIFECYCLE_BROWSER_EXPORTS.
 */
(function (root) {
${body}
  root.RickChatUxLifecycle = {
${assign}
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
`;
  return { out, names };
}

const src = fs.readFileSync(SRC, "utf8");
const { out, names } = buildBrowserArtifact(src);

if (CHECK) {
  if (!fs.existsSync(DEST)) {
    console.error("GENERATED_BROWSER_CURRENT=FAIL");
    console.error(`Missing ${DEST}`);
    process.exit(1);
  }
  const existing = fs.readFileSync(DEST, "utf8");
  if (existing !== out) {
    console.error("GENERATED_BROWSER_CURRENT=FAIL");
    console.error(
      `Drift: ${DEST} does not match generator output from ${SRC}`,
    );
    console.error(
      `expected_bytes=${Buffer.byteLength(out, "utf8")} actual_bytes=${Buffer.byteLength(existing, "utf8")}`,
    );
    process.exit(1);
  }
  console.log("GENERATED_BROWSER_CURRENT=PASS");
  console.log(
    `Checked ${DEST} (${names.length} exports, ${out.length} bytes) matches ${SRC}`,
  );
  process.exit(0);
}

fs.writeFileSync(DEST, out);
console.log(
  `Wrote ${DEST} (${names.length} exports, ${out.length} bytes) from ${SRC}`,
);
