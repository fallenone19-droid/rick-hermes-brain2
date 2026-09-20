/**
 * Slice A2 anti-stale core — canonical resolve / export / staging contracts.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 */
import fs from "node:fs";
import path from "node:path";
import { pathsReferToSameLocation } from "./path-compare";

export const DEFAULT_CANONICAL_LINUX_REPO = "/home/omni/rick-hermes-brain2";
export const SYNC_TOOL_VERSION_A2 = "2.0.0-a2";
export const STABLE_BOOTSTRAP_REL = path.join("Rick", "rick-canonical-sync.ps1");

export type CanonicalResolveResult =
  | {
      ok: true;
      canonicalRepo: string;
      canonicalCommit: string;
      fetched: boolean;
    }
  | {
      ok: false;
      blocked: true;
      reason: string;
      canonicalRepo?: string;
    };

export type ExportPlanResult =
  | {
      action: "EXPORT_EXACT_COMMIT";
      canonicalRepo: string;
      canonicalCommit: string;
      stagingRoot: string;
      method: "git_archive";
    }
  | {
      action: "BLOCKED";
      reason: string;
    };

export type SourceRoleDecision =
  | { role: "DESTINATION_ONLY"; path: string; mayBeCanonicalSource: false }
  | { role: "CANONICAL_LINUX_REPO"; path: string; mayBeCanonicalSource: true }
  | { role: "STAGING"; path: string; mayBeCanonicalSource: false };

/** Refuse alternate worktrees as canonical when a configured repo is set. */
export function selectCanonicalRepo(opts: {
  configuredRepo: string | null | undefined;
  alternateWorktrees?: string[];
}): { repo: string | null; rejectedAlternates: string[]; blockedReason?: string } {
  const configured = (opts.configuredRepo || "").trim();
  const alts = (opts.alternateWorktrees || []).filter(Boolean);
  if (!configured) {
    return {
      repo: null,
      rejectedAlternates: alts,
      blockedReason: "MISSING_CONFIGURED_CANONICAL_REPO",
    };
  }
  // Never select an alternate merely because it responds
  return {
    repo: configured,
    rejectedAlternates: alts.filter((a) => a !== configured),
  };
}

export function resolveOriginMainCommit(opts: {
  configuredRepo: string;
  repoExists: boolean;
  fetchOk: boolean;
  originMainSha: string | null | undefined;
  remoteUrl?: string | null;
  expectedRemoteSubstrings?: string[];
}): CanonicalResolveResult {
  if (!opts.configuredRepo) {
    return { ok: false, blocked: true, reason: "MISSING_CONFIGURED_CANONICAL_REPO" };
  }
  if (!opts.repoExists) {
    return {
      ok: false,
      blocked: true,
      reason: "CANONICAL_REPO_MISSING",
      canonicalRepo: opts.configuredRepo,
    };
  }
  if (!opts.fetchOk) {
    return {
      ok: false,
      blocked: true,
      reason: "GIT_FETCH_ORIGIN_MAIN_FAILED",
      canonicalRepo: opts.configuredRepo,
    };
  }
  const sha = (opts.originMainSha || "").trim();
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) {
    return {
      ok: false,
      blocked: true,
      reason: "ORIGIN_MAIN_SHA_UNRESOLVED",
      canonicalRepo: opts.configuredRepo,
    };
  }
  const expected = opts.expectedRemoteSubstrings || [];
  const remote = opts.remoteUrl || "";
  if (expected.length > 0 && remote) {
    const okRemote = expected.some((s) =>
      remote.toLowerCase().includes(s.toLowerCase()),
    );
    if (!okRemote) {
      return {
        ok: false,
        blocked: true,
        reason: "CANONICAL_REPO_REMOTE_MISMATCH",
        canonicalRepo: opts.configuredRepo,
      };
    }
  }
  return {
    ok: true,
    canonicalRepo: opts.configuredRepo,
    canonicalCommit: sha.toLowerCase(),
    fetched: true,
  };
}

