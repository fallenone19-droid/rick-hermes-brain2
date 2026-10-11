/**
 * Stop .bak.<stamp> piles beside live files.
 * Keeps the newest copies per live file (default 2).
 * Deletes only stamped backups. Never deletes the live file.
 * Never prints file contents.
 *
 * Stamps written by this repo:
 *   yyyyMMddHHmmss
 *   2026-10-11T21-43-00-000Z
 *   2026-10-11T214300000Z
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const BAK_KEEP_DEFAULT = 2;

export const SKIP_DIR_NAMES = new Set([
  ".git",
  "node_modules",
  "backups",
  "rick-nightly-backup",
]);

export const STAMPED_BAK_NAME =
  /^(.+)\.bak\.(\d{14}|\d{4}-\d{2}-\d{2}T[\d-]+Z)$/;

/**
 * @param {string} stamp
 * @returns {string}
 */
export function stampSortKey(stamp) {
  const digits = String(stamp).replace(/\D/g, "");
  if (digits.length >= 17) return digits.slice(0, 17);
  return digits.padEnd(17, "0");
}

/**
 * @param {number | undefined | null} keep
 * @returns {number}
 */
export function normalizeBakKeep(keep) {
  if (keep == null || keep === "") return BAK_KEEP_DEFAULT;
  const n = Number(keep);
  if (!Number.isFinite(n) || n < 0) return BAK_KEEP_DEFAULT;
  return Math.floor(n);
}

/**
 * @param {string} rootReal
 * @param {string} fileReal
 */
function isInsideRoot(rootReal, fileReal) {
  const fold = (value) =>
    process.platform === "win32" ? value.toLowerCase() : value;
  const root = fold(rootReal);
  const file = fold(fileReal);
  if (file === root) return true;
  const prefix = root.endsWith(path.sep) ? root : root + path.sep;
  return file.startsWith(prefix);
}

/**
 * @param {string} target
 * @returns {string | null}
 */
function safeReal(target) {
  try {
    return fs.realpathSync(target);
  } catch {
    return null;
  }
}

/**
 * @param {{ dir: string, stem: string, name: string, absPath: string, bytes: number, key: string }[]} files
 * @param {number} keep
 */
export function planStampedBakDeletes(files, keep) {
  const groups = new Map();
  for (const file of files) {
    const id = file.dir + "\0" + file.stem;
    const list = groups.get(id);
    if (list) list.push(file);
    else groups.set(id, [file]);
  }
  const n = normalizeBakKeep(keep);
  const drop = [];
  const kept = [];
  for (const list of groups.values()) {
    list.sort((a, b) => {
      if (a.key < b.key) return 1;
      if (a.key > b.key) return -1;
      if (a.name < b.name) return 1;
      if (a.name > b.name) return -1;
      return 0;
    });
    kept.push(...list.slice(0, n));
    drop.push(...list.slice(n));
  }
  return { drop, kept };
}

/**
 * @param {string} dir
 * @param {string} rootReal
 * @param {object[]} out
 * @param {string | null} stemFilter
 * @param {boolean} recurse
 */
function collectDir(dir, rootReal, out, stemFilter, recurse) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (ent.isSymbolicLink()) continue;
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (!recurse) continue;
      if (SKIP_DIR_NAMES.has(ent.name.toLowerCase())) continue;
      collectDir(abs, rootReal, out, stemFilter, true);
      continue;
    }
    if (!ent.isFile()) continue;
    const match = STAMPED_BAK_NAME.exec(ent.name);
    if (!match) continue;
    const stem = match[1];
    if (stemFilter && stem !== stemFilter) continue;
    let st;
    try {
      st = fs.lstatSync(abs);
    } catch {
      continue;
    }
    if (!st.isFile() || st.isSymbolicLink()) continue;
    const real = safeReal(abs);
    if (!real || !isInsideRoot(rootReal, real)) continue;
    out.push({
      dir,
      stem,
      stamp: match[2],
      name: ent.name,
      absPath: abs,
      bytes: st.size,
      key: stampSortKey(match[2]),
    });
  }
}

/**
 * @param {object[]} drop
 * @param {object[]} kept
 * @param {{ dryRun?: boolean, protect?: string | null }} opts
 */
