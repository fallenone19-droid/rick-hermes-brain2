/**
 * Everyday code tools (Michael, 2026-12-22, item 6 of the missing tools). Shared by Rick and Morty.
 *
 *   search_code     grep across a project (ripgrep when installed, grep otherwise): pattern, folder, optional file glob,
 *                   literal by default. Skips node_modules/.git/build output and secret files. Capped output.
 *   list_files      the shape of a project: folders and files with sizes, a few levels deep, heavy folders summarised.
 *   git             status | diff | log | show | revert_file | revert_commit on a project. Read-only except the two
 *                   reverts, which never rewrite history (revert_file restores a file from HEAD after a backup copy;
 *                   revert_commit makes a new commit that undoes one). No push, no reset, no force.
 *   lint            whatever checker the project has: eslint (its own copy), tsc --noEmit (its own copy), python
 *                   byte-compile (+ pyflakes when installed), go vet, cargo check. Reports the first problems.
 *   add_dependency  npm or pip: looks the package up (registry metadata), checks the license against Michael's rule
 *                   (MIT/Apache-2.0/BSD/ISC/Zlib/Unlicense/CC0/0BSD; MPL-2.0 only unmodified; GPL/LGPL/AGPL/non-commercial/
 *                   source-available/unknown refused), then installs it in the project. Refused licenses are never installed.
 *   replaceOnce     the heart of edit_file: exact single match, or a whitespace-tolerant match with a clear report.
 *
 * Path resolution and secret checks come from the caller (Rick's resolveToolPath/secretPathReason, Morty's linuxPath).
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { classifyLicense } from "./license-check.js";

const OUT_CAP = 14_000;
export const SKIP_DIRS = new Set(["node_modules", ".git", ".hg", ".svn", "dist", "build", ".next", ".nuxt", ".svelte-kit", "out", "coverage", ".gradle", ".idea", ".vscode", "__pycache__", ".pytest_cache", ".mypy_cache", ".venv", "venv", "target", ".cache", ".turbo", ".parcel-cache", "vendor"]);
const SECRET_NAME_RE = /(^|\/)(\.env(\..*)?|hermes\.env|.*\.pem|.*\.key|.*\.p12|.*\.pfx|id_(rsa|ed25519|ecdsa|dsa)(\.pub)?|.*credentials.*|.*secrets?(\.|$).*|\.npmrc|\.netrc|\.pypirc|hosts\.yml|.*token.*\.(json|txt|yml|yaml))$/i;
const SECRET_DIR_RE = /(^|\/)(\.ssh|\.gnupg|\.aws|\.azure|\.config\/gh|\.docker|\.kube|\.hermes|hermes)(\/|$)/i;
export const isSecretName = (p) => { const q = String(p).replace(/\\/g, "/"); return SECRET_NAME_RE.test(q) || SECRET_DIR_RE.test(q); };
/** git pathspecs that keep secret files out of diff/show/log output. */
const GIT_SECRET_EXCLUDES = [":(exclude,glob)**/.env", ":(exclude,glob)**/.env.*", ":(exclude,glob)**/hermes.env", ":(exclude,glob)**/*.pem", ":(exclude,glob)**/*.key", ":(exclude,glob)**/*credentials*", ":(exclude,glob)**/*secret*", ":(exclude,glob)**/.npmrc", ":(exclude,glob)**/.netrc", ":(exclude,glob)**/id_rsa*", ":(exclude,glob)**/id_ed25519*"];
/** Values that look like keys or tokens are blanked in text that goes to the model (a light net under the file-name rule). */
const SECRET_VALUE_RE = /\b(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[abp]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)/g;
const KEYVAL_RE = /^(\s*[+-]?\s*(?:export\s+)?[A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)S?\s*[=:]\s*)(["']?)([^\s"']{8,})(\2)/gim;
export const blankSecrets = (t) => String(t).replace(SECRET_VALUE_RE, "[secret blanked]").replace(KEYVAL_RE, "$1$2[secret blanked]$4");

const run = (cmd, args, opts = {}) =>
  new Promise((resolve) => {
    execFile(cmd, args, { maxBuffer: 24 * 1024 * 1024, timeout: opts.timeout || 60_000, cwd: opts.cwd, env: { ...process.env, ...(opts.env || {}) }, windowsHide: true }, (err, stdout, stderr) =>
      resolve({ code: err ? (typeof err.code === "number" ? err.code : err.killed ? 124 : 1) : 0, stdout: String(stdout || ""), stderr: String(stderr || ""), err }));
  });
const which = (bin) => (process.env.PATH || "").split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, bin)));
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const clip = (s, n = OUT_CAP) => (s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters cut)` : s);

/* ------------------------------------------------------------ replaceOnce */

const normWs = (s) => s.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();

/**
 * Replaces oldText with newText exactly once. Exact match first; if that fails, a whitespace-tolerant match (same text, any
 * indentation/spacing) is accepted when it is unique. Returns { text } or { error }.
 */
export function replaceOnce(beforeRaw, oldTextRaw, newTextRaw) {
  if (!oldTextRaw) return { error: "old_text is empty" };
  // Windows line endings: match and edit on \n, put \r\n back at the end so the file keeps its own endings
  const crlf = /\r\n/.test(beforeRaw);
  const before = crlf ? beforeRaw.replace(/\r\n/g, "\n") : beforeRaw;
  const oldText = oldTextRaw.replace(/\r\n/g, "\n");
  const newText = newTextRaw.replace(/\r\n/g, "\n");
  const finish = (r) => (crlf && r.text != null ? { ...r, text: r.text.replace(/\n/g, "\r\n") } : r);
  return finish(replaceOnceLf(before, oldText, newText));
}
function replaceOnceLf(before, oldText, newText) {
  const exact = before.split(oldText).length - 1;
  if (exact === 1) return { text: before.replace(oldText, () => newText), how: "exact" };
  if (exact > 1) return { error: `old_text occurs ${exact} times. Include more of the surrounding lines so it matches one place only.` };
  // whitespace-tolerant: find lines whose normalised form equals the normalised old_text
  const want = normWs(oldText);
  const lines = before.split("\n");
  const wantLines = oldText.replace(/^(\s*\n)+/, "").replace(/(\n\s*)+$/, "").split("\n").length;
  const hits = [];
  for (let i = 0; i + wantLines <= lines.length; i++) {
    if (normWs(lines.slice(i, i + wantLines).join("\n")) === want) hits.push(i);
  }
  if (hits.length === 1) {
    const i = hits[0];
    // re-indent new_text the way the file is indented: each indentation the model used in old_text is mapped to the
    // indentation the matching file line really has, so a 2-space guess lands on a 4-space file correctly
    const indentOf = (l) => /^[ \t]*/.exec(l)[0];
    const map = new Map();
    // only blank LINES are dropped at the ends; the first line's own indentation must survive for the map
    oldText.replace(/^(\s*\n)+/, "").replace(/(\n\s*)+$/, "").split("\n").forEach((l, k) => { if (l.trim() && !map.has(indentOf(l))) map.set(indentOf(l), indentOf(lines[i + k])); });
    // an indentation the model never used in old_text (a deeper new block) is scaled: model unit -> file unit
    const width = (ind) => ind.replace(/\t/g, "    ").length;
    const pairs = [...map.entries()].map(([m, f]) => [width(m), f]).sort((a, b) => a[0] - b[0]);
    const base = pairs[0] || [0, ""];
    const next = pairs.find((pr) => pr[0] > base[0]);
    const unitModel = next ? next[0] - base[0] : 0;
    const unitFile = next ? width(next[1]) - width(base[1]) : 0;
    const fileChar = /\t/.test(base[1] + (next?.[1] || "")) ? "\t" : " ";
    const fileTab = fileChar === "\t";
    const guess = (ind) => {
      if (map.has(ind)) return map.get(ind);
      if (!next || unitModel <= 0) return base[1] + ind;
      const levels = Math.round((width(ind) - base[0]) / unitModel);
      const w = Math.max(0, width(base[1]) + levels * unitFile);
      return fileTab ? "\t".repeat(Math.round(w / 4)) : " ".repeat(w);
    };
    const replacement = newText === "" ? [] : newText.replace(/\n$/, "").split("\n").map((l) => (l.trim() ? guess(indentOf(l)) + l.trimStart() : l));
    const text = [...lines.slice(0, i), ...replacement, ...lines.slice(i + wantLines)].join("\n");
    return { text, how: "whitespace-tolerant" };
  }
  if (hits.length > 1) return { error: `old_text matches ${hits.length} places when spacing is ignored. Include more of the surrounding lines.` };
  // help the model: show the closest line
  const first = oldText.trim().split("\n")[0].trim();
  const probes = [first.slice(0, 40), ...(first.match(/[A-Za-z_][\w.]{3,}/g) || []).slice(0, 3)];
  const near = lines.findIndex((l) => probes.some((pr) => pr && l.includes(pr)));
  return { error: `old_text was not found. Read the file again and copy the text exactly, including spaces and line breaks.${near >= 0 ? ` The nearest line is ${near + 1}: ${lines[near].trim().slice(0, 160)}` : ""}` };
}

/* ------------------------------------------------------------ search_code */

export async function searchCode({ pattern, folder, glob, regex = false, maxResults = 200, caseSensitive = false }) {
  if (!pattern) return "error: pattern is required";
  if (!isDir(folder)) return `error: folder not found: ${folder}`;
  const skips = [...SKIP_DIRS];
  let r;
  if (which("rg")) {
    const args = ["--line-number", "--no-heading", "--color", "never", "--max-count", "50", "--max-columns", "300", "--max-filesize", "2M", "-m", "50"];
    if (!regex) args.push("--fixed-strings");
    if (!caseSensitive) args.push("--ignore-case");
    for (const d of skips) args.push("--glob", `!${d}`);
    args.push("--glob", "!*.min.js", "--glob", "!*.map", "--glob", "!*.lock", "--glob", "!package-lock.json");
    if (glob) args.push("--glob", glob);
    args.push("--", pattern, ".");
    r = await run("rg", args, { cwd: folder });
    if (r.code === 2 && /regex parse error|error parsing/i.test(r.stderr)) return `error: bad regex: ${r.stderr.split("\n").slice(0, 3).join(" ").slice(0, 300)}`;
  } else {
    // GNU grep: --include matches file NAMES only, so a glob with a folder part is split into folder filter + name glob
    const args = ["-rn", "-I", "--color=never", regex ? "-E" : "-F"];
    if (!caseSensitive) args.push("-i");
    for (const d of skips) args.push(`--exclude-dir=${d}`);
    args.push("--exclude-dir=.?*", "--exclude=*.min.js", "--exclude=*.map", "--exclude=*.lock", "--exclude=package-lock.json");
    let root = ".";
    let nameGlob = glob || "";
    if (nameGlob.includes("/")) {
      const parts = nameGlob.split("/");
      nameGlob = parts.pop();
      const dirParts = parts.filter((x) => x && x !== "**" && !/[*?]/.test(x));
      if (dirParts.length && isDir(path.join(folder, ...dirParts))) root = dirParts.join("/");
    }
    if (nameGlob) args.push(`--include=${nameGlob}`);
    args.push("--", pattern, root);
    r = await run("grep", args, { cwd: folder });
    if (r.code === 2 && /unmatched|invalid|unknown|regex|repetition|range/i.test(r.stderr) && !/permission denied/i.test(r.stderr)) return `error: bad regex: ${r.stderr.split("\n").slice(0, 3).join(" ").slice(0, 300)}`;
  }
  if (r.code === 124) return "error: the search timed out (60 s); narrow the folder or the glob.";
  const unreadable = r.code === 2 ? (r.stderr.match(/permission denied/gi) || []).length : 0;
  const lines = r.stdout.split("\n").filter(Boolean).filter((l) => !isSecretName(l.split(":")[0] || "")).map(blankSecrets);
  if (!lines.length) return `No matches for ${regex ? "regex " : ""}"${pattern}" under ${folder}${glob ? ` (files ${glob})` : ""}.${unreadable ? ` ${unreadable} unreadable place${unreadable === 1 ? "" : "s"} skipped.` : ""}`;
  const shown = lines.slice(0, maxResults).map((l) => l.replace(/^\.\//, "")).map((l) => (l.length > 320 ? `${l.slice(0, 320)}…` : l));
  return clip(`${lines.length} match${lines.length === 1 ? "" : "es"}${lines.length > maxResults ? ` (showing ${maxResults})` : ""} under ${folder}${unreadable ? ` (${unreadable} unreadable place${unreadable === 1 ? "" : "s"} skipped)` : ""}:\n${shown.join("\n")}`);
}

/* ------------------------------------------------------------- list_files */

const fmtSize = (n) => (n < 1024 ? `${n}B` : n < 1024 * 1024 ? `${Math.round(n / 1024)}K` : `${(n / 1024 / 1024).toFixed(1)}M`);

export function listFiles({ folder, depth = 3, maxEntries = 400 }) {
  if (!isDir(folder)) return `error: folder not found: ${folder}`;
  const out = [];
  let count = 0;
  let cut = false;
  const walk = (dir, level, prefix) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1));
    for (const e of entries) {
      if (count >= maxEntries) { cut = true; return; }
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || e.name.startsWith(".") && e.name !== ".github") {
          let n = 0; try { n = fs.readdirSync(p).length; } catch { /* unreadable */ }
          out.push(`${prefix}${e.name}/ (${n} entries, not listed)`); count++; continue;
        }
        out.push(`${prefix}${e.name}/`); count++;
        if (level < depth) walk(p, level + 1, `${prefix}  `);
        else { let n = 0; try { n = fs.readdirSync(p).length; } catch { /* unreadable */ } if (n) out.push(`${prefix}  … ${n} entries deeper`); }
      } else {
        let size = 0; try { size = fs.statSync(p).size; } catch { /* gone */ }
        out.push(`${prefix}${e.name}${isSecretName(path.join(dir, e.name)) ? "  (secrets: not readable by tools)" : `  ${fmtSize(size)}`}`); count++;
      }
    }
  };
  walk(folder, 1, "");
  return clip(`${folder}/\n${out.join("\n")}${cut ? `\n… stopped at ${maxEntries} entries; list a sub-folder for more.` : ""}`);
}

/* -------------------------------------------------------------------- git */

async function gitTop(folder) {
  if (!isDir(folder)) return { error: `error: folder not found: ${folder}` };
  const r = await run("git", ["-C", folder, "rev-parse", "--show-toplevel"]);
  if (r.code !== 0) return { error: `error: ${folder} is not inside a git repository (run_shell "git init" there first if you want history).` };
  return { top: r.stdout.trim() };
}
const safeRel = (top, folder, p) => {
  const abs = path.resolve(folder, p);
  if (abs !== top && !abs.startsWith(top + path.sep)) return null;
  return path.relative(top, abs) || ".";
};

export async function gitTool({ action, folder, path: file, sha, count = 15, staged = false, backup, author = "Rick (live chat)", email = "rick-chat@local" }) {
  const t = await gitTop(folder);
  if (t.error) return t.error;
  const { top } = t;
  const g = (args, opts) => run("git", ["-C", top, ...args], opts);
  const show = (r) => (r.code === 0 ? clip(blankSecrets(r.stdout.trim() || "(nothing)")) : `error: ${(r.stderr || r.stdout).trim().slice(0, 1500)}`);
  if (file && isSecretName(file)) return `BLOCKED: ${file} is a secrets file; its contents must not be sent to the model, so git will not show it.`;
  switch (String(action || "status")) {
    case "status": {
      const s = await g(["status", "--short", "--branch"]);
      const last = await g(["log", "-1", "--format=%h %s (%cr)"]);
      return show(s) + (last.code === 0 && last.stdout.trim() ? `\nlast commit: ${last.stdout.trim()}` : "\nno commits yet");
    }
    case "diff": {
      const args = ["diff", "--stat", "-p", "--no-color"];
      if (staged) args.splice(1, 0, "--cached");
      if (sha) args.splice(1, 0, sha);
      if (file) { const rel = safeRel(top, folder, file); if (!rel) return "error: path is outside the repository"; args.push("--", rel); } else args.push("--", ".", ...GIT_SECRET_EXCLUDES);
      const r = await g(args);
      if (r.code === 0 && !r.stdout.trim()) return staged ? "Nothing staged." : sha ? `No difference against ${sha}.` : "No uncommitted changes (working tree matches HEAD; secret files are never shown).";
      return show(r);
    }
    case "log": {
      const n = Math.max(1, Math.min(100, Number(count) || 15));
      const args = ["log", `-${n}`, "--format=%h  %cr  %an  %s", "--no-color"];
      if (file) { const rel = safeRel(top, folder, file); if (!rel) return "error: path is outside the repository"; args.push("--", rel); }
      return show(await g(args));
    }
    case "show": {
      if (!sha || !/^[0-9a-f]{4,40}$|^HEAD(~\d+)?$/i.test(sha)) return "error: show needs a commit sha (from git log) or HEAD~n";
      return show(await g(["show", "--stat", "-p", "--no-color", sha, "--", ".", ...GIT_SECRET_EXCLUDES]));
    }
    case "revert_file": {
      if (!file) return "error: revert_file needs path";
      const rel = safeRel(top, folder, file); if (!rel || rel === ".") return "error: path must be a file inside the repository";
      const abs = path.join(top, rel);
      const kind = await g(["cat-file", "-t", `HEAD:${rel.split(path.sep).join("/")}`]);
      if (kind.code !== 0) return `error: ${rel} is not in the last commit (it is new), so there is nothing to restore it to. Delete it with run_shell if that is what you want.`;
      if (kind.stdout.trim() !== "blob") return `error: ${rel} is a folder; revert_file restores one file at a time. Name the files.`;
      if (typeof backup === "function") { try { await backup([abs]); } catch { /* best effort */ } }
      const r = await g(["checkout", "HEAD", "--", rel]);
      return r.code === 0 ? `Restored ${rel} to the last commit's version (your uncommitted edits to it are gone${typeof backup === "function" ? "; a backup copy was kept" : ""}).` : show(r);
    }
    case "revert_commit": {
      if (!sha || !/^[0-9a-f]{4,40}$/i.test(sha)) return "error: revert_commit needs a commit sha from git log";
      const dirty = await g(["status", "--porcelain", "--untracked-files=no"]);
      if (dirty.stdout.trim()) return "error: there are uncommitted changes; commit them first (write_file commits automatically) or revert_file them, then revert the commit.";
      const r = await g(["-c", `user.name=${author}`, "-c", `user.email=${email}`, "revert", "--no-edit", sha]);
      if (r.code !== 0) { await g(["revert", "--abort"]); return `error: could not revert ${sha} cleanly: ${(r.stderr || r.stdout).trim().slice(0, 800)}`; }
      const last = await g(["log", "-1", "--format=%h %s"]);
      return `Reverted ${sha} with a new commit: ${last.stdout.trim()} (history was not rewritten).`;
    }
    default:
      return `error: action must be status, diff, log, show, revert_file or revert_commit (got "${action}")`;
  }
}

