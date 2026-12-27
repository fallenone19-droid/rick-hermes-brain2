/**
 * "What changed" (Michael, 2026-12-27): a line diff of every file write_file / edit_file touched in a chat message, so the
 * step panel can show exactly what a turn changed without opening the folder. No dependencies: a plain LCS over lines,
 * capped so a huge file costs counts only, not minutes.
 */
export const DIFF_MAX_LINES = 1500;   // per side: above this the diff text is skipped and only the +/- counts are kept
export const DIFF_MAX_CHARS = 20_000; // per file, in the saved diff text
export const CHANGES_META_MAX = 80_000; // all files of one message together

const splitLines = (s) => {
  if (s === "") return [];
  const lines = String(s).replace(/\r\n?/g, "\n").split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop(); // a final newline ends the last line; it is not an empty line
  return lines;
};

/** Edit script between two line arrays: ["=", line] | ["-", line] | ["+", line]. */
function lcsOps(a, b) {
  const n = a.length, m = b.length;
  // common prefix / suffix first: most edits touch a small middle
  let s = 0; while (s < n && s < m && a[s] === b[s]) s += 1;
  let e = 0; while (e < n - s && e < m - s && a[n - 1 - e] === b[m - 1 - e]) e += 1;
  const A = a.slice(s, n - e), B = b.slice(s, m - e);
  const w = B.length + 1;
  const dp = new Uint32Array((A.length + 1) * w);
  for (let i = A.length - 1; i >= 0; i -= 1) for (let j = B.length - 1; j >= 0; j -= 1) dp[i * w + j] = A[i] === B[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
  const ops = [];
  for (let k = 0; k < s; k += 1) ops.push(["=", a[k]]);
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { ops.push(["=", A[i]]); i += 1; j += 1; }
    else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) { ops.push(["-", A[i]]); i += 1; }
    else { ops.push(["+", B[j]]); j += 1; }
  }
  while (i < A.length) { ops.push(["-", A[i]]); i += 1; }
  while (j < B.length) { ops.push(["+", B[j]]); j += 1; }
  for (let k = n - e; k < n; k += 1) ops.push(["=", a[k]]);
  return ops;
}

/** Counts without the full diff, for files too big to show: lines that left and lines that came. */
function roughCounts(a, b) {
  const bag = new Map();
  for (const l of a) bag.set(l, (bag.get(l) || 0) + 1);
  let added = 0;
  for (const l of b) { const c = bag.get(l) || 0; if (c > 0) bag.set(l, c - 1); else added += 1; }
  let removed = 0;
  for (const c of bag.values()) removed += c;
  return { added, removed };
}

/**
 * Unified diff of two texts (no file header; hunks with 3 lines of context). Returns { added, removed, text, truncated }.
 * `text` is "" when nothing changed or when a side is over DIFF_MAX_LINES (then `truncated` says why).
 */
export function unifiedDiff(before, after, { context = 3, maxLines = DIFF_MAX_LINES, maxChars = DIFF_MAX_CHARS } = {}) {
  const a = splitLines(before ?? ""), b = splitLines(after ?? "");
  if (a.length > maxLines || b.length > maxLines) return { ...roughCounts(a, b), text: "", truncated: `too large to show (${a.length} → ${b.length} lines)` };
  const ops = lcsOps(a, b);
  let added = 0, removed = 0;
  for (const [t] of ops) { if (t === "+") added += 1; else if (t === "-") removed += 1; }
  if (!added && !removed) return { added: 0, removed: 0, text: "", truncated: "" };
  // hunks: runs of changes with `context` equal lines around them
  const keep = new Array(ops.length).fill(false);
  for (let k = 0; k < ops.length; k += 1) if (ops[k][0] !== "=") for (let c = Math.max(0, k - context); c <= Math.min(ops.length - 1, k + context); c += 1) keep[c] = true;
  const out = [];
  let oldLine = 1, newLine = 1, k = 0;
  while (k < ops.length) {
    if (!keep[k]) { if (ops[k][0] !== "+") oldLine += 1; if (ops[k][0] !== "-") newLine += 1; k += 1; continue; }
    const start = k;
    let end = k;
    while (end < ops.length && keep[end]) end += 1;
    let oldN = 0, newN = 0;
    for (let x = start; x < end; x += 1) { if (ops[x][0] !== "+") oldN += 1; if (ops[x][0] !== "-") newN += 1; }
    out.push(`@@ -${oldLine},${oldN} +${newLine},${newN} @@`);
    for (let x = start; x < end; x += 1) { const [t, l] = ops[x]; out.push((t === "=" ? " " : t) + l); }
    oldLine += oldN; newLine += newN; k = end;
  }
  let text = out.join("\n");
  let truncated = "";
  if (text.length > maxChars) { text = text.slice(0, maxChars) + "\n…"; truncated = `shown up to ${Math.round(maxChars / 1000)}k characters`; }
  return { added, removed, text, truncated };
}

/** One saved record for a file a tool changed: { path, kind, added, removed, diff, note }. `before` null = the file did not exist. */
export function fileChangeRecord({ path, file, before, after }) {
  const d = unifiedDiff(before ?? "", after ?? "");
  const kind = before == null ? "created" : after == null ? "deleted" : d.added || d.removed ? "edited" : "unchanged";
  return { path: String(path || ""), file: String(file || path || ""), kind, added: d.added, removed: d.removed, diff: kind === "created" && d.text.length > 6000 ? "" : d.text, note: kind === "created" && d.text.length > 6000 ? `new file, ${d.added} lines` : d.truncated };
}

/** The message's meta field: { changes: [...] } capped at CHANGES_META_MAX, biggest diffs dropped first; {} when nothing changed. */
export function changesMeta(records) {
  const list = (records || []).filter((r) => r && r.path && r.kind !== "unchanged").map((r) => ({ ...r }));
  if (!list.length) return {};
  let size = JSON.stringify(list).length;
  const bySize = [...list].sort((x, y) => (y.diff || "").length - (x.diff || "").length);
  for (const r of bySize) {
    if (size <= CHANGES_META_MAX) break;
    size -= (r.diff || "").length; r.diff = ""; r.note = "diff left out: this message changed too much to keep every diff";
  }
  return { changes: list };
}

/** The live step line for one change. */
export const changeStepLine = (r) => `[changed ${r.path}: ${r.kind}, +${r.added} −${r.removed}]`;
