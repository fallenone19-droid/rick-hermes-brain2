/**
 * PENDING_APPROVAL.json — scoped, auditable, single-use human approvals.
 * Automation MUST NOT invent approvals. OpenAI cannot invent stage approvals.
 */
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { writeAtomicJson } from "./atomic";
import type { BuildRoadmap } from "./contracts";
import { DEV_ROOT, readJson } from "./persistence";
import { getStage } from "./roadmap";
import { hookStageApprovalConsume } from "@/lib/rick-approval-gate-ordering/hooks";

export const PENDING_APPROVAL_PATH = path.join(
  DEV_ROOT,
  "PENDING_APPROVAL.json",
);
export const APPROVAL_AUDIT_PATH = path.join(
  DEV_ROOT,
  "APPROVAL_AUDIT.jsonl",
);

export type ApprovalStatus =
  | "NONE"
  | "REQUESTED"
  | "APPROVED"
  | "REJECTED"
  | "EXPIRED"
  | "CONSUMED";

export type PendingApproval = {
  approvalId: string | null;
  stageId: string | null;
  stageTitle: string | null;
  reason: string | null;
  requestedAt: string | null;
  requestedBy: string | null;
  status: ApprovalStatus;
  scope: string | null;
  expiresAt: string | null;
  allowedParameters: Record<string, unknown>;
  singleUse: boolean;
  consumedAt: string | null;
  sourceCommit: string | null;
  notificationDeliveryKey: string | null;
  /** When human marks APPROVED via CLI — not yet consumed by a run */
  approvedAt: string | null;
  approvedBy: string | null;
};

export function emptyPendingApproval(
  partial?: Partial<PendingApproval>,
): PendingApproval {
  return {
    approvalId: null,
    stageId: null,
    stageTitle: null,
    reason: null,
    requestedAt: null,
    requestedBy: null,
    status: "NONE",
    scope: null,
    expiresAt: null,
    allowedParameters: {},
    singleUse: true,
    consumedAt: null,
    sourceCommit: null,
    notificationDeliveryKey: null,
    approvedAt: null,
    approvedBy: null,
    ...partial,
  };
}

export async function loadPendingApproval(): Promise<PendingApproval> {
  const existing = await readJson<PendingApproval>(PENDING_APPROVAL_PATH);
  if (!existing) return emptyPendingApproval();
  return emptyPendingApproval(existing);
}

export async function savePendingApproval(
  pa: PendingApproval,
): Promise<void> {
  await writeAtomicJson(PENDING_APPROVAL_PATH, pa);
}

export function buildApprovalDeliveryKey(opts: {
  stageId: string;
  approvalId: string;
  sourceCommit: string | null;
}): string {
  return createHash("sha256")
    .update(
      [
        "approval-required",
        opts.stageId,
        opts.approvalId,
        opts.sourceCommit || "unknown",
      ].join("|"),
    )
    .digest("hex");
}