/* ------------------------------------------------------------------- lint */

function localBin(folder, name) {
  let dir = folder;
  for (let i = 0; i < 6; i++) {
    const p = path.join(dir, "node_modules", ".bin", name);
    if (fs.existsSync(p)) return p;
    const up = path.dirname(dir); if (up === dir) break; dir = up;
  }
  return null;
}
const hasFile = (folder, ...names) => names.some((n) => fs.existsSync(path.join(folder, n)));
const hasExt = (folder, exts, depth = 3) => {
  const walk = (dir, level) => {
    let entries = []; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
    for (const e of entries) {
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith(".") && level < depth && walk(path.join(dir, e.name), level + 1)) return true; }
      else if (exts.includes(path.extname(e.name))) return true;
    }
    return false;
  };
  return walk(folder, 1);
};

export async function lint({ folder }) {
  if (!isDir(folder)) return `error: folder not found: ${folder}`;
  const parts = [];
  const eslint = localBin(folder, "eslint");
  const hasEslintConfig = hasFile(folder, "eslint.config.js", "eslint.config.mjs", "eslint.config.cjs", ".eslintrc", ".eslintrc.js", ".eslintrc.cjs", ".eslintrc.json", ".eslintrc.yml");
  if (eslint && hasEslintConfig) {
    const r = await run(eslint, [".", "--no-color", "--max-warnings", "999999"], { cwd: folder, timeout: 180_000 });
    const probs = /(\d+) problems? \((\d+) errors?, (\d+) warnings?\)/.exec(r.stdout);
    parts.push(r.code === 0 ? `eslint: clean${probs ? ` (${probs[3]} warnings)` : ""}` : `eslint: ${probs ? `${probs[2]} errors, ${probs[3]} warnings` : "problems"}\n${clip(r.stdout.trim() || r.stderr.trim(), 5000)}`);
  }
  const tsc = localBin(folder, "tsc");
  if (tsc && hasFile(folder, "tsconfig.json")) {
    const r = await run(tsc, ["--noEmit", "--pretty", "false", "-p", folder], { cwd: folder, timeout: 300_000 });
    const n = (r.stdout.match(/error TS\d+/g) || []).length;
    parts.push(r.code === 0 ? "tsc: no type errors" : `tsc: ${n} error${n === 1 ? "" : "s"}\n${clip(r.stdout.trim(), 5000)}`);
  }
  if (!parts.length && hasExt(folder, [".js", ".mjs", ".cjs"])) {
    // no eslint: at least make sure every JS file parses
    const files = [];
    const walk = (dir, level) => { let es = []; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } for (const e of es) { if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith(".") && level < 5) walk(path.join(dir, e.name), level + 1); } else if (/\.(m|c)?js$/.test(e.name) && files.length < 200) files.push(path.join(dir, e.name)); } };
    walk(folder, 1);
    const bad = [];
    for (const f of files) { const r = await run(process.execPath, ["--check", f], { timeout: 20_000 }); if (r.code !== 0) bad.push(`${path.relative(folder, f)}: ${r.stderr.split("\n").find((l) => /SyntaxError|Error/.test(l)) || r.stderr.split("\n")[0]}`); }
    parts.push(bad.length ? `node --check: ${bad.length} file${bad.length === 1 ? "" : "s"} with syntax errors\n${bad.join("\n")}` : `node --check: ${files.length} JS files parse (no eslint config in this project)`);
  }
  if (hasExt(folder, [".py"])) {
    const r = await run("python3", ["-I", "-m", "compileall", "-q", "-x", "/(\\.venv|venv|node_modules|__pycache__|\\.git)(/|$)", folder], { timeout: 120_000 });
    parts.push(r.code === 0 ? "python: all files compile" : `python compile errors:\n${clip((r.stdout + r.stderr).trim(), 4000)}`);
    const pf = await run("python3", ["-m", "pyflakes", folder], { timeout: 120_000 });
    if (!/No module named/.test(pf.stderr)) parts.push(pf.code === 0 && !pf.stdout.trim() ? "pyflakes: clean" : `pyflakes:\n${clip(pf.stdout.trim(), 4000)}`);
  }
  if (hasFile(folder, "go.mod") && which("go")) { const r = await run("go", ["vet", "./..."], { cwd: folder, timeout: 180_000 }); parts.push(r.code === 0 ? "go vet: clean" : `go vet:\n${clip(r.stderr.trim(), 4000)}`); }
  if (hasFile(folder, "Cargo.toml") && which("cargo")) { const r = await run("cargo", ["check", "--quiet", "--message-format", "short"], { cwd: folder, timeout: 300_000 }); parts.push(r.code === 0 ? "cargo check: clean" : `cargo check:\n${clip(r.stderr.trim(), 4000)}`); }
  if (!parts.length) return `No checker found for ${folder} (no eslint/tsconfig/JS/python/go/rust). run_tests is still available.`;
  return parts.join("\n\n");
}

