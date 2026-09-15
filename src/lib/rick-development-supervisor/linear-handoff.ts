/**
 * Linear handoff for Development Supervisor.
 * Production path: live Linear API (find/create/update by stageId) when configured.
 * File-backed adapter remains for fixtures/tests only.
 * Human-gated stages → READY FOR APPROVAL (never auto APPROVED).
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
import {
  createLiveLinearIssue,
  findLiveLinearIssueByStageId,
  linearApiKeyPresent,
  mapLinearStateToStatus,
  probeLinearLive,
  updateLiveLinearIssue,
  withStageMarker,
} from "./linear-live-client";
import { SUPERVISOR_LINEAR_DIR } from "./persistence";
import type {
  IntegrationStatus,
  LinearIssueStatus,
  LinearProviderMode,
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

function buildIssueBody(opts: {
  selection: NextStageSelection;
  previousStageSummary?: string | null;
  openAIReviewId?: string | null;
  goal: string;
  acceptanceCriteria: string[];
  requiredCapabilities: string[];
  forbiddenScope: string[];
}): string {
  return [
    opts.goal,
    "",
    "## Acceptance criteria",
    ...opts.acceptanceCriteria.map((c) => `- ${c}`),
    "",
    "## Required capabilities",
    ...opts.requiredCapabilities.map((c) => `- ${c}`),
    "",
    "## Forbidden scope",
    ...opts.forbiddenScope.map((c) => `- ${c}`),
    "",
    `Canonical status: ${opts.selection.nextStageStatus || "PLANNED"}`,
    `Human gate: ${opts.selection.humanGate ? "YES" : "NO"}`,
    `Risk: ${opts.selection.riskClass}`,
    `Previous stage: ${opts.previousStageSummary || "n/a"}`,
    `OpenAI review: ${opts.openAIReviewId || "n/a"}`,
    "",
    "Do NOT start this stage until Linear status is APPROVED by Michael.",
  ].join("\n");
}

/** File-backed upsert — fixtures / tests only. */
export async function upsertLinearStageIssueFile(opts: {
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
      provider: existing.provider || "file",
      updatedAt: new Date().toISOString(),
    };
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
    provider: "file",
    identifier: null,
    issueUrl: null,
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
  await saveLinearStageIssue(issue);
  return { issue, created: true };
}

export type UpsertLinearResult = {
  issue: LinearStageIssue | null;
  created: boolean;
  provider: LinearProviderMode | null;
  integrationStatus: IntegrationStatus;
  detail: string;
  duplicateAvoided: boolean;
};

/**
 * Production upsert: prefer live Linear; never duplicate by stageId.
 * Falls back to file only when forceFile=true (fixtures).
 * When live is required and unavailable → BLOCKED_EXTERNAL_INTEGRATION.
 */
