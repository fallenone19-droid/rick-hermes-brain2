#!/usr/bin/env node
/**
 * Repair-6: generate ONE browser lifecycle IIFE from the canonical ESM lib.
 * Eliminates R4/R5 closure override split-brain.
 *
 * Usage: node scripts/generate-rick-chat-ux-lifecycle-browser.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "lib/rick-chat-ux-lifecycle.js");
const DEST = path.join(ROOT, "public/rick-chat-ux-lifecycle.js");

const src = fs.readFileSync(SRC, "utf8");

// Collect exported names.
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

let body = src
  // Strip JSDoc typedef lines that confuse nothing but keep comments.
  .replace(/^export const /gm, "const ")
  .replace(/^export function /gm, "function ")
  .replace(/^export \{[^}]+\};?\n?/gm, "");

const names = [...exportNames].sort();
const assign = names.map((n) => `    ${n}: ${n}`).join(",\n");

const out = `/**
 * Rick Chat UX lifecycle — CANONICAL browser build (Repair-6).
 * Generated from control-center/lib/rick-chat-ux-lifecycle.js
 * DO NOT hand-edit. Regenerate via:
 *   node scripts/generate-rick-chat-ux-lifecycle-browser.mjs
 *
 * Single implementation authority — no R4/R5/R6 override chain.
 */
(function (root) {
${body}
  root.RickChatUxLifecycle = {
${assign}
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
`;

fs.writeFileSync(DEST, out);
console.log(
  `Wrote ${DEST} (${names.length} exports, ${out.length} bytes) from ${SRC}`,
);
