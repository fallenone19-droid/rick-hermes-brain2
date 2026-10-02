/**
 * Mechanical freeze / PR-base / handoff validators for Slice B whole-class repair.
 * Rejects: PR base ≠ main, duplicate active handoff keys, post-Supervisor tip mutation.
 * Machine-receipt architecture: post-freeze COMPLETE/Supervisor binds live in receipts;
 * Markdown may reference paths but must not duplicate active bind keys across the file.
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
  "PR",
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

/** Keys whose authoritative values belong in machine receipts after freeze. */
export const MACHINE_RECEIPT_BIND_KEYS = [
  "COMPLETE_DIFF_SHA256",
  "SUPERVISOR_REVIEW_ID",
  "OPENAI_REVIEW_ID",
  "FINAL_REMOTE_HEAD",
] as const;

export type PrBaseCheckResult =
  | { ok: true; baseRef: string }
  | { ok: false; reason: "PR_BASE_REF_NOT_MAIN" | "PR_BASE_REF_REQUIRED"; baseRef: string };

/** Fail closed: empty/missing never defaults to main. */
export function assertPrBaseIsMain(baseRef: string | null | undefined): PrBaseCheckResult {
  if (baseRef == null || String(baseRef).trim() === "") {
    return { ok: false, reason: "PR_BASE_REF_REQUIRED", baseRef: "(empty)" };
  }
  const ref = String(baseRef).trim();
  if (ref === REQUIRED_PR_BASE_REF) return { ok: true, baseRef: ref };
  return { ok: false, reason: "PR_BASE_REF_NOT_MAIN", baseRef: ref };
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

function isHistoricalOrSupersededHeading(line: string): boolean {
  return /^#+\s*(HISTORICAL|SUPERSEDED|PRE_REPAIR|Superseded|Stale Binds)\b/i.test(
    line.trim(),
  );
}

/**
 * Whole-active-handoff duplicate-key rejection.
 * Scans the entire file; skips HISTORICAL/SUPERSEDED/PRE_REPAIR sections and
 * lines/keys prefixed HISTORICAL_/SUPERSEDED_/PRE_REPAIR_/STALE_.
 */
export function validateHandoffNoDuplicateActiveKeys(
  markdown: string,
  keys: readonly string[] = HANDOFF_SINGLETON_ACTIVE_KEYS,
): HandoffDupResult {
  const lines = markdown.split(/\r?\n/);
  const counts = new Map<string, number[]>();
  let inExemptSection = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^#\s+/.test(line) || /^##\s+/.test(line)) {
      inExemptSection = isHistoricalOrSupersededHeading(line);
      continue;
    }
    if (inExemptSection) continue;
    const trimmed = line.trim();
    if (/^(HISTORICAL_|SUPERSEDED_|PRE_REPAIR_|STALE_)/.test(trimmed)) continue;

    const m = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!m) continue;
    const key = m[1];
    if (/^(HISTORICAL_|SUPERSEDED_|PRE_REPAIR_|STALE_)/.test(key)) continue;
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

/**
 * Pre-freeze Markdown must not embed authoritative post-freeze machine binds
 * as if they were frozen yet. After freeze, values may appear once and must
 * also reference a machine receipt path.
 */
export function validateHandoffMachineReceiptArchitecture(
  markdown: string,
  opts?: { phase: "pre-freeze" | "post-freeze" },
):
  | { ok: true; phase: string }
  | { ok: false; reason: string; detail?: string } {
  const phase = opts?.phase || "post-freeze";
  const hasReceiptRef =
    /COMPLETE_PATCH=|COMPLETE_B64=|RECEIPT=|DURABLE_JSON=|MACHINE_RECEIPT=/.test(
      markdown,
    );
  const hasBindValue = MACHINE_RECEIPT_BIND_KEYS.some((k) =>
    new RegExp(`^\\s*${k}=[0-9a-fA-F]{16,}`, "m").test(markdown),
  );

  if (phase === "pre-freeze" && hasBindValue) {
    return {
      ok: false,
      reason: "PRE_FREEZE_MARKDOWN_EMBEDS_MACHINE_BIND",
      detail: "Use PENDING placeholders until COMPLETE/Supervisor receipts exist",
    };
  }
  if (phase === "post-freeze" && hasBindValue && !hasReceiptRef) {
    return {
      ok: false,
      reason: "POST_FREEZE_MACHINE_RECEIPT_PATH_MISSING",
      detail: "Markdown bind values must reference COMPLETE/receipt paths",
    };
  }
  return { ok: true, phase };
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