export async function upsertLinearStageIssue(opts: {
  selection: NextStageSelection;
  previousStageSummary?: string | null;
  openAIReviewId?: string | null;
  riskClass?: RiskClass;
  /** Force file adapter (smoke/fixtures). */
  forceFile?: boolean;
  /** Production closeout: require live Linear. */
  requireLive?: boolean;
}): Promise<UpsertLinearResult> {
  if (opts.forceFile || process.env.RICK_SUPERVISOR_LINEAR_FILE === "1") {
    const file = await upsertLinearStageIssueFile(opts);
    return {
      issue: file.issue,
      created: file.created,
      provider: "file",
      integrationStatus: "FIXTURE",
      detail: "File-backed Linear adapter (fixture)",
      duplicateAvoided: !file.created,
    };
  }

  const preferLive =
    opts.requireLive === true ||
    process.env.RICK_SUPERVISOR_LINEAR_LIVE === "1" ||
    linearApiKeyPresent();

  if (!preferLive) {
    if (opts.requireLive) {
      return {
        issue: null,
        created: false,
        provider: null,
        integrationStatus: "BLOCKED_EXTERNAL_INTEGRATION",
        detail: "LINEAR_API_KEY absent — live Linear required",
        duplicateAvoided: false,
      };
    }
    const file = await upsertLinearStageIssueFile(opts);
    return {
      issue: file.issue,
      created: file.created,
      provider: "file",
      integrationStatus: "FIXTURE",
      detail: "Live Linear not configured — file adapter",
      duplicateAvoided: !file.created,
    };
  }

  const stageId = opts.selection.nextStageId;
  if (!stageId || opts.selection.outcome !== "NEXT_STAGE") {
    return {
      issue: null,
      created: false,
      provider: null,
      integrationStatus: "NOT_CONFIGURED",
      detail: "No NEXT_STAGE selection",
      duplicateAvoided: false,
    };
  }

  const probe = await probeLinearLive();
  if (!probe.configured) {
    return {
      issue: null,
      created: false,
      provider: null,
      integrationStatus: opts.requireLive
        ? "BLOCKED_EXTERNAL_INTEGRATION"
        : "NOT_CONFIGURED",
      detail: opts.requireLive
        ? `Live Linear required but not configured: ${probe.detail}`
        : probe.detail,
      duplicateAvoided: false,
    };
  }
  if (!probe.reachable) {
    return {
      issue: null,
      created: false,
      provider: null,
      integrationStatus: "BLOCKED_EXTERNAL_INTEGRATION",
      detail: probe.detail,
      duplicateAvoided: false,
    };
  }

  const roadmap = await ensureCanonicalRoadmap();
  const staged = getStage(roadmap, stageId);
  const spec = await loadStageSpec(stageId);
  const title =
    opts.selection.nextStageTitle ||
    staged?.name ||
    spec?.name ||
    stageId;
  const goal = spec?.goal || staged?.notes || opts.selection.reason;
  const acceptanceCriteria = [
    ...(spec?.requirements || []).slice(0, 20),
    ...(spec?.deliverables || []).slice(0, 10),
  ];
  const requiredCapabilities = (spec?.deliverables || []).slice(0, 20);
  const forbiddenScope = (spec?.forbiddenWork || []).slice(0, 40);
  const description = withStageMarker(
    buildIssueBody({
      selection: opts.selection,
      previousStageSummary: opts.previousStageSummary,
      openAIReviewId: opts.openAIReviewId,
      goal,
      acceptanceCriteria,
      requiredCapabilities,
      forbiddenScope,
    }),
    stageId,
  );

  const found = await findLiveLinearIssueByStageId(stageId, title);
  if (!found.ok) {
    return {
      issue: null,
      created: false,
      provider: null,
      integrationStatus:
        found.status === "BLOCKED_EXTERNAL_INTEGRATION"
          ? "BLOCKED_EXTERNAL_INTEGRATION"
          : found.status === "NOT_CONFIGURED"
            ? "NOT_CONFIGURED"
            : "BLOCKED_EXTERNAL_INTEGRATION",
      detail: found.detail,
      duplicateAvoided: false,
    };
  }

  let live = found.value;
  let created = false;
  if (live) {
    const updated = await updateLiveLinearIssue({
      issueId: live.id,
      title,
      description,
      setReadyForApproval: opts.selection.humanGate,
    });
    if (!updated.ok) {
      return {
        issue: null,
        created: false,
        provider: null,
        integrationStatus: "BLOCKED_EXTERNAL_INTEGRATION",
        detail: updated.detail,
        duplicateAvoided: true,
      };
    }
    live = updated.value;
  } else {
    const createdRes = await createLiveLinearIssue({
      stageId,
      title,
      description,
      readyForApproval: opts.selection.humanGate,
    });
    if (!createdRes.ok) {
      return {
        issue: null,
        created: false,
        provider: null,
        integrationStatus: "BLOCKED_EXTERNAL_INTEGRATION",
        detail: createdRes.detail,
        duplicateAvoided: false,
      };
    }
    live = createdRes.value;
    created = true;
  }

  const status = mapLinearStateToStatus(live.stateName, live.stateType);
  const issue: LinearStageIssue = {
    issueId: live.id,
    stageId,
    title: live.title,
    status: opts.selection.humanGate ? "READY FOR APPROVAL" : status,
    goal,
    acceptanceCriteria,
    requiredCapabilities,
    forbiddenScope,
    riskClass: opts.riskClass || opts.selection.riskClass,
    humanApprovalRequired: opts.selection.humanGate,
    previousStageSummary: opts.previousStageSummary ?? null,
    openAIReviewId: opts.openAIReviewId ?? null,
    canonicalStatus: opts.selection.nextStageStatus || "PLANNED",
    provider: "live",
    identifier: live.identifier,
    issueUrl: live.url,
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
  await saveLinearStageIssue(issue);
  return {
    issue,
    created,
    provider: "live",
    integrationStatus: "PASS",
    detail: created
      ? `Created live Linear ${live.identifier}`
      : `Updated live Linear ${live.identifier} (no duplicate)`,
    duplicateAvoided: !created,
  };
}

/** Mark Done after verified PASS (live when possible). */
export async function markLinearIssueDone(opts: {
  stageId: string;
  evidence?: Record<string, unknown>;
}): Promise<UpsertLinearResult> {
  const existing = await loadLinearStageIssue(opts.stageId);
  if (!existing) {
    return {
      issue: null,
      created: false,
      provider: null,
      integrationStatus: "NOT_CONFIGURED",
      detail: `No Linear issue for ${opts.stageId}`,
      duplicateAvoided: false,
    };
  }
  if (existing.provider === "live" && existing.issueId) {
    const live = await updateLiveLinearIssue({
      issueId: existing.issueId,
      setDone: true,
    });
    if (!live.ok) {
      return {
        issue: existing,
        created: false,
        provider: "live",
        integrationStatus: "BLOCKED_EXTERNAL_INTEGRATION",
        detail: live.detail,
        duplicateAvoided: true,
      };
    }
    const updated: LinearStageIssue = {
      ...existing,
      status: "Done",
      identifier: live.value.identifier,
      issueUrl: live.value.url,
      completionEvidence: {
        ...(existing.completionEvidence || {}),
        ...(opts.evidence || {}),
        doneAt: new Date().toISOString(),
      },
      updatedAt: new Date().toISOString(),
    };
    await saveLinearStageIssue(updated);
    return {
      issue: updated,
      created: false,
      provider: "live",
      integrationStatus: "PASS",
      detail: `Live Linear ${live.value.identifier} → Done`,
      duplicateAvoided: true,
    };
  }
  const updated: LinearStageIssue = {
    ...existing,
    status: "Done",
    completionEvidence: {
      ...(existing.completionEvidence || {}),
      ...(opts.evidence || {}),
      doneAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };
  await saveLinearStageIssue(updated);
  return {
    issue: updated,
    created: false,
    provider: existing.provider || "file",
    integrationStatus: existing.provider === "live" ? "PASS" : "FIXTURE",
    detail: "File Linear → Done",
    duplicateAvoided: true,
  };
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