export function planExactCommitExport(opts: {
  resolve: CanonicalResolveResult;
  stagingRoot: string;
}): ExportPlanResult {
  if (!opts.resolve.ok) {
    return { action: "BLOCKED", reason: opts.resolve.reason };
  }
  if (!opts.stagingRoot) {
    return { action: "BLOCKED", reason: "MISSING_STAGING_ROOT" };
  }
  return {
    action: "EXPORT_EXACT_COMMIT",
    canonicalRepo: opts.resolve.canonicalRepo,
    canonicalCommit: opts.resolve.canonicalCommit,
    stagingRoot: opts.stagingRoot,
    method: "git_archive",
  };
}

/** Payload must be tagged with the exact selected commit — worktree HEAD is irrelevant. */
export function exportBelongsToCommit(opts: {
  selectedCommit: string;
  payloadCommit: string;
}): boolean {
  const a = (opts.selectedCommit || "").toLowerCase();
  const b = (opts.payloadCommit || "").toLowerCase();
  if (!a || !b) return false;
  return a === b || a.startsWith(b) || b.startsWith(a);
}

export function payloadHashesMatch(opts: {
  expected: Record<string, string>;
  actual: Record<string, string>;
}): { ok: boolean; mismatched: string[] } {
  const mismatched: string[] = [];
  for (const [k, exp] of Object.entries(opts.expected || {})) {
    const act = opts.actual[k];
    if (!act || act.toLowerCase() !== exp.toLowerCase()) mismatched.push(k);
  }
  return { ok: mismatched.length === 0, mismatched };
}

export function classifyWindowsRuntimePath(windowsRuntime: string): SourceRoleDecision {
  return {
    role: "DESTINATION_ONLY",
    path: windowsRuntime,
    mayBeCanonicalSource: false,
  };
}

export function desktopCannotBeCanonicalSource(opts: {
  proposedSource: string;
  windowsRuntime: string;
}): boolean {
  // true = violation blocked
  return pathsReferToSameLocation(opts.proposedSource, opts.windowsRuntime);
}

export function inaccessibleUncIrrelevantToStagedExport(opts: {
  uncAccessible: boolean;
  stagedExportOk: boolean;
  selectedCommit: string;
}): { syncMayProceed: boolean; uncRequired: boolean } {
  return {
    uncRequired: false,
    syncMayProceed: opts.stagedExportOk && Boolean(opts.selectedCommit),
  };
}

export function bootstrapRefreshesSyncScript(opts: {
  bootstrapExportsSyncHermes: boolean;
  desktopSyncScriptIsSourceOfTruth: boolean;
}): { manualOneFileBootstrapRequired: boolean; ok: boolean } {
  return {
    ok: opts.bootstrapExportsSyncHermes && !opts.desktopSyncScriptIsSourceOfTruth,
    manualOneFileBootstrapRequired: false,
  };
}

export function loadCanonicalSyncDefaults(
  repoRoot = process.cwd(),
): Record<string, unknown> {
  const p = path.join(
    repoRoot,
    "rick",
    "runtime",
    "RICK_CANONICAL_SYNC.defaults.json",
  );
  return JSON.parse(fs.readFileSync(p, "utf8")) as Record<string, unknown>;
}

export function antiStaleCoreScriptMarkers(src: string): {
  ok: boolean;
  missing: string[];
} {
  const required = [
    "RICK_CANONICAL_LINUX_REPO",
    "git archive",
    "origin/main",
    "BLOCKED",
    "RICK_SYNC_STAGING",
    "canonicalCommit",
    "GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME",
    "Keeping existing .env (keys untouched)",
    "2.0.0-a2",
  ];
  const missing = required.filter((m) => !src.includes(m));
  return { ok: missing.length === 0, missing };
}

export function syncHermesMustNotScanWslUnc(src: string): boolean {
  // Normal path must not list \\\\wsl$ candidates as sources
  const uncCandidateBlock =
    /\\\\wsl\$\\Ubuntu\\home\\omni\\rick-hermes-brain2/;
  // Allow mentions in comments about NOT using UNC, but not as candidate arrays
  if (!uncCandidateBlock.test(src)) return true;
  // If present, must be inside an explicit "do not use" or removed from Resolve-
  return (
    !/candidates\s*\+=\s*@\([\s\S]*?\\\\wsl\$/.test(src) &&
    !/"\\\\wsl\$\\Ubuntu\\home\\omni\\rick-hermes-brain2"/.test(src)
  );
}
