/**
 * Nested regression/smoke isolation — prevent durable tracked-state pollution.
 *
 * Prefer env redirection (durable reports off, temp memory/research roots).
 * Snapshot/restore only for protected durable paths that legacy tests still touch.
 *
 * Worktree-aware: pre-dirty intentional outer edits are preserved; nested tests
 * must leave the protected fingerprint identical to the pre-test capture.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeRepoRelPath } from "./managed-state";

export const NESTED_TEST_STATE_POLLUTION = "NESTED_TEST_STATE_POLLUTION";
export const ISOLATION_RESTORE_FAILED = "ISOLATION_RESTORE_FAILED";
export const ISOLATION_ENV_MARKER = "RICK_NESTED_ISOLATION";

/** Exact repo-relative durable files nested tests must not leave mutated. */
export const PROTECTED_EXACT_REL_PATHS = [
  ".hermes/development/RICK_BUILD_ROADMAP.json",
  ".hermes/development/CURRENT_CHECKPOINT.json",
  ".hermes/development/SCORECARD.json",
  ".hermes/development/stage-runs.json",
  ".hermes/development/CURSOR_AUTOMATION_INSTRUCTIONS.md",
  ".hermes/development/AUTOMATION_STATE.json",
  ".hermes/development/PENDING_REVIEW.json",
  ".hermes/development/PENDING_APPROVAL.json",
  ".hermes/development/APPROVAL_AUDIT.jsonl",
  ".hermes/development/AUTO_APPROVAL_LEDGER.jsonl",
  ".hermes/development/DEVELOPMENT_OUTPUT.json",
  ".hermes/development/LAST_RUN.json",
  ".hermes/development/RUN_HISTORY.jsonl",
  ".hermes/development/resume-state.json",
  ".hermes/development/STAGE_RUNTIME.json",
  ".hermes/development/virtual-creator/CHARACTERS.json",
  ".hermes/development/virtual-creator/CONTENT_FACTORY.json",
  ".hermes/development/virtual-creator/CONSISTENCY_SYSTEM.json",
  "RICK_DEVELOPMENT_CHECKPOINT.md",
  ".hermes/memory/rick-progress.jsonl",
  "RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_REPORT.md",
  "RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_AUDIT.md",
  "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_REPORT.md",
  "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_AUDIT.md",
  "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_FINAL_AUDIT.md",
  "RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_REPORT.md",
  "RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_AUDIT.md",
  "RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_FINAL_AUDIT.md",
  ".hermes/development/WAKE_LEDGER.jsonl",
  ".hermes/development/LAST_WAKE.json",
  ".hermes/development/USAGE_EFFICIENCY.json",
  ".hermes/development/REPAIR_LEDGER.json",
  ".hermes/development/HUMAN_ESCALATION.json",
  ".hermes/development/SOAK_EVENTS.jsonl",
  ".hermes/development/SOAK_SUMMARY.json",
] as const;

/** Directory prefixes — every file underneath is protected. */
export const PROTECTED_DIR_PREFIXES = [
  ".hermes/development/stages/",
  ".hermes/development/reports/",
  ".hermes/development/reviews/",
  ".hermes/development/virtual-creator/",
] as const;

export type FingerprintEntry = {
  path: string;
  exists: boolean;
  hash: string | null;
};

export type StateFingerprint = {
  entries: FingerprintEntry[];
  digest: string;
  untracked: string[];
};

export type IsolationStatus =
  | "PASS"
  | typeof NESTED_TEST_STATE_POLLUTION
  | typeof ISOLATION_RESTORE_FAILED;

export type IsolationOptions = {
  cwd?: string;
  /** Extra exact protected paths (repo-relative). */
  extraProtectedPaths?: string[];
  /** When true, set review fixture env for in-process orchestrator tests. */
  fixtureReview?: boolean;
  /** Skip spawning env mutation (caller already sandboxed). */
  skipEnv?: boolean;
  /** Label for logs. */
  label?: string;
};