/* --------------------------------------------------------- add_dependency */

const NPM_NAME_RE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;
const PIP_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const VERSION_RE = /^[\w.^~>=<*\-+ ]{0,40}$/;

export async function lookupNpm(name, fetchImpl = fetch) {
  const res = await fetchImpl(`https://registry.npmjs.org/${encodeURIComponent(name).replace("%40", "@")}/latest`, { signal: AbortSignal.timeout(15_000), headers: { accept: "application/json" } });
  if (res.status === 404) return { error: `npm has no package named ${name}` };
  if (!res.ok) return { error: `npm registry answered ${res.status}` };
  const j = await res.json();
  const lic = typeof j.license === "string" ? j.license : j.license?.type || (Array.isArray(j.licenses) ? j.licenses.map((l) => l?.type || l).join(" OR ") : "");
  return { name: j.name, version: j.version, license: lic || "", description: String(j.description || "").slice(0, 160), deprecated: j.deprecated ? String(j.deprecated).slice(0, 200) : "" };
}
export async function lookupPip(name, fetchImpl = fetch) {
  const res = await fetchImpl(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, { signal: AbortSignal.timeout(15_000), headers: { accept: "application/json" } });
  if (res.status === 404) return { error: `PyPI has no package named ${name}` };
  if (!res.ok) return { error: `PyPI answered ${res.status}` };
  const j = await res.json();
  const info = j.info || {};
  const classifiers = (info.classifiers || []).filter((c) => c.startsWith("License ::")).map((c) => c.split("::").pop().trim());
  const cands = [...classifiers, info.license].filter((x) => x && String(x).length < 80);
  return { name: info.name, version: info.version, license: info.license_expression || cands.join(" / ") || "", licenseExpression: info.license_expression || "", licenseCandidates: cands, description: String(info.summary || "").slice(0, 160) };
}