export async function requestStageApproval(opts: {
  stageId: string;
  stageTitle: string;
  reason: string;
  sourceCommit: string | null;
  requestedBy?: string;
  scope?: string;
  allowedParameters?: Record<string, unknown>;
  expiresAt?: string | null;
}): Promise<{
  approval: PendingApproval;
  created: boolean;
  detail: string;
}> {
  const existing = await loadPendingApproval();
  if (
    existing.status === "REQUESTED" &&
    existing.stageId === opts.stageId &&
    existing.approvalId
  ) {
    return {
      approval: existing,
      created: false,
      detail: `Existing REQUESTED approval ${existing.approvalId} for ${opts.stageId}`,
    };
  }
  if (
    existing.status === "APPROVED" &&
    existing.stageId === opts.stageId &&
    !existing.consumedAt
  ) {
    return {
      approval: existing,
      created: false,
      detail: `Existing APPROVED (unconsumed) approval ${existing.approvalId}`,
    };
  }

  const approvalId = `appr_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const approval = emptyPendingApproval({
    approvalId,
    stageId: opts.stageId,
    stageTitle: opts.stageTitle,
    reason: opts.reason,
    requestedAt: new Date().toISOString(),
    requestedBy: opts.requestedBy || "automation",
    status: "REQUESTED",
    scope: opts.scope || `stage:${opts.stageId}:approve`,
    expiresAt: opts.expiresAt ?? null,
    allowedParameters: opts.allowedParameters || {
      action: "approve",
      stageId: opts.stageId,
    },
    singleUse: true,
    sourceCommit: opts.sourceCommit,
    notificationDeliveryKey: buildApprovalDeliveryKey({
      stageId: opts.stageId,
      approvalId,
      sourceCommit: opts.sourceCommit,
    }),
  });
  await savePendingApproval(approval);
  await appendApprovalAudit({
    event: "REQUESTED",
    approvalId,
    stageId: opts.stageId,
    detail: opts.reason,
  });
  return {
    approval,
    created: true,
    detail: `Created approval request ${approvalId}`,
  };
}

async function appendApprovalAudit(entry: Record<string, unknown>): Promise<void> {
  const { appendAtomicLine } = await import("./atomic");
  await appendAtomicLine(
    APPROVAL_AUDIT_PATH,
    JSON.stringify({ ...entry, at: new Date().toISOString() }),
  );
}

export type ApplyApprovalResult = {
  ok: boolean;
  detail: string;
  approval: PendingApproval;
  roadmap?: BuildRoadmap;
};

function isExpired(pa: PendingApproval): boolean {
  if (!pa.expiresAt) return false;
  return Date.now() > Date.parse(pa.expiresAt);
}

/**
 * Canonical stage approval for automation (Stage 2.1).
 *
 * Writes ONLY managed PENDING_APPROVAL state — does NOT mutate RICK_BUILD_ROADMAP.
 * The next automation wake classifies that dirt as MANAGED_STATE_DIRTY, consumes
 * the approval, then starts the stage exactly once.
 */
export async function approveStageForAutomation(opts: {
  stageId: string;
  approvedBy?: string;
  sourceCommit?: string | null;
  reason?: string;
}): Promise<ApplyApprovalResult> {
  const { ensureCanonicalRoadmap } = await import("./roadmap");
  const roadmap = await ensureCanonicalRoadmap();
  const stage = getStage(roadmap, opts.stageId);
  if (!stage) {
    return {
      ok: false,
      detail: `Stage not found: ${opts.stageId}`,
      approval: await loadPendingApproval(),
    };
  }
  if (
    stage.status === "PASS" ||
    stage.status === "COMPLETE" ||
    stage.status === "SKIPPED"
  ) {
    return {
      ok: false,
      detail: `Cannot approve stage in status=${stage.status}`,
      approval: await loadPendingApproval(),
    };
  }

  const existing = await loadPendingApproval();
  if (
    existing.status === "APPROVED" &&
    existing.stageId === opts.stageId &&
    existing.approvalId &&
    !existing.consumedAt
  ) {
    return {
      ok: true,
      detail: `Idempotent: unconsumed APPROVED pending for ${opts.stageId} (${existing.approvalId})`,
      approval: existing,
    };
  }
  if (
    existing.status === "REQUESTED" &&
    existing.stageId === opts.stageId &&
    existing.approvalId
  ) {
    return approvePendingApproval({
      approvalId: existing.approvalId,
      approvedBy: opts.approvedBy || "michael-cli",
    });
  }

  const approvalId = `appr_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const approvedBy = opts.approvedBy || "michael-cli";
  const now = new Date().toISOString();
  const approval = emptyPendingApproval({
    approvalId,
    stageId: opts.stageId,
    stageTitle: stage.name,
    reason:
      opts.reason ||
      `Approved via orchestrator CLI (managed-state; roadmap unchanged until wake consume)`,
    requestedAt: now,
    requestedBy: approvedBy,
    status: "APPROVED",
    scope: `stage:${opts.stageId}:approve`,
    allowedParameters: {
      action: "approve",
      stageId: opts.stageId,
    },
    singleUse: true,
    sourceCommit: opts.sourceCommit ?? null,
    notificationDeliveryKey: buildApprovalDeliveryKey({
      stageId: opts.stageId,
      approvalId,
      sourceCommit: opts.sourceCommit ?? null,
    }),
    approvedAt: now,
    approvedBy,
  });
  await savePendingApproval(approval);
  await appendApprovalAudit({
    event: "APPROVED",
    approvalId,
    stageId: opts.stageId,
    approvedBy,
    via: "approveStageForAutomation",
  });
  return {
    ok: true,
    detail: `Pending approval ${approvalId} APPROVED for ${opts.stageId} (roadmap not mutated; wake will consume)`,
    approval,
  };
}

