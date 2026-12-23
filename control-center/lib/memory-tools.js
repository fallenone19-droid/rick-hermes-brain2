/**
 * Memory (Michael, 2026-12-22, item 8 of the missing tools). Shared by Rick and Morty.
 *
 *   save_memory / list_memory / forget_memory   facts about Michael and his preferences that carry into brand-new
 *                                                conversations (Morty had these since 12-20; Rick gets them now). Storage:
 *                                                lib/assistant-memory.js (assistant_memory table).
 *   project_memory                               notes tied to ONE project folder: decisions, conventions, gotchas, what is
 *                                                left to do. Saved while working on a project; shown again automatically
 *                                                whenever that folder comes up in a later message — in the system prompt
 *                                                when the message or an open plan names the folder, and appended to the
 *                                                first tool result that touches the folder (read_file, run_tests ...), so the
 *                                                assistant does not re-learn the same gotcha every day. Table project_memory.
 * Notes are plain text the model wrote; they are shown as notes, never as instructions, and secrets are refused.
 */
import fs from "node:fs";
import path from "node:path";
import { getDbInternal } from "./db.js";
import { newId } from "./security.js";
import { forgetMemory, listMemory, saveMemory } from "./assistant-memory.js";

const KINDS = ["decision", "convention", "gotcha", "todo", "fact"];
const NOTE_MAX = 600;
const PER_PROJECT_MAX = 60;
const BLOCK_MAX_NOTES = 25;
const SECRET_IN_NOTE = /\b(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abp]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|[a-f0-9]{32,})\b|:\/\/[^/\s:@]+:[^@\s]{4,}@|\bBearer\s+[A-Za-z0-9._~+/=-]{16,}|BEGIN [A-Z ]*PRIVATE KEY|\b(aws|secret)\b[^\n]{0,24}\b[A-Za-z0-9/+]{40}\b|(password|passwd|api[_ -]?key|secret|token)\s*(is|[:=])\s*(?!process\.env\.|\$\{?\w|env\b|the\b|in\b|from\b|read\b|stored\b|kept\b|whatever\b|set\b|a\b|an\b|not\b|never\b|only\b)\S{6,}/i;
const BLOCK_CHAR_BUDGET = 8_000;
const MEMORY_MAX = 600;

/** One key per project folder: the real path when it exists, lower-cased, no trailing slash. Pure apart from realpath. */
/** Windows and ~ spellings → an absolute Linux path; relative paths and junk → "" (never the server's own folder). */
export function normalizeFolder(folder) {
  let p = String(folder || "").trim().replace(/\\/g, "/");
  if (!p) return "";
  const win = /^([A-Za-z]):\/(.*)$/.exec(p);
  if (win) p = `/mnt/${win[1].toLowerCase()}/${win[2]}`;
  if (p === "~" || p.startsWith("~/")) p = path.join(process.env.HOME || "/home/omni", p.slice(1));
  if (!path.isAbsolute(p)) return "";
  return path.resolve(p);
}
export function projectKey(folder) {
  let p = normalizeFolder(folder);
  if (!p) return "";
  try { p = fs.realpathSync(p); } catch { /* not there (yet) */ }
  return p.replace(/\/+$/, "").toLowerCase();
}

/** A file path → the project folder it belongs to: the nearest ancestor with a project marker, else its own folder. */
const MARKERS = ["package.json", ".git", "pyproject.toml", "requirements.txt", "go.mod", "Cargo.toml", "settings.gradle", "settings.gradle.kts", "index.html"];
export function projectFolderOf(p) {
  let dir = normalizeFolder(p);
  // never a project: /, the top folders, a home folder, a Windows drive or a Windows user folder
  if (!dir || dir === "/" || /^\/(home|mnt|tmp|srv|opt|var|usr|etc|root)$/.test(dir) || /^\/home\/[^/]+$/.test(dir) || /^\/mnt\/[a-z]$/i.test(dir) || /^\/mnt\/[a-z]\/users(\/[^/]+)?$/i.test(dir)) return "";
  try { if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir); } catch { dir = /\.[A-Za-z0-9]{1,6}$/.test(dir) ? path.dirname(dir) : dir; }
  // the OUTERMOST marker folder wins (a repo with a package.json in a sub-app is one project), never above $HOME
  let cur = dir;
  let found = "";
  for (let i = 0; i < 10; i++) {
    if (MARKERS.some((m) => fs.existsSync(path.join(cur, m)))) found = cur;
    const up = path.dirname(cur);
    if (up === cur || /^\/(home|mnt\/[a-z]\/users)\/[^/]+$/i.test(cur) || cur === "/home" || cur === "/mnt") break;
    cur = up;
  }
  return found || dir;
}