function applyPlan(drop, kept, opts) {
  const protectReal = opts.protect ? safeReal(opts.protect) : null;
  const saved = [];
  const dropping = [];
  for (const file of drop) {
    const real = safeReal(file.absPath);
    if (protectReal && real === protectReal) saved.push(file);
    else dropping.push(file);
  }
  let removed = 0;
  let bytes = 0;
  for (const file of dropping) {
    if (!opts.dryRun) {
      try {
        fs.unlinkSync(file.absPath);
      } catch {
        continue;
      }
    }
    removed += 1;
    bytes += file.bytes;
  }
  return {
    removed,
    kept: kept.length + saved.length,
    bytes,
  };
}

/**
 * @param {string[]} roots
 * @param {{ keep?: number, dryRun?: boolean, protect?: string | null }} [opts]
 */
export function pruneStampedBakRoots(roots, opts = {}) {
  const keep = normalizeBakKeep(opts.keep);
  const files = [];
  const seen = new Set();
  for (const root of roots) {
    if (!root) continue;
    let st;
    try {
      st = fs.lstatSync(root);
    } catch {
      continue;
    }
    if (!st.isDirectory() || st.isSymbolicLink()) continue;
    const rootReal = safeReal(root);
    if (!rootReal || seen.has(rootReal)) continue;
    seen.add(rootReal);
    collectDir(root, rootReal, files, null, true);
  }
  const plan = planStampedBakDeletes(files, keep);
  return applyPlan(plan.drop, plan.kept, opts);
}

/**
 * Trim stamped backups that sit beside one live file.
 * @param {string} livePath
 * @param {{ keep?: number, dryRun?: boolean, protect?: string | null }} [opts]
 */
export function pruneStampedBaksBeside(livePath, opts = {}) {
  const keep = normalizeBakKeep(opts.keep);
  const dir = path.dirname(livePath);
  const stem = path.basename(livePath);
  let st;
  try {
    st = fs.lstatSync(dir);
  } catch {
    return { removed: 0, kept: 0, bytes: 0 };
  }
  if (!st.isDirectory() || st.isSymbolicLink()) {
    return { removed: 0, kept: 0, bytes: 0 };
  }
  const rootReal = safeReal(dir);
  if (!rootReal) return { removed: 0, kept: 0, bytes: 0 };
  const files = [];
  collectDir(dir, rootReal, files, stem, false);
  const plan = planStampedBakDeletes(files, keep);
  return applyPlan(plan.drop, plan.kept, { ...opts, keep });
}

/**
 * @returns {string[]}
 */
export function defaultBakRoots(env = process.env) {
  const roots = [];
  if (env.HERMES_HOME) roots.push(env.HERMES_HOME);
  if (env.LOCALAPPDATA) {
    roots.push(path.join(env.LOCALAPPDATA, "hermes"));
    roots.push(path.join(env.LOCALAPPDATA, "Rick"));
  }
  if (env.RICK_WINDOWS_RUNTIME) roots.push(env.RICK_WINDOWS_RUNTIME);
  return roots;
}

function takeFlag(argv, flag) {
  const values = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === flag && argv[i + 1]) values.push(argv[++i]);
  }
  return values;
}

function runCli() {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes("--dry-run");
  const keepRaw = takeFlag(argv, "--keep")[0];
  const keep = normalizeBakKeep(keepRaw == null ? undefined : Number(keepRaw));
  const live = takeFlag(argv, "--live")[0] || "";
  const roots = takeFlag(argv, "--root");
  const chosen = live ? [] : roots.length ? roots : defaultBakRoots();
  let result = { removed: 0, kept: 0, bytes: 0 };
  if (live) {
    result = pruneStampedBaksBeside(live, { keep, dryRun });
  }
  if (chosen.length) {
    const walked = pruneStampedBakRoots(chosen, { keep, dryRun });
    result = {
      removed: result.removed + walked.removed,
      kept: result.kept + walked.kept,
      bytes: result.bytes + walked.bytes,
    };
  }
  process.stdout.write(
    `BAK_CLEANUP removed=${result.removed} kept=${result.kept} bytes=${result.bytes}\n`,
  );
  process.stdout.write(`BAK_KEEP=${keep}\n`);
  if (dryRun) process.stdout.write("BAK_CLEANUP_DRY_RUN=YES\n");
}

function invokedAsCli() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
}

if (invokedAsCli()) {
  try {
    runCli();
  } catch {
    process.stdout.write("BAK_CLEANUP removed=0 kept=0 bytes=0\n");
    process.stdout.write("BAK_CLEANUP_ERROR=FAIL\n");
    process.exitCode = 1;
  }
}