/** Looks a package up and decides. Returns { ok, verdict, info, reason }. */
export async function checkDependency({ name, manager = "npm" }, fetchImpl = fetch) {
  if (manager === "npm" && !NPM_NAME_RE.test(name)) return { ok: false, reason: `"${name}" is not a valid npm package name` };
  if (manager === "pip" && !PIP_NAME_RE.test(name)) return { ok: false, reason: `"${name}" is not a valid pip package name` };
  let info;
  try { info = manager === "pip" ? await lookupPip(name, fetchImpl) : await lookupNpm(name, fetchImpl); } catch (e) { return { ok: false, reason: `could not reach the ${manager === "pip" ? "PyPI" : "npm"} registry: ${String(e?.message || e).slice(0, 120)}` }; }
  if (info.error) return { ok: false, reason: info.error };
  // for pip, take the best candidate (a classifier is often cleaner than the free-text license field)
  // PyPI: the SPDX license_expression is the authority when present; otherwise every classifier and the free-text field
  // must agree — the WORST verdict wins, so a stale "MIT" text field cannot greenlight a GPL classifier
  const verdict = manager === "pip"
    ? info.licenseExpression
      ? classifyLicense(info.licenseExpression)
      : info.licenseCandidates?.length
        ? info.licenseCandidates.map(classifyLicense).reduce((w, v) => (RANK[v] < RANK[w] ? v : w), "allowed")
        : "unknown"
    : classifyLicense(info.license);
  const ok = verdict === "allowed" || verdict === "allowed_unmodified";
  const reason = ok
    ? `${info.name}@${info.version} — license ${info.license || "?"} (${verdict === "allowed_unmodified" ? "allowed only unmodified: do not edit its files" : "allowed"})`
    : verdict === "disallowed"
      ? `${info.name}@${info.version} has license "${info.license}", which Michael's rule refuses (copyleft, non-commercial or source-available). Not installed. Pick an MIT/Apache/BSD alternative or write the piece yourself.`
      : `${info.name}@${info.version} has ${info.license ? `an unrecognised license "${info.license}"` : "no license declared"}. Michael's rule refuses unknown licenses, so it was not installed. Check the project page; if it is MIT/Apache/BSD under another spelling, tell Michael.`;
  return { ok, verdict, info, reason };
}
const RANK = { allowed: 3, allowed_unmodified: 2, unknown: 1, disallowed: 0 };

