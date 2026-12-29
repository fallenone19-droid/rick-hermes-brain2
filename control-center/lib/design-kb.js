/**
 * The design knowledge base (Michael, 2026-12-29): professional design principles and reusable patterns, retrieved
 * by relevance instead of pasted whole. The notes live in skills/design-kb/*.md; every "## " section is one entry
 * (title, optional `tags:` line, body with its why and, for patterns, a code snippet). Retrieval is BM25 over the
 * entry's title, tags and body — no dependencies, no model, a few milliseconds — which is right for a few hundred
 * short entries; an embedding index can replace `score` later without touching the callers.
 *
 * Three ways in: `designKbBlock(text)` on a build message (the top entries for the request, bounded, pasted after the
 * build skills); the `design_lookup` tool for a question mid-build; and `patternHints(gaps)` under a DESIGN CHECK, so
 * each gap the eyes found comes with the pattern that fixes it. DESIGN_KB=0 turns all three off.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { designMemoryDir } from "./design-memory.js";

export const KB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "design-kb");
/** Where the entries live: the shipped knowledge base plus the learned designs (lib/design-memory.js, under the data dir). */
export const kbDirs = (env = process.env) => [KB_DIR, designMemoryDir(env)];
export const BLOCK_MAX_CHARS = 7000;
export const kbEnabled = (env = process.env) => env.DESIGN_KB !== "0";

const STOP = new Set("a an the and or of to in on for with is are be as at by it its this that these those from into than then so if not no do does when what which who how why where you your we our they their them i me my he she his her will can could should would may might must have has had use used using make makes made one two three".split(" "));
export function tokens(text) {
  return String(text || "").toLowerCase().replace(/[`*_>#|]/g, " ").split(/[^a-z0-9+-]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
}
/** A light stem: plurals, -ing, -ed, -ly, -tion → the root most entries use. */
function stem(w) {
  if (w.length <= 4) return w;
  return w.replace(/(ations?|tions?)$/, "t").replace(/(ies)$/, "y").replace(/(ing|ed|ly|es|s)$/, "");
}

/** Parse one .md file into entries: every "## Title" section; a first line `tags: a, b` is tags; `kind:` optional. */
export function parseEntries(md, file = "") {
  const out = [];
  const parts = String(md || "").split(/\n(?=## )/);
  for (const part of parts) {
    const m = /^## (.+)\n([\s\S]*)$/.exec(part.trim());
    if (!m) continue;
    const title = m[1].trim();
    let body = m[2].trim();
    let tags = [];
    const tm = /^tags:\s*(.+)$/m.exec(body.split("\n").slice(0, 2).join("\n"));
    if (tm) { tags = tm[1].split(/[,;]/).map((s) => s.trim().toLowerCase()).filter(Boolean); body = body.replace(tm[0], "").trim(); }
    const kind = /^learned/.test(title.toLowerCase()) || tags.includes("learned") ? "learned" : /^patterns?[-_/]/.test(path.basename(file)) || tags.includes("pattern") ? "pattern" : "principle";
    out.push({ id: `${path.basename(file, ".md")}#${slug(title)}`, file: path.basename(file), title, tags, kind, body });
  }
  return out;
}
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

let cache = { key: "", entries: [], index: null };
/** All entries, re-read when any file changes (so a new note counts on the next message, no restart). */
export function loadEntries(dir = kbDirs()) {
  const dirs = Array.isArray(dir) ? dir : [dir];
  const files = [];
  for (const d of dirs) { try { for (const f of fs.readdirSync(d).filter((n) => n.endsWith(".md")).sort()) files.push(path.join(d, f)); } catch { /* a dir that is not there yet (no learned designs) */ } }
  if (!files.length) return [];
  const key = files.map((f) => { try { return `${f}:${fs.statSync(f).mtimeMs}`; } catch { return f; } }).join("|");
  if (cache.key === key) return cache.entries;
  const entries = files.flatMap((f) => { try { return parseEntries(fs.readFileSync(f, "utf8"), path.basename(f)); } catch { return []; } });
  cache = { key, entries, index: buildIndex(entries) };
  return entries;
}

function buildIndex(entries) {
  const df = new Map();
  const docs = entries.map((e) => {
    const t = [...tokens(e.title), ...tokens(e.title), ...tokens(e.title), ...e.tags.flatMap((x) => tokens(x)), ...e.tags.flatMap((x) => tokens(x)), ...tokens(e.body)];
    const tf = new Map();
    for (const w of t) tf.set(w, (tf.get(w) || 0) + 1);
    for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
    return { tf, len: t.length };
  });
  const avg = docs.reduce((s, d) => s + d.len, 0) / Math.max(1, docs.length);
  return { docs, df, avg, n: docs.length };
}

/** BM25 over the entries: [{ entry, score }] best first; only entries that share a term with the query. */
export function searchDesignKb(query, { limit = 5, dir = kbDirs(), kind = "" } = {}) {
  const entries = loadEntries(dir);
  const idx = cache.index;
  if (!entries.length || !idx) return [];
  const q = [...new Set(tokens(query))];
  if (!q.length) return [];
  const k1 = 1.4, b = 0.75;
  const scored = [];
  entries.forEach((e, i) => {
    if (kind && e.kind !== kind) return;
    const d = idx.docs[i];
    let s = 0;
    for (const w of q) {
      const f = d.tf.get(w);
      if (!f) continue;
      const n = idx.df.get(w) || 0;
      const idf = Math.log(1 + (idx.n - n + 0.5) / (n + 0.5));
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / idx.avg)));
    }
    if (s > 0) scored.push({ entry: e, score: s });
  });
  scored.sort((x, y) => y.score - x.score);
  return scored.slice(0, limit);
}

