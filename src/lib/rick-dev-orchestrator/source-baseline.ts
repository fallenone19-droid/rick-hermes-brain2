/**
 * Per-run source-output baseline attribution.
 *
 * Captures HEAD (commit + tree) at stage/run start and attributes only changes
 * since that baseline — never parent-of-HEAD (`HEAD` tilde-1) diffs.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { computeDiffHash } from "./development-output";
import { isManagedStatePath, normalizeRepoRelPath } from "./managed-state";
import type { AutomationState } from "./automation-state";
import type { DevelopmentOutputManifest } from "./development-output";
import { rickRepoRoot } from "../rick-repo-root";

export type SourceRunBaseline = {
  runId: string;
  stageId: string;
  baseCommit: string;
  baseTreeHash: string;
  branch: string | null;
  startedAt: string;
};

export type SourceAttributionResult = {
  baseline: SourceRunBaseline;
  sourceFinalCommit: string | null;
  sourceFinalTreeHash: string | null;
  changedFiles: string[];
  addedFiles: string[];
  deletedFiles: string[];
  sourceDiffHash: string;
  /** Always false when baseline is present — HEAD~1 is forbidden. */
  usedHeadTildeFallback: false;
};

export type PersistedSourceBaseline = SourceRunBaseline & {
  sourceFinalCommit: string | null;
  sourceFinalTreeHash: string | null;
  sourceDiffHash: string | null;
  changedFiles: string[];
};