export async function addDependency({ name, version, folder, manager = "npm", dev = false }, { fetchImpl = fetch } = {}) {
  if (!name) return "error: name is required";
  if (!isDir(folder)) return `error: folder not found: ${folder}`;
  if (version && !VERSION_RE.test(version)) return "error: version looks wrong";
  if (version && manager === "pip" && /[\^~]/.test(version)) return "error: pip versions take ==1.2.3, >=1.2 or a plain 1.2.3 (no ^ or ~)";
  manager = String(manager || "npm").toLowerCase();
  if (manager !== "npm" && manager !== "pip") return `error: manager must be npm or pip (got "${manager}")`;
  const check = await checkDependency({ name, manager }, fetchImpl);
  if (!check.ok) return `NOT INSTALLED: ${check.reason}`;
  const { info } = check;
  if (manager === "npm") {
    if (!fs.existsSync(path.join(folder, "package.json"))) return `error: ${folder} has no package.json. Create it first (run_shell "npm init -y" there), then add the dependency.`;
    if (!which("npm")) return "error: npm is not installed on this PC";
    const spec = `${info.name}@${version || info.version}`;
    const r = await run("npm", ["install", dev ? "--save-dev" : "--save", "--no-fund", "--no-audit", "--loglevel", "error", spec], { cwd: folder, timeout: 300_000 });
    if (r.code !== 0) return `error: npm install ${spec} failed:\n${clip((r.stderr || r.stdout).trim(), 2500)}`;
    return `Installed ${spec}${dev ? " (devDependency)" : ""} in ${folder}. ${check.reason}.${info.deprecated ? ` WARNING: npm marks it deprecated: ${info.deprecated}` : ""}${info.description ? `\n${info.description}` : ""}`;
  }
  // pip: only into the project's own virtual environment, never the system python
  const venv = [".venv", "venv"].map((d) => path.join(folder, d)).find((d) => fs.existsSync(path.join(d, "bin", "python")));
  if (!venv) return `error: ${folder} has no virtual environment (.venv). Make one with run_shell "python3 -m venv .venv" there first; packages are never installed into the system Python.`;
  const spec = version ? `${info.name}${/^[<>=!~]/.test(version) ? version : `==${version}`}` : `${info.name}==${info.version}`;
  const r = await run(path.join(venv, "bin", "python"), ["-m", "pip", "install", "--quiet", "--disable-pip-version-check", spec], { cwd: folder, timeout: 300_000 });
  if (r.code !== 0) return `error: pip install ${spec} failed:\n${clip((r.stderr || r.stdout).trim(), 2500)}`;
  const req = path.join(folder, "requirements.txt");
  try { const cur = fs.existsSync(req) ? fs.readFileSync(req, "utf8") : ""; if (!new RegExp(`^${info.name}\\b`, "mi").test(cur)) fs.appendFileSync(req, `${cur && !cur.endsWith("\n") ? "\n" : ""}${spec}\n`); } catch { /* requirements.txt is a courtesy */ }
  return `Installed ${spec} into ${path.basename(venv)} and noted it in requirements.txt. ${check.reason}.${info.description ? `\n${info.description}` : ""}`;
}

