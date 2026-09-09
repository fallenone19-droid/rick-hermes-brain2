/**
 * Discord one-shot human approval handoff (persistent deliveryKey dedupe).
 */
import type { PendingApproval } from "./pending-approval";
import {
  createDiscordNotifier,
  type DiscordNotifier,
} from "./discord-notifier";
import {
  appendDeliveryAttempt,
  appendNotification,
  findNotificationByDeliveryKey,
} from "./notification-persistence";

export async function notifyApprovalRequired(opts: {
  approval: PendingApproval;
  commit: string | null;
  notifier?: DiscordNotifier;
}): Promise<{
  sent: boolean;
  deduped: boolean;
  detail: string;
}> {
  const a = opts.approval;
  if (!a.approvalId || !a.stageId || !a.notificationDeliveryKey) {
    return { sent: false, deduped: false, detail: "incomplete approval" };
  }
  const existing = await findNotificationByDeliveryKey(
    a.notificationDeliveryKey,
  );
  if (existing) {
    await appendDeliveryAttempt(existing.id, {
      at: new Date().toISOString(),
      channel: "discord",
      mode: "FIXTURE",
      ok: true,
      detail: "approval-required already delivered",
    });
    return {
      sent: false,
      deduped: true,
      detail: `DEDUPED deliveryKey=${a.notificationDeliveryKey.slice(0, 12)}`,
    };
  }

  const message = [
    "Rick Development Approval Required",
    "",
    "Stage:",
    a.stageId,
    "",
    "Status:",
    "PLANNED / awaiting approval",
    "",
    "Reason:",
    a.reason || "Human roadmap approval required",
    "",
    "Approval ID:",
    a.approvalId,
    "",
    "Commit:",
    opts.commit || "unknown",
    "",
    "Next action:",
    "Approve or reject this canonical request.",
    "",
    `npm run dev-orchestrator:approve -- --approval-id=${a.approvalId}`,
    `npm run dev-orchestrator:reject -- --approval-id=${a.approvalId}`,
  ].join("\n");

  const notifier = opts.notifier || createDiscordNotifier();
  const result = await notifier.send(message);

  await appendNotification({
    id: `notif_approval_${a.approvalId}`,
    createdAt: new Date().toISOString(),
    channel: "discord",
    acknowledged: false,
    deliveryKey: a.notificationDeliveryKey,
    payload: {
      stage: a.stageId,
      result: "HUMAN_ACTION_REQUIRED",
      stopReason: a.reason || "APPROVAL_REQUIRED",
      smokeResult: "NOT_REQUIRED",
      auditResult: "NOT_REQUIRED",
      securityResult: "NOT_AVAILABLE",
      autonomyResult: "NOT_AVAILABLE",
      chatgptReviewNeeded: true,
      stopPacketPath: "",
      stageRunId: a.approvalId,
      notifiedAt: new Date().toISOString(),
      deliveryKey: a.notificationDeliveryKey,
      humanActionRequired: true,
      nextStageEligibility: "WAITING_APPROVAL",
    },
    deliveryAttempts: [
      {
        at: new Date().toISOString(),
        channel: "discord",
        mode: result.mode,
        ok: result.ok,
        detail: result.detail,
      },
    ],
  });

  if (!result.ok) {
    return {
      sent: false,
      deduped: false,
      detail: `Discord send failed: ${result.detail}`,
    };
  }
  return {
    sent: true,
    deduped: false,
    detail: `Discord approval alert sent for ${a.stageId}`,
  };
}
