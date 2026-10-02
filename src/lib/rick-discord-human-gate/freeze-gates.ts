/**
 * Mechanical freeze / PR-base / handoff validators for Slice B whole-class repair.
 * Rejects: PR base ≠ main, duplicate active handoff keys, post-Supervisor tip mutation.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const REQUIRED_PR_BASE_REF = "main" as const;

/** Active current-state keys that must appear at most once outside HISTORICAL/SUPERSEDED blocks. */
export const HANDOFF_SINGLETON_ACTIVE_KEYS = [
  "RUN_ID",
  "OBJECTIVE",
  "RESULT",
  "PRIMARY_BLOCKER",
  "PR_NUMBER",
  "PR_BASE_REF",
  "FINAL_REMOTE_HEAD",
  "COMPLETE_DIFF_SHA256",
  "OPENAI_REVIEW_ID",
  "SUPERVISOR_REVIEW_ID",
  "SUPERVISOR_STATUS",
  "HUMAN_MERGE_AUTHORIZED",
  "MERGED",
  "MERGE_AUTHORIZED",
  "DURABLE_GATE_ID",
] as const;

const HISTORICAL_SECTION =
  /^(#+\s*)?(HISTORICAL|SUPERSEDED|PRE_REPAIR)\b/i;

export type PrBaseCheckResult =
  | { ok: true; baseRef: string }
  | { ok: false; reason: "PR_BASE_REF_NOT_MAIN"; baseRef: string };

export function assertPrBaseIsMain(baseRef: string | null | undefined): PrBaseCheckResult {
  const ref = String(baseRef || "").trim();
  if (ref === REQUIRED_PR_BASE_REF) return { ok: true, baseRef: ref };
  return { ok: false, reason: "PR_BASE_REF_NOT_MAIN", baseRef: ref || "(empty)" };
}

/**
 * Parse Origin/GitHub-style `owner/repo • draft • head → base` or explicit baseRef.
 */
export function parsePrBaseFromOriginView(text: string): string | null {
  const arrow = text.match(/→\s*([A-Za-z0-9._\/-]+)/);
  if (arrow) return arrow[1].trim();
  const baseLine = text.match(/PR_BASE_REF\s*=\s*([A-Za-z0-9._\/-]+)/);
  if (baseLine) return baseLine[1].trim();
  return null;
}

export type HandoffDupResult =
  | { ok: true; keysChecked: number }
  | {
      ok: false;
      reason: "HANDOFF_DUPLICATE_ACTIVE_KEY";
      duplicates: Array<{ key: string; count: number; lines: number[] }>;
    };

/**
 * Reject duplicate active KEY=value lines in the canonical handoff
 * Current Status section only (until the next `# ` heading).
 * Authority Walls / Final Closeout may restate walls; HISTORICAL/SUPERSEDED ignored.
 */
export function validateHandoffNoDuplicateActiveKeys(
  markdown: string,
  keys: readonly string[] = HANDOFF_SINGLETON_ACTIVE_KEYS,
): HandoffDupResult {
  const lines = markdown.split(/\r?\n/);
  const counts = new Map<string, number[]>();
  let inCurrentStatus = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^#\s+/.test(line)) {
      inCurrentStatus = /^#\s+Current Status\b/i.test(line);
      continue;
    }
    if (!inCurrentStatus) continue;
    if (/^(HISTORICAL_|SUPERSEDED_|PRE_REPAIR_)/.test(line.trim())) continue;

    const m = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!m) continue;
    const key = m[1];
    if (/^(HISTORICAL_|SUPERSEDED_|PRE_REPAIR_)/.test(key)) continue;
    if (!keys.includes(key as (typeof keys)[number])) continue;
    const arr = counts.get(key) || [];
    arr.push(i + 1);
    counts.set(key, arr);
  }

  const duplicates: Array<{ key: string; count: number; lines: number[] }> = [];
  for (const [key, lineNos] of counts) {
    if (lineNos.length > 1) {
      duplicates.push({ key, count: lineNos.length, lines: lineNos });
    }
  }
  if (duplicates.length > 0) {
    return { ok: false, reason: "HANDOFF_DUPLICATE_ACTIVE_KEY", duplicates };
  }
  return { ok: true, keysChecked: keys.length };
}

export type FreezeMutationResult =
  | { ok: true; head: string; pinnedHead: string }
  | {
      ok: false;
      reason: "FREEZE_MUTATION_REJECTED";
      pinnedHead: string;
      currentHead: string;
    };

/** After Supervisor APPROVE, refuse when tip moved off the pinned remote HEAD. */
export function assertBranchUnchangedAfterReview(opts: {
  pinnedRemoteHead: string;
  currentRemoteHead: string;
}): FreezeMutationResult {
  const pinned = opts.pinnedRemoteHead.trim().toLowerCase();
  const current = opts.currentRemoteHead.trim().toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(pinned) || !/^[0-9a-f]{40}$/.test(current)) {
    return {
      ok: false,
      reason: "FREEZE_MUTATION_REJECTED",
      pinnedHead: pinned,
      currentHead: current,
    };
  }
  if (pinned !== current) {
    return {
      ok: false,
      reason: "FREEZE_MUTATION_REJECTED",
      pinnedHead: pinned,
      currentHead: current,
    };
  }
  return { ok: true, head: current, pinnedHead: pinned };
}

export function readGitRev(repoDir: string, ref: string): string {
  return execFileSync("git", ["rev-parse", ref], {
    cwd: repoDir,
    encoding: "utf8",
  }).trim();
}

export function loadCanonicalHandoff(repoDir: string): string {
  const p = path.join(
    repoDir,
    "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md",
  );
  return fs.readFileSync(p, "utf8");
}

/**
 * Hard gate before COMPLETE freeze / Supervisor submit.
 */
export function assertReadyToFreeze(opts: {
  repoDir: string;
  prBaseRef: string;
  expectedRemoteHead: string;
  tipRef?: string;
}): {
  ok: boolean;
  reasons: string[];
  prBase: PrBaseCheckResult;
  handoff: HandoffDupResult;
  tip: FreezeMutationResult;
} {
  const reasons: string[] = [];
  const prBase = assertPrBaseIsMain(opts.prBaseRef);
  if (!prBase.ok) reasons.push(prBase.reason);

  const handoff = validateHandoffNoDuplicateActiveKeys(
    loadCanonicalHandoff(opts.repoDir),
  );
  if (!handoff.ok) reasons.push(handoff.reason);

  const tipRef = opts.tipRef || "HEAD";
  const current = readGitRev(opts.repoDir, tipRef);
  const tip = assertBranchUnchangedAfterReview({
    pinnedRemoteHead: opts.expectedRemoteHead,
    currentRemoteHead: current,
  });
  if (!tip.ok) reasons.push(tip.reason);

  return { ok: reasons.length === 0, reasons, prBase, handoff, tip };
}