/* --------------------------------------------------------- tool definitions */

export const SEARCH_CODE_TOOL = { type: "function", function: { name: "search_code", description: "Find text across a project: every matching line with file and line number (ripgrep). Literal text by default; set regex true for a pattern. Skips node_modules, build output and secret files. Use it before editing to find where something lives, and after to check nothing else uses the old name.", parameters: { type: "object", properties: { pattern: { type: "string" }, folder: { type: "string" }, glob: { type: "string", description: "Only files matching this, e.g. *.js or src/**/*.ts" }, regex: { type: "boolean" }, case_sensitive: { type: "boolean" } }, required: ["pattern", "folder"] } } };
export const LIST_FILES_TOOL = { type: "function", function: { name: "list_files", description: "The shape of a project: folders and files with sizes, a few levels deep (node_modules and the like are counted, not listed). Use it first on an unfamiliar folder instead of guessing file names.", parameters: { type: "object", properties: { folder: { type: "string" }, depth: { type: "integer", description: "Levels to show (default 3)" } }, required: ["folder"] } } };
export const EDIT_FILE_TOOL = { type: "function", function: { name: "edit_file", description: "Change part of a text file without writing the whole file again: replaces old_text with new_text, once. old_text must be copied exactly from the file (read_file first) and must match one place only; when spacing differs a whitespace-tolerant match is accepted. Use write_file for a new file or a full rewrite.", parameters: { type: "object", properties: { path: { type: "string" }, old_text: { type: "string" }, new_text: { type: "string" } }, required: ["path", "old_text", "new_text"] } } };
export const GIT_TOOL = { type: "function", function: { name: "git", description: "Git on a project folder: status, diff (uncommitted changes, optional path/staged/sha), log (recent commits, optional path), show (one commit), revert_file (restore one file to the last commit, after a backup), revert_commit (a new commit that undoes one; never rewrites history). No push, reset or force here.", parameters: { type: "object", properties: { action: { type: "string", enum: ["status", "diff", "log", "show", "revert_file", "revert_commit"] }, folder: { type: "string" }, path: { type: "string", description: "diff/log/revert_file: one file" }, sha: { type: "string", description: "show/revert_commit/diff: a commit" }, count: { type: "integer", description: "log: how many (default 15)" }, staged: { type: "boolean", description: "diff: staged changes instead" } }, required: ["action", "folder"] } } };
export const LINT_TOOL = { type: "function", function: { name: "lint", description: "Run the project's own checker and report problems: eslint and tsc --noEmit when the project has them, otherwise a syntax check of every JS file; python compile + pyflakes; go vet; cargo check. Run it after edits and before run_tests; fix what it reports.", parameters: { type: "object", properties: { folder: { type: "string" } }, required: ["folder"] } } };
export const ADD_DEPENDENCY_TOOL = { type: "function", function: { name: "add_dependency", description: "Add a package to a project the right way: looks it up on npm or PyPI, checks its license against Michael's rule (MIT/Apache-2.0/BSD/ISC/Zlib/Unlicense/CC0 allowed; GPL/LGPL/AGPL, non-commercial, source-available and unknown licenses refused), then installs it (npm install in the folder with package.json; pip only into the project's .venv). A refused license is reported, not installed: pick another package or write it yourself. Never install with run_shell.", parameters: { type: "object", properties: { name: { type: "string" }, folder: { type: "string" }, manager: { type: "string", enum: ["npm", "pip"] }, version: { type: "string" }, dev: { type: "boolean", description: "npm: devDependency" } }, required: ["name", "folder"] } } };
export const CODE_TOOLS = [SEARCH_CODE_TOOL, LIST_FILES_TOOL, GIT_TOOL, LINT_TOOL, ADD_DEPENDENCY_TOOL];