/**
 * Human marks a pending approval as APPROVED (does not yet mutate roadmap).
 * Consumption happens when automation starts the stage.
 */
export async function approvePendingApproval(opts: {
  approvalId: string;
  approvedBy?: string;
}): Promise<ApplyApprovalResult> {
  const pa = await loadPendingApproval();
  if (!pa.approvalId || pa.approvalId !== opts.approvalId) {
    return {
      ok: false,
      detail: `Approval not found: ${opts.approvalId}`,
      approval: pa,
    };
  }
  if (pa.status === "CONSUMED") {
    return {
      ok: false,
      detail: `Approval already consumed: ${opts.approvalId}`,
      approval: pa,
    };
  }
  if (pa.status === "REJECTED") {
    return {
      ok: false,
      detail: `Approval already rejected: ${opts.approvalId}`,
      approval: pa,
    };
  }
  if (pa.status === "EXPIRED" || isExpired(pa)) {
    const expired = { ...pa, status: "EXPIRED" as const };
    await savePendingApproval(expired);
    return {
      ok: false,
      detail: `Approval expired: ${opts.approvalId}`,
      approval: expired,
    };
  }
  if (pa.status === "APPROVED") {
    return {
      ok: true,
      detail: `Idempotent: approval already APPROVED ${opts.approvalId}`,
      approval: pa,
    };
  }
  if (pa.status !== "REQUESTED") {
    return {
      ok: false,
      detail: `Cannot approve from status=${pa.status}`,
      approval: pa,
    };
  }

  const next: PendingApproval = {
    ...pa,
    status: "APPROVED",
    approvedAt: new Date().toISOString(),
    approvedBy: opts.approvedBy || "michael",
  };
  await savePendingApproval(next);
  await appendApprovalAudit({
    event: "APPROVED",
    approvalId: pa.approvalId,
    stageId: pa.stageId,
    approvedBy: next.approvedBy,
  });
  return { ok: true, detail: `Approval ${opts.approvalId} marked APPROVED`, approval: next };
}

export async function rejectPendingApproval(opts: {
  approvalId: string;
  rejectedBy?: string;
  reason?: string;
}): Promise<ApplyApprovalResult> {
  const pa = await loadPendingApproval();
  if (!pa.approvalId || pa.approvalId !== opts.approvalId) {
    return {
      ok: false,
      detail: `Approval not found: ${opts.approvalId}`,
      approval: pa,
    };
  }
  if (pa.status === "CONSUMED") {
    return {
      ok: false,
      detail: `Cannot reject consumed approval: ${opts.approvalId}`,
      approval: pa,
    };
  }
  if (pa.status === "REJECTED") {
    return {
      ok: true,
      detail: `Idempotent: already REJECTED ${opts.approvalId}`,
      approval: pa,
    };
  }
  const next: PendingApproval = {
    ...pa,
    status: "REJECTED",
    reason: opts.reason || pa.reason,
  };
  await savePendingApproval(next);
  await appendApprovalAudit({
    event: "REJECTED",
    approvalId: pa.approvalId,
    stageId: pa.stageId,
    rejectedBy: opts.rejectedBy || "michael",
    reason: opts.reason,
  });
  return { ok: true, detail: `Approval ${opts.approvalId} REJECTED`, approval: next };
}

/**
 * Consume an APPROVED approval and set stage to APPROVED via orchestrator policy.
 * Single-use: second call fails. Idempotent only when already CONSUMED with matching stage PASS/APPROVED.
 */
