/**
 * Auto-approval issuer — persists AUTO_POLICY approvals into STAGE_RUNTIME.
 * Does NOT mutate static RICK_BUILD_ROADMAP.json.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { writeAtomicJson, appendAtomicLine } from "./atomic";
import {
  AUTO_APPROVAL_POLICY_VERSION,
  type AutoApprovalEligibilityResult,
} from "./auto-approval-policy";
import type { BuildRoadmap } from "./contracts";
import { DEV_ROOT, readJson } from "./persistence";
import { APPROVAL_AUDIT_PATH } from "./pending-approval";
import { getStage } from "./roadmap";
import {
  applyStageRuntimeOverlay,
  loadStageRuntime,
  setStageRuntimeEntry,
} from "./stage-runtime";
import { hookAutoPolicyProgressionIssued } from "@/lib/rick-approval-gate-ordering/hooks";

export const AUTO_APPROVAL_LEDGER_PATH = path.join(
  DEV_ROOT,
  "AUTO_APPROVAL_LEDGER.jsonl",
);

export type AutoApprovalRecord = {
  approvalId: string;
  stageId: string;
  approvalType: "AUTO_POLICY";
  priorStageId: string | null;
  priorReviewId: string | null;
  deterministicValidationId: string | null;
  policyVersion: string;
  roadmapHash: string;
  stageSpecHash: string;
  sourceCommit: string;
  eligibilityReasons: string[];
  approvedAt: string;
  consumedAt: string | null;
  singleUse: true;
  status: "ISSUED" | "CONSUMED" | "EXPIRED";
};

export type IssueAutoApprovalResult = {
  ok: boolean;
  detail: string;
  record: AutoApprovalRecord | null;
  roadmap?: BuildRoadmap;
  idempotentReplay?: boolean;
};

async function appendLedger(record: AutoApprovalRecord): Promise<void> {
  await appendAtomicLine(
    AUTO_APPROVAL_LEDGER_PATH,
    JSON.stringify(record),
  );
  await appendAtomicLine(
    APPROVAL_AUDIT_PATH,
    JSON.stringify({
      event: "AUTO_POLICY_APPROVED",
      ...record,
      at: new Date().toISOString(),
    }),
  );
}

export async function findAutoApprovalForStage(
  stageId: string,
): Promise<AutoApprovalRecord | null> {
  try {
    const fs = await import("node:fs/promises");
    const raw = await fs.readFile(AUTO_APPROVAL_LEDGER_PATH, "utf8");
    const lines = raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const row = JSON.parse(lines[i]!) as AutoApprovalRecord;
        if (row.stageId === stageId && row.approvalType === "AUTO_POLICY") {
          return row;
        }
      } catch {
        /* skip */
      }
    }
  } catch {
    /* missing */
  }
  return null;
}

/**
 * Issue a bounded single-use auto-approval and promote stage in STAGE_RUNTIME.
 * Idempotent: if already ISSUED/CONSUMED for same stage+hashes, replay safely.
 */
export async function issueAutoApproval(opts: {
  roadmap: BuildRoadmap;
  eligibility: AutoApprovalEligibilityResult;
  priorStageId: string | null;
  priorReviewId: string | null;
  deterministicValidationId: string | null;
}): Promise<IssueAutoApprovalResult> {
  const { eligibility } = opts;
  if (!eligibility.eligible) {
    return {
      ok: false,
      detail: `AUTO APPROVAL DENIED: ${eligibility.blockingGates.join(",")}`,
      record: null,
    };
  }

  const existing = await findAutoApprovalForStage(eligibility.stageId);
  if (
    existing &&
    existing.roadmapHash === eligibility.roadmapHash &&
    existing.stageSpecHash === eligibility.stageSpecHash &&
    existing.sourceCommit === eligibility.sourceCommit
  ) {
    // Idempotent replay — ensure runtime still APPROVED/PASS
    const rt = await loadStageRuntime();
    const roadmap = applyStageRuntimeOverlay(opts.roadmap, rt);
    const st = getStage(roadmap, eligibility.stageId);
    if (st && (st.status === "APPROVED" || st.status === "PASS" || st.status === "COMPLETE")) {
      return {
        ok: true,
        detail: `Idempotent replay: auto-approval ${existing.approvalId} already recorded`,
        record: existing,
        roadmap,
        idempotentReplay: true,
      };
    }
  }

  const stage = getStage(opts.roadmap, eligibility.stageId);
  if (!stage) {
    return {
      ok: false,
      detail: `Stage missing: ${eligibility.stageId}`,
      record: null,
    };
  }
  if (stage.status !== "PLANNED" && stage.status !== "APPROVED") {
    return {
      ok: false,
      detail: `Cannot auto-approve from status=${stage.status}`,
      record: null,
    };
  }

  const approvalId = `auto_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const ordered = hookAutoPolicyProgressionIssued({
    approvalId,
    stageId: eligibility.stageId,
    sourceCommit: eligibility.sourceCommit,
  });
  if (!ordered.allow) {
    return {
      ok: false,
      detail: `ORDERED_PIPELINE_${ordered.outcome}: ${ordered.reason}`,
      record: null,
    };
  }
  const now = new Date().toISOString();
  const record: AutoApprovalRecord = {
    approvalId,
    stageId: eligibility.stageId,
    approvalType: "AUTO_POLICY",
    priorStageId: opts.priorStageId,
    priorReviewId: opts.priorReviewId,
    deterministicValidationId: opts.deterministicValidationId,
    policyVersion: eligibility.policyVersion || AUTO_APPROVAL_POLICY_VERSION,
    roadmapHash: eligibility.roadmapHash,
    stageSpecHash: eligibility.stageSpecHash,
    sourceCommit: eligibility.sourceCommit,
    eligibilityReasons: eligibility.reasons,
    approvedAt: now,
    consumedAt: now,
    singleUse: true,
    status: "CONSUMED",
  };

  const rt = await setStageRuntimeEntry(
    eligibility.stageId,
    {
      status: "APPROVED",
      source: "approval",
      notes: `${stage.notes || ""} | AUTO_POLICY ${approvalId}`.trim(),
    },
    { currentStageId: eligibility.stageId },
  );
  const roadmap = applyStageRuntimeOverlay(opts.roadmap, rt);
  await appendLedger(record);

  return {
    ok: true,
    detail: `AUTO_POLICY approved ${eligibility.stageId} (${approvalId})`,
    record,
    roadmap,
    idempotentReplay: false,
  };
}

/** Test helper — clear ledger */
export async function __resetAutoApprovalLedger(): Promise<void> {
  const fs = await import("node:fs/promises");
  try {
    await fs.unlink(AUTO_APPROVAL_LEDGER_PATH);
  } catch {
    /* ok */
  }
  void writeAtomicJson;
  void readJson;
}