export type IsolationRunResult<T = unknown> = {
  ok: boolean;
  status: IsolationStatus;
  result?: T;
  error?: string;
  preFingerprint: StateFingerprint;
  postFingerprint: StateFingerprint;
  diffs: string[];
  tempRoots: string[];
  stdout?: string;
  stderr?: string;
  exitCode?: number;
};

function repoRel(cwd: string, absOrRel: string): string {
  const abs = path.isAbsolute(absOrRel) ? absOrRel : path.join(cwd, absOrRel);
  return normalizeRepoRelPath(path.relative(cwd, abs));
}

export function isProtectedRelPath(relPath: string): boolean {
  const p = normalizeRepoRelPath(relPath);
  if ((PROTECTED_EXACT_REL_PATHS as readonly string[]).includes(p)) return true;
  for (const prefix of PROTECTED_DIR_PREFIXES) {
    if (p.startsWith(prefix) && p.length > prefix.length) {
      if (p.includes("/../") || p.endsWith("/..")) return false;
      return true;
    }
  }
  // Root durable reports / audits that nested tests might rewrite
  if (/^RICK_.*_(REPORT|AUDIT|FINAL_AUDIT)\.md$/i.test(p)) return true;
  if (p === "RICK_DEVELOPMENT_CHECKPOINT.md") return true;
  return false;
}

function listFilesRecursive(absDir: string): string[] {
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) return [];
  const out: string[] = [];
  const stack = [absDir];
  while (stack.length) {
    const cur = stack.pop()!;
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of ents) {
      const full = path.join(cur, ent.name);
      if (ent.isDirectory()) stack.push(full);
      else if (ent.isFile()) out.push(full);
    }
  }
  return out;
}

function collectProtectedRelPaths(
  cwd: string,
  extra: string[] = [],
): string[] {
  const set = new Set<string>();
  for (const p of PROTECTED_EXACT_REL_PATHS) set.add(normalizeRepoRelPath(p));
  for (const p of extra) set.add(normalizeRepoRelPath(p));

  for (const prefix of PROTECTED_DIR_PREFIXES) {
    const abs = path.join(cwd, prefix);
    for (const f of listFilesRecursive(abs)) {
      set.add(repoRel(cwd, f));
    }
  }

  // Tracked root reports matching pattern
  try {
    for (const name of fs.readdirSync(cwd)) {
      if (/^RICK_.*_(REPORT|AUDIT|FINAL_AUDIT)\.md$/i.test(name)) {
        set.add(name);
      }
    }
  } catch {
    /* ignore */
  }

  return [...set].sort();
}

function sha256Content(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function gitOk(
  cwd: string,
  args: string[],
): { ok: boolean; stdout: string; stderr: string } {
  const r = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    ok: r.status === 0,
    stdout: (r.stdout || "").trim(),
    stderr: (r.stderr || "").trim(),
  };
}

function listUntracked(cwd: string): string[] {
  const r = gitOk(cwd, ["ls-files", "--others", "--exclude-standard"]);
  if (!r.ok) return [];
  return r.stdout
    .split("\n")
    .map((l) => normalizeRepoRelPath(l))
    .filter(Boolean)
    .sort();
}

export function captureProtectedStateFingerprint(
  cwd = process.cwd(),
  extraProtectedPaths: string[] = [],
): StateFingerprint {
  const paths = collectProtectedRelPaths(cwd, extraProtectedPaths);
  const entries: FingerprintEntry[] = [];
  for (const rel of paths) {
    const abs = path.join(cwd, rel);
    let exists = false;
    let hash: string | null = null;
    try {
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        exists = true;
        hash = sha256Content(fs.readFileSync(abs));
      }
    } catch {
      exists = false;
      hash = null;
    }
    entries.push({ path: rel, exists, hash });
  }
  const untracked = listUntracked(cwd).filter(isProtectedRelPath);
  const digest = createHash("sha256")
    .update(
      JSON.stringify({
        entries,
        untracked,
      }),
    )
    .digest("hex");
  return { entries, digest, untracked };
}

