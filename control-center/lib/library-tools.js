/**
 * search_library (Michael, 2027-01-01: "let Rick browse his examples in normal chat"): the READ-ONLY library folder that
 * job-examples.js writes to — finished examples with a note beside each (examples/<name>.md + examples/<name>/).
 *   - list: every example by its note's headline, not every file; list with an example's name gives its files;
 *   - search: the lines that hold the most of the words, notes first, at most 3 per file;
 *   - read: one text file, in parts (from = line number) when it is long.
 * It cannot write, and a path (or a link) that leaves the folder is refused. Off switch: LIBRARY_TOOL=0. Never throws.
 */
import fs from "node:fs";
import path from "node:path";
import { libraryDir } from "./job-examples.js";

export const libraryEnabled = (env = process.env) => String(env.LIBRARY_TOOL ?? "1") !== "0";
const TEXT_EXT = /\.(md|txt|html?|css|m?[jt]sx?|cjs|json|svg|sql|ya?ml|toml|py|sh|kt|java|gradle|xml)$/i;
const MAX_READ = 11_000; // the chat cuts a tool result at 12,000
const MAX_HITS = 15;
const MAX_FILE = 1_000_000;

export const LIBRARY_TOOL = {
  type: "function",
  function: {
    name: "search_library",
    description:
      "Your read-only shelf of example apps Michael picked, each with a note on what is good, what is weak and what is not built. Before you start an app or a site, list it; if one is close to the request, read its note, then the few files the note points at. Learn the structure and the level of finish; never copy an example's look, words or code wholesale into a different job. action list: the examples (with example: that one's files). search: query. read: path as list or search shows it; a long file comes in parts, pass from to go on.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "search", "read"] },
        example: { type: "string", description: "list: the example whose files you want, e.g. underground-messaging" },
        query: { type: "string", description: "search: words to look for" },
        path: { type: "string", description: "read: a path inside the library, e.g. examples/underground-messaging.md" },
        from: { type: "integer", description: "read: the line to start at (default 1)" },
      },
      required: ["action"],
    },
  },
};

function walk(root, dir = root, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== ".git") walk(root, full, out); }
    else if (e.isFile() && TEXT_EXT.test(e.name)) out.push(path.relative(root, full).split(path.sep).join("/"));
  }
  return out.sort();
}
/** The real path of `rel` when it exists inside the library, else null (.., absolute paths and links that lead out included). */
function inside(root, rel) {
  try {
    const real = fs.realpathSync(path.resolve(root, String(rel || ""))), top = fs.realpathSync(root);
    return real.startsWith(top + path.sep) ? real : null;
  } catch { return null; }
}
const headline = (file) => { try { return fs.readFileSync(file, "utf8").split("\n").find((l) => l.trim())?.replace(/^#+\s*(Example:\s*)?/, "").slice(0, 260) || ""; } catch { return ""; } };

function list(root, example) {
  const files = walk(root);
  if (example) {
    const name = String(example).replace(/^examples\//, "").replace(/\.md$|\/$/g, "");
    const mine = files.filter((f) => f === `examples/${name}.md` || f.startsWith(`examples/${name}/`));
    return mine.length ? mine.join("\n") : `No example called "${name}". Use list without example to see their names.`;
  }
  const notes = files.filter((f) => /^examples\/[^/]+\.md$/.test(f)), other = files.filter((f) => !f.startsWith("examples/"));
  if (!notes.length && !other.length) return "The library is empty.";
  return [
    ...notes.map((n) => { const dir = n.replace(/\.md$/, "/"); return `- ${n}: ${headline(path.join(root, n))} [${files.filter((f) => f.startsWith(dir)).length} files in ${dir}]`; }),
    ...other.map((f) => `- ${f}`),
    "Next: read the note (path) of one that is close to the request.",
  ].join("\n");
}

function search(root, query) {
  const words = [...new Set(String(query || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1))];
  if (!words.length) return "error: query is required";
  const hits = [];
  for (const rel of walk(root)) {
    const full = path.join(root, rel);
    if (fs.statSync(full).size > MAX_FILE) continue;
    const note = /\.md$/.test(rel) ? 0.5 : 0, name = rel.toLowerCase();
    const mine = fs.readFileSync(full, "utf8").split("\n").map((line, i) => { const low = line.toLowerCase(); return { score: words.filter((w) => low.includes(w)).length, text: `${rel}:${i + 1}: ${line.trim().slice(0, 200)}` }; }).filter((h) => h.score);
    const named = words.filter((w) => name.includes(w)).length;
    if (!mine.length && named) mine.push({ score: named, text: `${rel} (file name matches)` });
    hits.push(...mine.sort((a, b) => b.score - a.score).slice(0, 3).map((h) => ({ ...h, score: h.score + note })));
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.length ? hits.slice(0, MAX_HITS).map((h) => h.text).join("\n") : "No matches. Use list to see the examples.";
}

function read(root, rel, from) {
  const real = inside(root, rel);
  if (!real || !fs.statSync(real).isFile()) return "error: no such file in the library (use list).";
  if (!TEXT_EXT.test(real)) return "error: only text files can be read.";
  const lines = fs.readFileSync(real, "utf8").split("\n"), start = Math.max(1, Math.floor(Number(from)) || 1);
  if (start > lines.length) return `error: ${rel} has ${lines.length} lines.`;
  let out = "", n = start - 1;
  while (n < lines.length && (out.length + lines[n].length < MAX_READ || !out)) { out += `${lines[n].slice(0, MAX_READ)}\n`; n += 1; }
  return n < lines.length ? `${out}…(lines ${start} to ${n} of ${lines.length}; go on with from: ${n + 1})` : out;
}

/** The tool handler. */
export function runLibraryTool(a = {}, { root = libraryDir() } = {}) {
  try {
    if (!fs.existsSync(root)) return "The library is empty.";
    if (a.action === "list") return list(root, a.example);
    if (a.action === "search") return search(root, a.query);
    if (a.action === "read") return read(root, a.path, a.from);
    return "error: action must be list, search or read";
  } catch (e) {
    return `error: ${String(e?.message || e).slice(0, 200)}`;
  }
}