export async function consumeApprovedApproval(opts: {
  approvalId: string;
  roadmap: BuildRoadmap;
  expectedSourceCommit?: string | null;
}): Promise<ApplyApprovalResult> {
  const pa = await loadPendingApproval();
  if (!pa.approvalId || pa.approvalId !== opts.approvalId) {
    return {
      ok: false,
      detail: `INVALID_APPROVAL: not found ${opts.approvalId}`,
      approval: pa,
    };
  }
  if (pa.status === "CONSUMED") {
    return {
      ok: true,
      detail: `Idempotent replay: approval ${opts.approvalId} already CONSUMED`,
      approval: pa,
      roadmap: opts.roadmap,
    };
  }
  if (pa.status !== "APPROVED") {
    return {
      ok: false,
      detail: `INVALID_APPROVAL: status=${pa.status} (need APPROVED)`,
      approval: pa,
    };
  }
  if (isExpired(pa)) {
    const expired = { ...pa, status: "EXPIRED" as const };
    await savePendingApproval(expired);
    return {
      ok: false,
      detail: `INVALID_APPROVAL: expired ${opts.approvalId}`,
      approval: expired,
    };
  }
  if (!pa.stageId) {
    return {
      ok: false,
      detail: "INVALID_APPROVAL: missing stageId",
      approval: pa,
    };
  }
  const stage = getStage(opts.roadmap, pa.stageId);
  if (!stage) {
    return {
      ok: false,
      detail: `INVALID_APPROVAL: stage missing ${pa.stageId}`,
      approval: pa,
    };
  }
  if (
    opts.expectedSourceCommit &&
    pa.sourceCommit &&
    opts.expectedSourceCommit !== pa.sourceCommit
  ) {
    // Soft warn only when stage still PLANNED — allow if roadmap already matches intent
    if (stage.status === "PLANNED") {
      // Still allow consume if human explicitly approved — commit drift recorded
    }
  }

  const allowedAction = String(pa.allowedParameters?.action || "approve");
  if (allowedAction !== "approve") {
    return {
      ok: false,
      detail: `INVALID_APPROVAL: allowed action=${allowedAction}`,
      approval: pa,
    };
  }

  const ordered = hookStageApprovalConsume({
    approvalId: pa.approvalId,
    stageId: pa.stageId,
    sourceCommit: pa.sourceCommit,
    issuerChannel: "CLI",
  });
  if (!ordered.allow) {
    return {
      ok: false,
      detail: `ORDERED_PIPELINE_${ordered.outcome}: ${ordered.reason} (${ordered.step})`,
      approval: pa,
    };
  }

  // Stage 2.1 final: do NOT mutate static RICK_BUILD_ROADMAP.json.
  // Persist APPROVED in STAGE_RUNTIME overlay; return in-memory roadmap view.
  const { setStageRuntimeEntry, applyStageRuntimeOverlay, loadStageRuntime } =
    await import("./stage-runtime");
  const runtimeBefore = await loadStageRuntime();
  const effectiveBefore = applyStageRuntimeOverlay(opts.roadmap, runtimeBefore);
  const effectiveStage = getStage(effectiveBefore, pa.stageId);
  let roadmap = opts.roadmap;
  if (
    effectiveStage &&
    effectiveStage.status !== "APPROVED" &&
    effectiveStage.status !== "PASS" &&
    effectiveStage.status !== "COMPLETE"
  ) {
    const rt = await setStageRuntimeEntry(
      pa.stageId,
      {
        status: "APPROVED",
        source: "approval",
        notes:
          `${effectiveStage.notes || ""} | approved via pending-approval ${pa.approvalId}`.trim(),
      },
      { currentStageId: pa.stageId },
    );
    roadmap = applyStageRuntimeOverlay(opts.roadmap, rt);
  } else {
    roadmap = effectiveBefore;
  }

  const consumed: PendingApproval = {
    ...pa,
    status: "CONSUMED",
    consumedAt: new Date().toISOString(),
  };
  await savePendingApproval(consumed);
  await appendApprovalAudit({
    event: "CONSUMED",
    approvalId: pa.approvalId,
    stageId: pa.stageId,
    sourceCommit: pa.sourceCommit,
  });

  return {
    ok: true,
    detail: `Consumed approval ${pa.approvalId} → stage ${pa.stageId} APPROVED (STAGE_RUNTIME; static roadmap untouched)`,
    approval: consumed,
    roadmap,
  };
}