function gitOk(
  args: string[],
  cwd?: string,
): { ok: boolean; stdout: string; stderr: string } {
  const r = spawnSync("git", args, {
    cwd: cwd || rickRepoRoot(),
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  return {
    ok: r.status === 0,
    stdout: (r.stdout || "").trim(),
    stderr: (r.stderr || "").trim(),
  };
}

export function readHeadCommit(cwd?: string): string | null {
  const r = gitOk(["rev-parse", "HEAD"], cwd);
  return r.ok && r.stdout ? r.stdout : null;
}

export function readHeadTree(cwd?: string): string | null {
  const r = gitOk(["rev-parse", "HEAD^{tree}"], cwd);
  return r.ok && r.stdout ? r.stdout : null;
}

export function readCurrentBranch(cwd?: string): string | null {
  const r = gitOk(["branch", "--show-current"], cwd);
  return r.ok ? r.stdout || null : null;
}

/**
 * Capture exact repository HEAD before the stage may mutate source.
 */
export function captureSourceBaseline(opts: {
  runId: string;
  stageId: string;
  cwd?: string;
  startedAt?: string;
  branch?: string | null;
}): SourceRunBaseline {
  const baseCommit = readHeadCommit(opts.cwd);
  const baseTreeHash = readHeadTree(opts.cwd);
  if (!baseCommit || !baseTreeHash) {
    throw new Error(
      "SOURCE_BASELINE_CAPTURE_FAILED — cannot resolve HEAD commit/tree",
    );
  }
  return {
    runId: opts.runId,
    stageId: opts.stageId,
    baseCommit,
    baseTreeHash,
    branch:
      opts.branch !== undefined ? opts.branch : readCurrentBranch(opts.cwd),
    startedAt: opts.startedAt || new Date().toISOString(),
  };
}

/**
 * Rebuild a baseline from a prior StageRun's recorded before-commit
 * (retry after merged PR uses current checkout's commit as the new baseline).
 */
export function baselineFromKnownCommit(opts: {
  runId: string;
  stageId: string;
  baseCommit: string;
  branch?: string | null;
  startedAt?: string;
  cwd?: string;
}): SourceRunBaseline {
  if (!opts.baseCommit || opts.baseCommit === "HEAD~1") {
    throw new Error("SOURCE_BASELINE_INVALID — refuse HEAD~1 baseline");
  }
  const tree = gitOk(["rev-parse", `${opts.baseCommit}^{tree}`], opts.cwd);
  if (!tree.ok || !tree.stdout) {
    throw new Error(
      `SOURCE_BASELINE_INVALID — cannot resolve tree for ${opts.baseCommit}`,
    );
  }
  return {
    runId: opts.runId,
    stageId: opts.stageId,
    baseCommit: opts.baseCommit,
    baseTreeHash: tree.stdout,
    branch:
      opts.branch !== undefined ? opts.branch : readCurrentBranch(opts.cwd),
    startedAt: opts.startedAt || new Date().toISOString(),
  };
}

function parseNameStatus(raw: string): {
  changedFiles: string[];
  addedFiles: string[];
  deletedFiles: string[];
} {
  const changedFiles: string[] = [];
  const addedFiles: string[] = [];
  const deletedFiles: string[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trimEnd();
    if (!trimmed) continue;
    // status may be "A", "M", "D", "R100", "C050", etc.
    const tab = trimmed.indexOf("\t");
    if (tab < 0) continue;
    const status = trimmed.slice(0, tab).trim();
    const rest = trimmed.slice(tab + 1);
    // renames/copies: old\tnew
    const parts = rest.split("\t").map((p) => normalizeRepoRelPath(p));
    const pathFinal = parts[parts.length - 1];
    if (!pathFinal) continue;
    changedFiles.push(pathFinal);
    if (status.startsWith("A") || status.startsWith("C")) {
      addedFiles.push(pathFinal);
    } else if (status.startsWith("D")) {
      deletedFiles.push(pathFinal);
    } else if (status.startsWith("R") && parts[0]) {
      deletedFiles.push(parts[0]);
      addedFiles.push(pathFinal);
    }
  }
  return {
    changedFiles: [...new Set(changedFiles)],
    addedFiles: [...new Set(addedFiles)],
    deletedFiles: [...new Set(deletedFiles)],
  };
}

/**
 * Collect committed + uncommitted changes since baseCommit.
 * Never uses HEAD~1.
 */
export function attributeSourceChangesSinceBaseline(opts: {
  baseline: SourceRunBaseline;
  cwd?: string;
}): SourceAttributionResult {
  const { baseline } = opts;
  if (!baseline?.baseCommit) {
    throw new Error(
      "SOURCE_BASELINE_REQUIRED — refuse HEAD~1 fallback when baseline missing",
    );
  }
  if (baseline.baseCommit === "HEAD~1") {
    throw new Error("SOURCE_BASELINE_INVALID — HEAD~1 is forbidden");
  }

  // Working tree + index vs baseCommit covers: commits after base, staged, unstaged.
  const nameStatus = gitOk(
    ["diff", "--name-status", baseline.baseCommit],
    opts.cwd,
  );
  const parsed = nameStatus.ok
    ? parseNameStatus(nameStatus.stdout)
    : { changedFiles: [], addedFiles: [], deletedFiles: [] };

  // Untracked (not ignored) files created during the run.
  const untracked = gitOk(
    ["ls-files", "--others", "--exclude-standard"],
    opts.cwd,
  );
  if (untracked.ok && untracked.stdout) {
    for (const line of untracked.stdout.split("\n")) {
      const p = normalizeRepoRelPath(line.trim());
      if (!p) continue;
      if (!parsed.changedFiles.includes(p)) parsed.changedFiles.push(p);
      if (!parsed.addedFiles.includes(p)) parsed.addedFiles.push(p);
    }
  }

  const sourceFinalCommit = readHeadCommit(opts.cwd);
  const sourceFinalTreeHash = readHeadTree(opts.cwd);
  const sourceDiffHash = computeDiffHash({
    changedFiles: parsed.changedFiles,
    addedFiles: parsed.addedFiles,
    deletedFiles: parsed.deletedFiles,
  });

  return {
    baseline,
    sourceFinalCommit,
    sourceFinalTreeHash,
    changedFiles: parsed.changedFiles,
    addedFiles: parsed.addedFiles,
    deletedFiles: parsed.deletedFiles,
    sourceDiffHash,
    usedHeadTildeFallback: false,
  };
}

/** Stable hash of baseline identity for fresh-process equality checks. */
export function hashSourceBaseline(b: SourceRunBaseline): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        runId: b.runId,
        stageId: b.stageId,
        baseCommit: b.baseCommit,
        baseTreeHash: b.baseTreeHash,
        branch: b.branch,
      }),
    )
    .digest("hex");
}