/** One entry as text for the model. */
export function renderEntry(e, { maxChars = 1800 } = {}) {
  const body = e.body.length > maxChars ? `${e.body.slice(0, maxChars - 1).trimEnd()}…` : e.body;
  return `### ${e.title} (${e.kind}${e.tags.length ? `: ${e.tags.slice(0, 5).join(", ")}` : ""})\n${body}`;
}

/** The block pasted after the build skills on a build message: the top entries for the request, within the budget. */
export function designKbBlock(text, { maxChars = BLOCK_MAX_CHARS, limit = 6, env = process.env, dir = kbDirs() } = {}) {
  if (!kbEnabled(env)) return "";
  const hits = searchDesignKb(text, { limit, dir });
  if (!hits.length) return "";
  const parts = [];
  let used = 0;
  for (const h of hits) {
    const r = renderEntry(h.entry);
    if (used + r.length > maxChars) { if (!parts.length) parts.push(renderEntry(h.entry, { maxChars: maxChars - 200 })); break; }
    parts.push(r); used += r.length + 2;
  }
  return `DESIGN KNOWLEDGE (retrieved for this request from the design knowledge base; ask design_lookup for more, e.g. "data table on a phone" or "empty state"):\n\n${parts.join("\n\n")}`;
}

/** Under a DESIGN CHECK: for each gap, the one pattern or principle that addresses it. */
export function patternHints(gaps, { env = process.env, dir = kbDirs() } = {}) {
  if (!kbEnabled(env) || !Array.isArray(gaps) || !gaps.length) return [];
  const seen = new Set();
  const out = [];
  for (const g of gaps.slice(0, 5)) {
    const h = searchDesignKb(g, { limit: 2, dir }).find((x) => !seen.has(x.entry.id));
    if (!h) continue;
    seen.add(h.entry.id);
    out.push(`${h.entry.title} — design_lookup "${h.entry.title}"`);
  }
  return out;
}

export const DESIGN_LOOKUP_TOOL = {
  type: "function",
  function: {
    name: "design_lookup",
    description:
      "Look up professional design principles and reusable UI patterns (with CSS/HTML snippets and the reason behind them) in the local design knowledge base. Use it while designing or fixing a screen: \"dashboard layout\", \"data table on a phone\", \"form validation\", \"empty state\", \"color system\", \"bottom tab bar\", \"typography scale\", \"loading skeleton\". Returns the best matching entries; copy the pattern, keep the reasons.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "What you are designing or the problem you see, in a few words." },
        kind: { type: "string", enum: ["pattern", "principle", "learned"], description: "Optional: only patterns (with code), only principles, or only learned designs (what worked in earlier deliveries: the system choices and the screen shape)." },
      },
      required: ["query"],
    },
  },
};

/** The tool handler: text for the model, never throws. */
export function designLookup({ query, kind } = {}, { dir = kbDirs() } = {}) {
  try {
    if (typeof query !== "string" || !query.trim()) return "error: query is required";
    const hits = searchDesignKb(query, { limit: 4, dir, kind: kind === "pattern" || kind === "principle" || kind === "learned" ? kind : "" });
    if (!hits.length) return `DESIGN LOOKUP: nothing in the knowledge base matches "${query.slice(0, 80)}". Try other words (layout, table, form, color, spacing, navigation, mobile, state, chart), or design the piece from the six layers and the reference apps.`;
    const n = loadEntries(dir).length;
    return `DESIGN LOOKUP for "${query.slice(0, 80)}" (${hits.length} of ${n} entries):\n\n${hits.map((h) => renderEntry(h.entry, { maxChars: 2600 })).join("\n\n")}`;
  } catch (e) {
    return `DESIGN LOOKUP failed: ${String(e?.message || e).slice(0, 120)}`;
  }
}
