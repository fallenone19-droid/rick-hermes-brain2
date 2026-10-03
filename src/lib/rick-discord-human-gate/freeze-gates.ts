/**
 * Mechanical freeze / PR-base / handoff validators for Slice B whole-class repair.
 *
 * Handoff rule: ALL active KEY=value keys are singleton by default.
 * Only keys in HANDOFF_REPEATABLE_ACTIVE_KEYS may repeat.
 * HISTORICAL/SUPERSEDED/PRE_REPAIR sections are exempt.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const REQUIRED_PR_BASE_REF = "main" as const;

/**
 * Explicit small allowlist of keys that MAY repeat in active sections.
 * Everything else is singleton-by-default (including unknown future keys).
 */
export const HANDOFF_REPEATABLE_ACTIVE_KEYS: readonly string[] = [
  // Intentionally empty — no active KEY=value may repeat unless schema requires it.
];

/** Legacy export kept for docs; no longer used as a whitelist for validation. */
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
  | {
      ok: false;
      reason: "PR_BASE_REF_NOT_MAIN" | "PR_BASE_REF_REQUIRED";
      baseRef: string;
    };

/** Fail closed: empty/missing never defaults to main. */
export function assertPrBaseIsMain(
  baseRef: string | null | undefined,
): PrBaseCheckResult {
  if (baseRef == null || String(baseRef).trim() === "") {
    return { ok: false, reason: "PR_BASE_REF_REQUIRED", baseRef: "(empty)" };
  }
  const ref = String(baseRef).trim();
  if (ref === REQUIRED_PR_BASE_REF) return { ok: true, baseRef: ref };
  return { ok: false, reason: "PR_BASE_REF_NOT_MAIN", baseRef: ref };
}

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
 * Whole-active-handoff duplicate-key rejection — singleton-by-default.
 * Unknown/new active keys fail on duplication unless in REPEATABLE allowlist.
 */
export function validateHandoffNoDuplicateActiveKeys(
  markdown: string,
  repeatable: readonly string[] = HANDOFF_REPEATABLE_ACTIVE_KEYS,
): HandoffDupResult {
  const lines = markdown.split(/\r?\n/);
  const counts = new Map<string, number[]>();
  let inExemptSection = false;
  const repeatableSet = new Set(repeatable);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^#\s+/.test(line) || /^##\s+/.test(line)) {
      inExemptSection = isHistoricalOrSupersededHeading(line);
      continue;
    }
    if (inExemptSection) continue;
    const trimmed = line.trim();
    if (/^(HISTORICAL_|SUPERSEDED_|PRE_REPAIR_|STALE_)/.test(trimmed)) continue;
    // Comment-only lines inside fences
    if (trimmed.startsWith("#") && !/^[A-Z][A-Z0-9_]*=/.test(trimmed)) continue;

    const m = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!m) continue;
    const key = m[1];
    if (/^(HISTORICAL_|SUPERSEDED_|PRE_REPAIR_|STALE_)/.test(key)) continue;
    if (repeatableSet.has(key)) continue;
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
  return { ok: true, keysChecked: counts.size };
}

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
 * Hard gate before COMPLETE freeze / Supervisor submit — MUST be wired into
 * freezeAndSubmitComplete. Uses authoritative PR base (never caller-only "main").
 */
export function assertReadyToFreeze(opts: {
  repoDir: string;
  /** Authoritative PR base from provider metadata — required. */
  authoritativePrBaseRef: string;
  expectedRemoteHead: string;
  /** Tip to compare against expectedRemoteHead (default HEAD). */
  tipRef?: string;
  /**
   * Optional caller claim. If present and differs from authoritative → reject.
   * Caller saying "main" NEVER substitutes for authoritative metadata.
   */
  callerClaimedPrBaseRef?: string | null;
}): {
  ok: boolean;
  reasons: string[];
  prBase: PrBaseCheckResult;
  handoff: HandoffDupResult;
  tip: FreezeMutationResult;
  receiptArch: ReturnType<typeof validateHandoffMachineReceiptArchitecture>;
} {
  const reasons: string[] = [];
  const prBase = assertPrBaseIsMain(opts.authoritativePrBaseRef);
  if (!prBase.ok) reasons.push(prBase.reason);

  if (
    opts.callerClaimedPrBaseRef != null &&
    String(opts.callerClaimedPrBaseRef).trim() !== "" &&
    prBase.ok &&
    String(opts.callerClaimedPrBaseRef).trim() !== prBase.baseRef
  ) {
    reasons.push("PR_BASE_CALLER_MISMATCH");
  }

  const handoffMd = loadCanonicalHandoff(opts.repoDir);
  const handoff = validateHandoffNoDuplicateActiveKeys(handoffMd);
  if (!handoff.ok) reasons.push(handoff.reason);

  // Residual-12 / WC-R11: wire machine-receipt architecture into real freeze gate
  const receiptArch = validateHandoffMachineReceiptArchitecture(handoffMd, {
    phase: "pre-freeze",
  });
  if (!receiptArch.ok) reasons.push(receiptArch.reason);

  const tipRef = opts.tipRef || "HEAD";
  const current = readGitRev(opts.repoDir, tipRef);
  const tip = assertBranchUnchangedAfterReview({
    pinnedRemoteHead: opts.expectedRemoteHead,
    currentRemoteHead: current,
  });
  if (!tip.ok) reasons.push(tip.reason);

  return {
    ok: reasons.length === 0,
    reasons,
    prBase,
    handoff,
    tip,
    receiptArch,
  };
}
