/**
 * File-backed Linear handoff under .hermes/development/supervisor/linear/.
 * One issue per stageId. Human-gated stages → READY FOR APPROVAL (never auto APPROVED).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { loadStageSpec } from "@/lib/rick-dev-orchestrator/persistence";
import {
  ensureCanonicalRoadmap,
  getStage,
} from "@/lib/rick-dev-orchestrator/roadmap";
import { SUPERVISOR_LINEAR_DIR } from "./persistence";
import type {
  LinearIssueStatus,
  LinearStageIssue,
  NextStageSelection,
  RiskClass,
} from "./types";

function issuePath(stageId: string): string {
  const safe = stageId.replace(/[^a-zA-Z0-9._-]+/g, "_");
  return path.join(SUPERVISOR_LINEAR_DIR, `${safe}.json`);
}

async function ensureLinearDir(): Promise<void> {
  await fs.mkdir(SUPERVISOR_LINEAR_DIR, { recursive: true });
}

function stableIssueId(stageId: string): string {
  return `lin_${createHash("sha256").update(stageId).digest("hex").slice(0, 16)}`;
}

export async function loadLinearStageIssue(
  stageId: string,
): Promise<LinearStageIssue | null> {
  try {
    const raw = await fs.readFile(issuePath(stageId), "utf8");
    return JSON.parse(raw) as LinearStageIssue;
  } catch {
    return null;
  }
}

export async function saveLinearStageIssue(
  issue: LinearStageIssue,
): Promise<LinearStageIssue> {
  await ensureLinearDir();
  await writeAtomicJson(issuePath(issue.stageId), issue);
  return issue;
}

/**
 * Upsert one Linear issue per stageId.
 * humanGate → READY FOR APPROVAL. Never invents APPROVED.
 */
export async function upsertLinearStageIssue(opts: {
  selection: NextStageSelection;
  previousStageSummary?: string | null;
  openAIReviewId?: string | null;
  riskClass?: RiskClass;
}): Promise<{ issue: LinearStageIssue; created: boolean }> {
  const stageId = opts.selection.nextStageId;
  if (!stageId || opts.selection.outcome !== "NEXT_STAGE") {
    throw new Error("Cannot upsert Linear issue without NEXT_STAGE selection");
  }

  const existing = await loadLinearStageIssue(stageId);
  if (existing) {
    const updated: LinearStageIssue = {
      ...existing,
      title: opts.selection.nextStageTitle || existing.title,
      previousStageSummary:
        opts.previousStageSummary ?? existing.previousStageSummary,
      openAIReviewId: opts.openAIReviewId ?? existing.openAIReviewId,
      updatedAt: new Date().toISOString(),
    };
    // Preserve APPROVED / Done if human already moved it; never auto-downgrade to APPROVED.
    if (
      existing.status !== "APPROVED" &&
      existing.status !== "Done" &&
      existing.status !== "Canceled" &&
      opts.selection.humanGate
    ) {
      updated.status = "READY FOR APPROVAL";
      updated.humanApprovalRequired = true;
    }
    await saveLinearStageIssue(updated);
    return { issue: updated, created: false };
  }

  const roadmap = await ensureCanonicalRoadmap();
  const staged = getStage(roadmap, stageId);
  const spec = await loadStageSpec(stageId);

  const humanGate = opts.selection.humanGate;
  const status: LinearIssueStatus = humanGate
    ? "READY FOR APPROVAL"
    : "Todo";

  const issue: LinearStageIssue = {
    issueId: stableIssueId(stageId),
    stageId,
    title:
      opts.selection.nextStageTitle ||
      staged?.name ||
      spec?.name ||
      stageId,
    status,
    goal: spec?.goal || staged?.notes || opts.selection.reason,
    acceptanceCriteria: [
      ...(spec?.requirements || []).slice(0, 20),
      ...(spec?.deliverables || []).slice(0, 10),
    ],
    requiredCapabilities: (spec?.deliverables || []).slice(0, 20),
    forbiddenScope: (spec?.forbiddenWork || []).slice(0, 40),
    riskClass: opts.riskClass || opts.selection.riskClass,
    humanApprovalRequired: humanGate,
    previousStageSummary: opts.previousStageSummary ?? null,
    openAIReviewId: opts.openAIReviewId ?? null,
    canonicalStatus: opts.selection.nextStageStatus || "PLANNED",
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };

  await saveLinearStageIssue(issue);
  return { issue, created: true };
}

/** Simulate human marking Linear issue APPROVED (never auto-called by supervisor). */
export async function markLinearIssueApproved(opts: {
  stageId: string;
  approvalId?: string;
}): Promise<LinearStageIssue> {
  const existing = await loadLinearStageIssue(opts.stageId);
  if (!existing) {
    throw new Error(`No Linear issue for stage ${opts.stageId}`);
  }
  if (existing.status === "APPROVED" || existing.status === "Done") {
    return existing;
  }
  const updated: LinearStageIssue = {
    ...existing,
    status: "APPROVED",
    completionEvidence: {
      ...(existing.completionEvidence || {}),
      approvalId: opts.approvalId || `appr_${randomUUID().slice(0, 12)}`,
      approvedAt: new Date().toISOString(),
      source: "human-linear",
    },
    updatedAt: new Date().toISOString(),
  };
  await saveLinearStageIssue(updated);
  return updated;
}

export async function listLinearStageIssues(): Promise<LinearStageIssue[]> {
  await ensureLinearDir();
  const names = await fs.readdir(SUPERVISOR_LINEAR_DIR);
  const out: LinearStageIssue[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    try {
      const raw = await fs.readFile(
        path.join(SUPERVISOR_LINEAR_DIR, name),
        "utf8",
      );
      out.push(JSON.parse(raw) as LinearStageIssue);
    } catch {
      /* skip corrupt */
    }
  }
  return out;
}