export function fingerprintDiffs(
  pre: StateFingerprint,
  post: StateFingerprint,
): string[] {
  const diffs: string[] = [];
  const preMap = new Map(pre.entries.map((e) => [e.path, e]));
  const postMap = new Map(post.entries.map((e) => [e.path, e]));
  const all = new Set([...preMap.keys(), ...postMap.keys()]);
  for (const p of [...all].sort()) {
    const a = preMap.get(p);
    const b = postMap.get(p);
    if (!a && b?.exists) {
      diffs.push(`ADDED:${p}`);
      continue;
    }
    if (a?.exists && !b?.exists) {
      diffs.push(`REMOVED:${p}`);
      continue;
    }
    if (a && b && a.exists && b.exists && a.hash !== b.hash) {
      diffs.push(`CHANGED:${p}`);
    }
  }
  const preU = new Set(pre.untracked);
  const postU = new Set(post.untracked);
  for (const p of post.untracked) {
    if (!preU.has(p)) diffs.push(`UNTRACKED_ADDED:${p}`);
  }
  for (const p of pre.untracked) {
    if (!postU.has(p)) diffs.push(`UNTRACKED_REMOVED:${p}`);
  }
  return diffs;
}

type Snapshot = {
  files: Map<string, Buffer | null>;
  untrackedBefore: string[];
};

function snapshotProtected(cwd: string, extra: string[]): Snapshot {
  const paths = collectProtectedRelPaths(cwd, extra);
  const files = new Map<string, Buffer | null>();
  for (const rel of paths) {
    const abs = path.join(cwd, rel);
    try {
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        files.set(rel, fs.readFileSync(abs));
      } else {
        files.set(rel, null);
      }
    } catch {
      files.set(rel, null);
    }
  }
  return {
    files,
    untrackedBefore: listUntracked(cwd),
  };
}

function rmQuiet(abs: string): void {
  try {
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  } catch {
    /* ignore */
  }
}

