/**
 * Discord notifications for Stage 2.2 — auto-approval denied + merge required.
 * Persistent deliveryKey dedupe — no spam across wakes.
 */
import {
  createDiscordNotifier,
  type DiscordNotifier,
} from "./discord-notifier";
import {
  appendDeliveryAttempt,
  appendNotification,
  findNotificationByDeliveryKey,
} from "./notification-persistence";
import type { DevelopmentOutputManifest } from "./development-output";

export async function notifyAutoApprovalDenied(opts: {
  stageId: string;
  reason: string;
  blockingGates: string[];
  deliveryKey: string;
  prId?: string | null;
  notifier?: DiscordNotifier;
}): Promise<{ sent: boolean; deduped: boolean; detail: string }> {
  const existing = await findNotificationByDeliveryKey(opts.deliveryKey);
  if (existing) {
    await appendDeliveryAttempt(existing.id, {
      at: new Date().toISOString(),
      channel: "discord",
      mode: "FIXTURE",
      ok: true,
      detail: "auto-approval-denied already delivered",
    });
    return {
      sent: false,
      deduped: true,
      detail: `DEDUPED deliveryKey=${opts.deliveryKey.slice(0, 12)}`,
    };
  }

  const message = [
    "Rick Development Needs Approval",
    "",
    "Stage:",
    opts.stageId,
    "",
    "Reason:",
    opts.reason,
    "",
    "Blocking gates:",
    opts.blockingGates.join(", ") || "n/a",
    "",
    opts.prId ? `PR:\n${opts.prId}` : "PR:\nn/a",
    "",
    "AUTO-APPROVAL: DENIED",
  ].join("\n");

  const notifier = opts.notifier || createDiscordNotifier();
  const result = await notifier.send(message);
  await appendNotification({
    id: `notif_auto_appr_denied_${opts.deliveryKey.slice(0, 16)}`,
    createdAt: new Date().toISOString(),
    channel: "discord",
    acknowledged: false,
    deliveryKey: opts.deliveryKey,
    payload: {
      stage: opts.stageId,
      result: "HUMAN_ACTION_REQUIRED",
      stopReason: opts.reason || "AUTO_APPROVAL_DENIED",
      smokeResult: "NOT_REQUIRED",
      auditResult: "NOT_REQUIRED",
      securityResult: "NOT_AVAILABLE",
      autonomyResult: "NOT_AVAILABLE",
      chatgptReviewNeeded: true,
      stopPacketPath: "",
      stageRunId: opts.deliveryKey.slice(0, 24),
      notifiedAt: new Date().toISOString(),
      deliveryKey: opts.deliveryKey,
      humanActionRequired: true,
      nextStageEligibility: "WAITING_APPROVAL",
      prUrl: opts.prId || null,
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
  return {
    sent: result.ok,
    deduped: false,
    detail: result.detail,
  };
}

export async function notifyMergeRequired(opts: {
  manifest: DevelopmentOutputManifest;
  notifier?: DiscordNotifier;
}): Promise<{ sent: boolean; deduped: boolean; detail: string }> {
  const m = opts.manifest;
  const key =
    m.notificationDeliveryKey ||
    `merge-${m.stageId}-${m.prId}-${m.diffHash || "x"}`;
  const existing = await findNotificationByDeliveryKey(key);
  if (existing) {
    await appendDeliveryAttempt(existing.id, {
      at: new Date().toISOString(),
      channel: "discord",
      mode: "FIXTURE",
      ok: true,
      detail: "merge-required already delivered",
    });
    return {
      sent: false,
      deduped: true,
      detail: `DEDUPED deliveryKey=${key.slice(0, 12)}`,
    };
  }

  const testsPass = m.testResults.every((t) => t.result === "PASS");
  const message = [
    "Rick PR Ready",
    "",
    "Stage:",
    m.stageId || "unknown",
    "",
    "Tests:",
    testsPass ? "PASS" : "FAIL",
    "",
    "Review:",
    m.reviewDecision || "n/a",
    "",
    "Validation:",
    m.deterministicValidation || "n/a",
    "",
    "PR:",
    m.prId || m.prUrl || "unknown",
    "",
    "Action:",
    "Merge required",
  ].join("\n");

  const notifier = opts.notifier || createDiscordNotifier();
  const result = await notifier.send(message);
  await appendNotification({
    id: `notif_merge_${(m.prId || "x").replace(/[^a-zA-Z0-9_-]/g, "_")}`,
    createdAt: new Date().toISOString(),
    channel: "discord",
    acknowledged: false,
    deliveryKey: key,
    payload: {
      stage: m.stageId || "unknown",
      result: "HUMAN_ACTION_REQUIRED",
      stopReason: "MERGE_REQUIRED",
      smokeResult: testsPass ? "PASS" : "FAIL",
      auditResult: m.auditResults.every((a) => a.result === "PASS")
        ? "PASS"
        : "FAIL",
      securityResult: "NOT_AVAILABLE",
      autonomyResult: "NOT_AVAILABLE",
      chatgptReviewNeeded: false,
      stopPacketPath: "",
      stageRunId: m.runId || m.prId || "merge",
      notifiedAt: new Date().toISOString(),
      deliveryKey: key,
      humanActionRequired: true,
      nextStageEligibility: "WAITING_MERGE",
      prUrl: m.prUrl,
      branch: m.branch,
      automatedReviewResult: m.reviewDecision,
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
  return {
    sent: result.ok,
    deduped: false,
    detail: result.detail,
  };
}