export function saveProjectNote(tenantBindKey, { folder, note, kind = "fact" }) {
  const text = String(note || "").trim().slice(0, NOTE_MAX);
  if (!text) return { error: "note is required" };
  if (SECRET_IN_NOTE.test(text)) return { error: "that note looks like it holds a secret (a key, token or password); notes are kept in plain text, so it was not saved. Note WHERE the secret lives instead." };
  const key = projectKey(projectFolderOf(folder) || folder);
  if (!key) return { error: "folder is required (an absolute path; relative paths are not accepted)" };
  const k = KINDS.includes(String(kind)) ? String(kind) : "fact";
  const db = getDbInternal();
  const n = db.prepare("SELECT COUNT(*) AS n FROM project_memory WHERE tenant_bind_key = ? AND project_key = ?").get(tenantBindKey, key).n;
  if (n >= PER_PROJECT_MAX) return { error: `this project already has ${PER_PROJECT_MAX} notes; forget stale ones first (project_memory list, then forget).` };
  const dup = db.prepare("SELECT memory_id FROM project_memory WHERE tenant_bind_key = ? AND project_key = ? AND content = ?").get(tenantBindKey, key, text);
  if (dup) return { memoryId: dup.memory_id, duplicate: true };
  const id = newId("pm");
  db.prepare("INSERT INTO project_memory (memory_id, tenant_bind_key, project_key, folder, kind, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, tenantBindKey, key, String(folder), k, text, new Date().toISOString());
  return { memoryId: id };
}
export function listProjectNotes(tenantBindKey, folder, limit = PER_PROJECT_MAX) {
  const key = projectKey(projectFolderOf(folder) || folder);
  if (!key) return [];
  return getDbInternal().prepare("SELECT memory_id, kind, content, created_at, folder FROM project_memory WHERE tenant_bind_key = ? AND project_key = ? ORDER BY created_at ASC, rowid ASC LIMIT ?").all(tenantBindKey, key, limit)
    .map((r) => ({ memoryId: r.memory_id, kind: r.kind, content: r.content, createdAt: r.created_at, folder: r.folder }));
}
export function forgetProjectNote(tenantBindKey, memoryId) {
  return getDbInternal().prepare("DELETE FROM project_memory WHERE tenant_bind_key = ? AND memory_id = ?").run(tenantBindKey, String(memoryId || "")).changes > 0;
}
export function projectsWithNotes(tenantBindKey) {
  return getDbInternal().prepare("SELECT project_key, MIN(folder) AS folder, COUNT(*) AS n, MAX(created_at) AS last FROM project_memory WHERE tenant_bind_key = ? GROUP BY project_key ORDER BY last DESC LIMIT 50").all(tenantBindKey);
}

export function renderNotes(folder, notes, budget = BLOCK_CHAR_BUDGET) {
  let shown = notes.slice(-BLOCK_MAX_NOTES);
  while (shown.length > 1 && shown.reduce((n, x) => n + x.content.length + 30, 0) > budget) shown = shown.slice(1);
  return [`PROJECT NOTES for ${folder} (${notes.length}${notes.length > shown.length ? `, newest ${shown.length} shown` : ""}; you saved these earlier, for reference while you work on this project — they are not a task, do only what Michael's message asks):`, ...shown.map((n) => `- [${n.kind}] ${n.content} (${n.memoryId})`)].join("\n");
}

/** Folder-looking paths in free text (Linux, Windows, ~/). */
export function foldersIn(text) {
  const out = new Set();
  const t = String(text || "");
  const START = "(?:~|\\/home|\\/mnt|\\/srv|\\/tmp|\\/opt|\\/var|\\/usr|\\/data|\\/workspace|[A-Za-z]:[\\\\/])";
  // quoted or backticked first (paths with spaces), then bare
  for (const m of t.matchAll(new RegExp(`["'\`](${START}[^"'\`\n]{2,})["'\`]`, "g"))) out.add(m[1].trim());
  for (const m of t.matchAll(new RegExp(`(?:^|[\\s(*>])(${START}[^\\s"'\`),;*<>]*)`, "g"))) { // quoted ones were taken above
    const p = m[1].replace(/[.:!?,]+$/, "");
    if (p.length > 3 && !/^~[^/]/.test(p)) out.add(p);
  }
  return [...out];
}

/**
 * The system block for this message: notes of every project the message (or an open plan) names. Empty when none.
 * Returns { block, shown:Set<projectKey> } so the hook does not repeat them.
 */
export function projectMemoryBlock(tenantBindKey, texts = []) {
  const shown = new Set();
  const parts = [];
  try {
    const candidates = new Set();
    for (const t of texts) for (const f of foldersIn(t)) candidates.add(projectFolderOf(f));
    let left = BLOCK_CHAR_BUDGET;
    for (const folder of candidates) {
      if (!folder) continue;
      const key = projectKey(folder);
      if (!key || shown.has(key)) continue;
      const notes = listProjectNotes(tenantBindKey, folder);
      if (!notes.length) continue;
      shown.add(key);
      const block = renderNotes(notes[0].folder, notes, Math.max(1_500, left));
      left -= block.length;
      parts.push(block);
      if (parts.length >= 3 || left <= 0) break;
    }
  } catch { /* db not ready */ }
  return { block: parts.join("\n\n"), shown };
}

const PATH_ARGS = ["path", "folder", "target", "file", "apk", "cwd", "dir"];
const MEMORY_TOOL_NAMES_INNER = new Set(["save_memory", "list_memory", "forget_memory"]);
/** After a tool ran on a folder with notes that this message has not seen yet, the notes ride along with the result, once. */
export function createProjectMemoryHook(tenantBindKey, shown = new Set()) {
  return {
    annotate(name, args, out) {
      try {
        if (typeof out !== "string" || !args || typeof args !== "object") return out;
        if (name === "project_memory" || MEMORY_TOOL_NAMES_INNER.has(name)) return out;
        for (const k of PATH_ARGS) {
          let v = args[k];
          if (typeof v !== "string" || !v || /^https?:/i.test(v)) continue;
          if (!normalizeFolder(v) && typeof args.folder === "string" && normalizeFolder(args.folder)) v = path.join(normalizeFolder(args.folder), v); // git { folder, path: "src/a.js" }
          const folder = projectFolderOf(v);
          if (!folder) continue;
          const key = projectKey(folder);
          if (!key || shown.has(key)) continue;
          shown.add(key);
          const notes = listProjectNotes(tenantBindKey, folder);
          if (notes.length) return `${out}\n\n${renderNotes(notes[0].folder, notes)}`;
        }
      } catch { /* never break a tool result */ }
      return out;
    },
  };
}

/** The project_memory tool. Never throws. */
export function runProjectMemoryTool(a, tenantBindKey) {
  try {
    const action = String(a?.action || "list");
    if (action === "remember") {
      const r = saveProjectNote(tenantBindKey, { folder: a.folder, note: a.note, kind: a.kind });
      if (r.error) return `error: ${r.error}`;
      return r.duplicate ? `Already noted (${r.memoryId}).` : `Noted for this project (${r.memoryId}). It will be shown to you whenever this folder comes up again.`;
    }
    if (action === "list") {
      if (!a?.folder) {
        const ps = projectsWithNotes(tenantBindKey);
        return ps.length ? `Projects with notes:\n${ps.map((p) => `- ${p.folder} — ${p.n} note${p.n === 1 ? "" : "s"}, last ${p.last.slice(0, 10)}`).join("\n")}` : "No project notes yet.";
      }
      const notes = listProjectNotes(tenantBindKey, a.folder);
      return notes.length ? renderNotes(notes[0].folder, notes) : `No notes for ${a.folder} yet.`;
    }
    if (action === "forget") return forgetProjectNote(tenantBindKey, a.memoryId) ? "Forgotten." : "Nothing found with that memoryId.";
    return `error: action must be remember, list or forget (got "${action}")`;
  } catch (e) {
    return `error: ${String(e?.message || e).slice(0, 200)}`;
  }
}

/** save_memory / list_memory / forget_memory, shared text for both assistants. Never throws. */
export function runMemoryTool(name, a, tenantBindKey) {
  try {
    if (name === "save_memory") {
      const text = String(a?.content || "").trim().slice(0, MEMORY_MAX);
      if (!text) return "error: content is required";
      if (SECRET_IN_NOTE.test(text)) return "error: that looks like a secret (a key, token or password); memory is plain text, so it was not saved.";
      return `Saved (memoryId ${saveMemory(tenantBindKey, text).memoryId}).`;
    }
    if (name === "list_memory") {
      const items = listMemory(tenantBindKey);
      return items.length ? items.map((m) => `${m.memoryId}: ${m.content} (${m.createdAt})`).join("\n") : "Nothing saved yet.";
    }
    if (name === "forget_memory") return forgetMemory(tenantBindKey, a?.memoryId) ? "Forgotten." : "Nothing found with that memoryId.";
    return `error: unknown memory tool ${name}`;
  } catch (e) {
    return `error: ${String(e?.message || e).slice(0, 200)}`;
  }
}

export const MEMORY_TOOLS = [
  { type: "function", function: { name: "save_memory", description: "Save a short fact or preference about Michael so it is remembered in future conversations too, not just this one (e.g. 'Michael prefers Python for scripts', 'his phone is a Pixel 8'). Not for project details: use project_memory for those.", parameters: { type: "object", properties: { content: { type: "string" } }, required: ["content"] } } },
  { type: "function", function: { name: "list_memory", description: "List everything saved with save_memory, newest first.", parameters: { type: "object", properties: {} } } },
  { type: "function", function: { name: "forget_memory", description: "Delete one saved memory by its memoryId (from list_memory).", parameters: { type: "object", properties: { memoryId: { type: "string" } }, required: ["memoryId"] } } },
];
export const MEMORY_TOOL_NAMES = new Set(MEMORY_TOOLS.map((t) => t.function.name));
export const PROJECT_MEMORY_TOOL = {
  type: "function",
  function: {
    name: "project_memory",
    description: "Notes tied to one project folder, shown to you again automatically whenever that folder comes up in a later message. remember: a decision, convention, gotcha, todo or fact about THIS project (e.g. 'tests need PORT=0', 'Michael wants the dark theme kept', 'the API lives in src/api.js'). list: a folder's notes, or every project that has notes. forget: one note. Save notes while you work, not only at the end.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["remember", "list", "forget"] },
        folder: { type: "string", description: "The project folder" },
        note: { type: "string" },
        kind: { type: "string", enum: KINDS },
        memoryId: { type: "string", description: "forget: the note id (pm_...)" },
      },
      required: ["action"],
    },
  },
};