function restoreSnapshot(cwd: string, snap: Snapshot, extra: string[]): void {
  // Restore known snapshot entries
  for (const [rel, content] of snap.files) {
    const abs = path.join(cwd, rel);
    if (content == null) {
      rmQuiet(abs);
    } else {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
  }

  // Delete protected files that appeared after snapshot
  const nowPaths = collectProtectedRelPaths(cwd, extra);
  for (const rel of nowPaths) {
    if (!snap.files.has(rel)) {
      rmQuiet(path.join(cwd, rel));
    }
  }

  // Remove untracked files created during the nested test that match protected patterns
  const before = new Set(snap.untrackedBefore);
  const after = listUntracked(cwd);
  for (const rel of after) {
    if (before.has(rel)) continue;
    if (!isProtectedRelPath(rel)) continue;
    rmQuiet(path.join(cwd, rel));
  }
}

type EnvSnapshot = {
  values: Record<string, string | undefined>;
  keys: string[];
};

function applyIsolationEnv(opts: IsolationOptions): {
  envSnap: EnvSnapshot;
  tempRoots: string[];
} {
  const keys = [
    "RICK_WRITE_DURABLE_REPORT",
    "RICK_ORCH_MEMORY_DIR",
    "RICK_RESEARCH_STORE_ROOT",
    ISOLATION_ENV_MARKER,
    "RICK_REVIEW_FIXTURE",
    "RICK_REVIEW_PROVIDER",
  ];
  const values: Record<string, string | undefined> = {};
  for (const k of keys) values[k] = process.env[k];

  const tempRoots: string[] = [];
  if (!opts.skipEnv) {
    process.env.RICK_WRITE_DURABLE_REPORT = "0";
    process.env[ISOLATION_ENV_MARKER] = "1";

    const mem = fs.mkdtempSync(path.join(os.tmpdir(), "rick-iso-mem-"));
    const research = fs.mkdtempSync(path.join(os.tmpdir(), "rick-iso-research-"));
    tempRoots.push(mem, research);
    process.env.RICK_ORCH_MEMORY_DIR = mem;
    process.env.RICK_RESEARCH_STORE_ROOT = research;

    if (opts.fixtureReview) {
      process.env.RICK_REVIEW_FIXTURE = "1";
      process.env.RICK_REVIEW_PROVIDER = "fixture";
    }
  }

  return { envSnap: { values, keys }, tempRoots };
}

function restoreEnv(envSnap: EnvSnapshot): void {
  for (const k of envSnap.keys) {
    const v = envSnap.values[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

function rmTempRoots(roots: string[]): void {
  for (const root of roots) {
    try {
      fs.rmSync(root, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

function verifyRestored(
  cwd: string,
  pre: StateFingerprint,
  extra: string[],
): { ok: boolean; post: StateFingerprint; diffs: string[] } {
  const post = captureProtectedStateFingerprint(cwd, extra);
  const diffs = fingerprintDiffs(pre, post);
  return { ok: diffs.length === 0 && pre.digest === post.digest, post, diffs };
}

/**
 * Run an async function inside nested-test isolation.
 * Restores protected durable state on PASS/FAIL/throw.
 */
export async function withIsolatedRegressionState<T>(
  options: IsolationOptions,
  fn: () => Promise<T> | T,
): Promise<IsolationRunResult<T>> {
  const cwd = options.cwd || process.cwd();
  const extra = options.extraProtectedPaths || [];
  const preFingerprint = captureProtectedStateFingerprint(cwd, extra);
  const snap = snapshotProtected(cwd, extra);
  const { envSnap, tempRoots } = applyIsolationEnv(options);

  let result: T | undefined;
  let error: string | undefined;
  let thrown: unknown;
  let threw = false;

  try {
    result = await fn();
  } catch (e) {
    threw = true;
    thrown = e;
    error = e instanceof Error ? e.message : String(e);
  }

  let status: IsolationStatus = "PASS";
  let postFingerprint = preFingerprint;
  let diffs: string[] = [];

  try {
    restoreSnapshot(cwd, snap, extra);
    const verified = verifyRestored(cwd, preFingerprint, extra);
    postFingerprint = verified.post;
    diffs = verified.diffs;
    if (!verified.ok) {
      status = NESTED_TEST_STATE_POLLUTION;
      error =
        error ||
        `${NESTED_TEST_STATE_POLLUTION}: ${diffs.slice(0, 20).join(", ")}`;
    }
  } catch (e) {
    status = ISOLATION_RESTORE_FAILED;
    error =
      e instanceof Error
        ? `${ISOLATION_RESTORE_FAILED}: ${e.message}`
        : `${ISOLATION_RESTORE_FAILED}: ${String(e)}`;
    postFingerprint = captureProtectedStateFingerprint(cwd, extra);
    diffs = fingerprintDiffs(preFingerprint, postFingerprint);
  } finally {
    restoreEnv(envSnap);
    rmTempRoots(tempRoots);
  }

  if (threw && status === "PASS") {
    // Isolation held; surface the original test failure after cleanup.
    throw thrown instanceof Error
      ? thrown
      : new Error(error || "nested test threw");
  }

  if (threw) {
    // Isolation itself failed; prefer isolation status over original throw.
    return {
      ok: false,
      status,
      error: error || `${status}`,
      preFingerprint,
      postFingerprint,
      diffs,
      tempRoots,
    };
  }

  const ok = status === "PASS";
  return {
    ok,
    status,
    result,
    error,
    preFingerprint,
    postFingerprint,
    diffs,
    tempRoots,
  };
}

export type RunRegressionIsolatedOpts = IsolationOptions & {
  command: string;
  args?: string[];
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
};

/**
 * Spawn a nested regression/smoke command under isolation.
 * Child inherits redirected env; protected paths restored afterward.
 */
export function runRegressionIsolated(
  opts: RunRegressionIsolatedOpts,
): IsolationRunResult {
  const cwd = opts.cwd || process.cwd();
  const extra = opts.extraProtectedPaths || [];
  const preFingerprint = captureProtectedStateFingerprint(cwd, extra);
  const snap = snapshotProtected(cwd, extra);

  const mem = fs.mkdtempSync(path.join(os.tmpdir(), "rick-iso-mem-"));
  const research = fs.mkdtempSync(path.join(os.tmpdir(), "rick-iso-research-"));
  const tempRoots = [mem, research];

  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...opts.env,
    RICK_WRITE_DURABLE_REPORT: "0",
    [ISOLATION_ENV_MARKER]: "1",
    RICK_ORCH_MEMORY_DIR: mem,
    RICK_RESEARCH_STORE_ROOT: research,
  };
  if (opts.fixtureReview) {
    childEnv.RICK_REVIEW_FIXTURE = "1";
    childEnv.RICK_REVIEW_PROVIDER = "fixture";
  }

  let stdout = "";
  let stderr = "";
  let exitCode = 1;
  let spawnError: string | undefined;

  try {
    const r = spawnSync(opts.command, opts.args || [], {
      cwd,
      encoding: "utf8",
      env: childEnv,
      timeout: opts.timeoutMs ?? 600_000,
      maxBuffer: 20 * 1024 * 1024,
      shell: false,
    });
    stdout = r.stdout || "";
    stderr = r.stderr || "";
    exitCode = r.status ?? 1;
    if (r.error) spawnError = r.error.message;
  } catch (e) {
    spawnError = e instanceof Error ? e.message : String(e);
    exitCode = 1;
  }

  let status: IsolationStatus = "PASS";
  let postFingerprint = preFingerprint;
  let diffs: string[] = [];
  let error = spawnError;

  try {
    restoreSnapshot(cwd, snap, extra);
    const verified = verifyRestored(cwd, preFingerprint, extra);
    postFingerprint = verified.post;
    diffs = verified.diffs;
    if (!verified.ok) {
      status = NESTED_TEST_STATE_POLLUTION;
      error =
        error ||
        `${NESTED_TEST_STATE_POLLUTION}: ${diffs.slice(0, 20).join(", ")}`;
    }
  } catch (e) {
    status = ISOLATION_RESTORE_FAILED;
    error =
      e instanceof Error
        ? `${ISOLATION_RESTORE_FAILED}: ${e.message}`
        : `${ISOLATION_RESTORE_FAILED}: ${String(e)}`;
    postFingerprint = captureProtectedStateFingerprint(cwd, extra);
    diffs = fingerprintDiffs(preFingerprint, postFingerprint);
  } finally {
    rmTempRoots(tempRoots);
  }

  const commandOk = exitCode === 0 && !spawnError;
  const ok = status === "PASS" && commandOk;
  return {
    ok,
    status,
    error,
    preFingerprint,
    postFingerprint,
    diffs,
    tempRoots,
    stdout,
    stderr,
    exitCode,
  };
}

/** Parse `npm run <script>` lines used by stage-runner. */
export function runNpmScriptIsolated(
  scriptLine: string,
  opts: Omit<RunRegressionIsolatedOpts, "command" | "args"> = {},
): IsolationRunResult {
  const parts = scriptLine.trim().split(/\s+/);
  // Expect: npm run <name> [...args]
  if (parts[0] === "npm" && parts[1] === "run" && parts[2]) {
    return runRegressionIsolated({
      ...opts,
      command: "npm",
      args: ["run", parts[2], ...parts.slice(3)],
    });
  }
  return runRegressionIsolated({
    ...opts,
    command: parts[0] || "npm",
    args: parts.slice(1),
  });
}

/**
 * Force-fail helper used by smoke when restore verification is intentionally broken.
 * @internal
 */
export function __forcePollutionMarker(): string {
  return NESTED_TEST_STATE_POLLUTION;
}
