/**
 * Deduped Discord notifications for Development Supervisor.
 * Format: NEXT STAGE READY
 */
import { randomUUID } from "node:crypto";
import {
  appendDeliveryAttempt,
  appendNotification,
  findNotificationByDeliveryKey,
} from "@/lib/rick-dev-orchestrator/notification-persistence";
import {
  createDiscordNotifier,
  type DiscordNotifier,
} from "@/lib/rick-dev-orchestrator/discord-notifier";
import type { StoredNotification } from "@/lib/rick-dev-orchestrator/notification-types";
import {
  loadSupervisorState,
  saveSupervisorState,
} from "./persistence";
import type { LinearStageIssue, NextStageSelection } from "./types";

export function nextStageReadyDeliveryKey(opts: {
  stageId: string;
  issueId: string;
  reviewId?: string | null;
}): string {
  return [
    "supervisor-next-stage-ready",
    opts.stageId,
    opts.issueId,
    opts.reviewId || "none",
  ].join("|");
}

export function formatNextStageReady(opts: {
  selection: NextStageSelection;
  issue: LinearStageIssue;
  previousStageId?: string | null;
  reviewId?: string | null;
}): string {
  return [
    "NEXT STAGE READY",
    "",
    `Next stage: ${opts.selection.nextStageTitle || opts.selection.nextStageId}`,
    `Stage id: ${opts.selection.nextStageId}`,
    `Canonical status: ${opts.selection.nextStageStatus}`,
    `Human gate: ${opts.selection.humanGate ? "YES" : "NO"}`,
    `Linear status: ${opts.issue.status}`,
    `Linear issue: ${opts.issue.issueId}`,
    `Risk: ${opts.selection.riskClass}`,
    `Previous stage: ${opts.previousStageId || "n/a"}`,
    `OpenAI review: ${opts.reviewId || opts.issue.openAIReviewId || "n/a"}`,
    "",
    `Reason: ${opts.selection.reason}`,
    "",
    "STOP — waiting for human approval. Do not start the next stage.",
  ].join("\n");
}

export type NotifyNextStageReadyResult = {
  sent: boolean;
  deduped: boolean;
  deliveryKey: string;
  notificationId: string | null;
  message: string;
  discordOk: boolean;
  detail: string;
};

export async function notifyNextStageReady(opts: {
  selection: NextStageSelection;
  issue: LinearStageIssue;
  previousStageId?: string | null;
  reviewId?: string | null;
  notifier?: DiscordNotifier;
}): Promise<NotifyNextStageReadyResult> {
  const stageId = opts.selection.nextStageId;
  if (!stageId) {
    return {
      sent: false,
      deduped: false,
      deliveryKey: "",
      notificationId: null,
      message: "",
      discordOk: false,
      detail: "No next stage id",
    };
  }

  const deliveryKey = nextStageReadyDeliveryKey({
    stageId,
    issueId: opts.issue.issueId,
    reviewId: opts.reviewId || opts.issue.openAIReviewId,
  });

  const existing = await findNotificationByDeliveryKey(deliveryKey);
  if (existing) {
    return {
      sent: false,
      deduped: true,
      deliveryKey,
      notificationId: existing.id,
      message: formatNextStageReady(opts),
      discordOk: true,
      detail: "DEDUPED — delivery key already recorded",
    };
  }

  const message = formatNextStageReady(opts);
  const notifier = opts.notifier || createDiscordNotifier();
  const discord = await notifier.send(message);

  const notificationId = `sup_notif_${randomUUID().slice(0, 12)}`;
  const stored: StoredNotification = {
    id: notificationId,
    payload: {
      stage: opts.selection.nextStageTitle || stageId,
      result: "HUMAN_ACTION_REQUIRED",
      stopReason: "NEXT_STAGE_READY_FOR_APPROVAL",
      smokeResult: "NOT_REQUIRED",
      auditResult: "NOT_REQUIRED",
      securityResult: "NOT_AVAILABLE",
      autonomyResult: "NOT_AVAILABLE",
      chatgptReviewNeeded: false,
      stopPacketPath: `(supervisor linear ${opts.issue.issueId})`,
      stageRunId: `supervisor_${stageId}`,
      notifiedAt: new Date().toISOString(),
      deliveryKey,
      humanActionRequired: true,
      nextStageEligibility: opts.selection.outcome,
      stageResult: "WAITING_HUMAN",
    },
    channel: "discord",
    createdAt: new Date().toISOString(),
    acknowledged: false,
    deliveryKey,
    deliveryAttempts: [],
  };
  await appendNotification(stored);
  await appendDeliveryAttempt(notificationId, {
    at: new Date().toISOString(),
    channel: "discord",
    mode: discord.mode,
    ok: discord.ok,
    detail: discord.detail,
  });

  const state = await loadSupervisorState();
  const keys = new Set(state.notificationState.lastDeliveryKeys || []);
  keys.add(deliveryKey);
  state.notificationState = {
    lastDeliveryKeys: [...keys].slice(-50),
  };
  await saveSupervisorState(state);

  return {
    sent: discord.ok,
    deduped: false,
    deliveryKey,
    notificationId,
    message,
    discordOk: discord.ok,
    detail: discord.detail,
  };
}