export function toPersistedSourceBaseline(
  attribution: SourceAttributionResult,
): PersistedSourceBaseline {
  return {
    ...attribution.baseline,
    sourceFinalCommit: attribution.sourceFinalCommit,
    sourceFinalTreeHash: attribution.sourceFinalTreeHash,
    sourceDiffHash: attribution.sourceDiffHash,
    changedFiles: attribution.changedFiles,
  };
}

export function applyBaselineToAutomationState(
  state: AutomationState,
  persisted: PersistedSourceBaseline | SourceRunBaseline,
): AutomationState {
  const full: PersistedSourceBaseline = {
    runId: persisted.runId,
    stageId: persisted.stageId,
    baseCommit: persisted.baseCommit,
    baseTreeHash: persisted.baseTreeHash,
    branch: persisted.branch,
    startedAt: persisted.startedAt,
    sourceFinalCommit:
      "sourceFinalCommit" in persisted ? persisted.sourceFinalCommit : null,
    sourceFinalTreeHash:
      "sourceFinalTreeHash" in persisted
        ? persisted.sourceFinalTreeHash
        : null,
    sourceDiffHash:
      "sourceDiffHash" in persisted ? persisted.sourceDiffHash : null,
    changedFiles: "changedFiles" in persisted ? persisted.changedFiles : [],
  };
  return {
    ...state,
    sourceBaseline: full,
  };
}

export function applyBaselineToDevelopmentOutput(
  manifest: DevelopmentOutputManifest,
  attribution: SourceAttributionResult,
): DevelopmentOutputManifest {
  return {
    ...manifest,
    runId: attribution.baseline.runId,
    stageId: attribution.baseline.stageId,
    baseCommit: attribution.baseline.baseCommit,
    branch: attribution.baseline.branch,
    sourceBaseCommit: attribution.baseline.baseCommit,
    sourceBaseTreeHash: attribution.baseline.baseTreeHash,
    sourceFinalCommit: attribution.sourceFinalCommit,
    sourceDiffHash: attribution.sourceDiffHash,
    changedFiles: attribution.changedFiles,
    addedFiles: attribution.addedFiles,
    deletedFiles: attribution.deletedFiles,
    diffHash: attribution.sourceDiffHash,
  };
}

/** Partition attributed paths into managed vs source for diagnostics. */
export function partitionAttributedPaths(files: string[]): {
  managed: string[];
  source: string[];
} {
  const managed: string[] = [];
  const source: string[] = [];
  for (const f of files) {
    if (isManagedStatePath(f)) managed.push(f);
    else source.push(f);
  }
  return { managed, source };
}

/**
 * Assert collector source text never falls back to parent-of-HEAD attribution
 * when a baseline API is present. Used by focused smokes / audits.
 */
export function collectorForbidsHeadTildeFallback(sourceText: string): boolean {
  const hasBaselineApi =
    /captureSourceBaseline|attributeSourceChangesSinceBaseline/.test(
      sourceText,
    );
  // Match real git invocations only — not documentation or this detector.
  const hasForbiddenFallback =
    /(?:git\s*\(\s*["']diff --name-only HEAD~1 HEAD["']|spawnSync\(\s*["']git["'][\s\S]{0,80}HEAD~1)/.test(
      sourceText,
    );
  return hasBaselineApi && !hasForbiddenFallback;
}
