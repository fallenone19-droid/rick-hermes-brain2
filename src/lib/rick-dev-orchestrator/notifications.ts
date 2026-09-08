/**
 * Notification policy + dispatch for Development Orchestrator.
 * Adapter: contracts StageRun (runId/stageId) + StopPacket → inbox + Discord.
 * Silent while RUNNING. Notify only on NOTIFY_STOP_RESULTS.
 * Discord dedupe is persistent (deliveryKey) — survives restart / retry / resume.
 */
import { createHash } from "node:crypto";
import { raiseAttention } from "@/lib/rick-scout/attention";
import type { CommandResult, StageRun, StopPacket } from "./contracts";
import {
  createDiscordNotifier,
  type DiscordNotifier,
} from "./discord-notifier";
import {
  appendDeliveryAttempt,
  appendNotification,
  findNotificationByDeliveryKey,
  findNotificationByRunResult,
} from "./notification-persistence";
import {
  NOTIFY_STOP_RESULTS,
  type CheckResult,
  type NotificationDispatchResult,
  type NotifyStopResult,
  type OrchestratorNotificationPayload,
} from "./notification-types";

export type NotifyStageStopInput = {
  run: StageRun;
  packet?: StopPacket | null;
  stageName?: string;
  lane?: string;
  stopPacketPath?: string;
  /** Optional Stage 2 fields */
  automatedReviewResult?: string | null;
  prUrl?: string | null;
  nextStageEligibility?: string | null;
  notifier?: DiscordNotifier;
};

const DISCORD_DESTINATION = "discord";

function isNotifyStop(status: string): status is NotifyStopResult {
  return (NOTIFY_STOP_RESULTS as readonly string[]).includes(status);
}

function asCheck(v: CheckResult | null | undefined): CheckResult {
  return v ?? "NOT_AVAILABLE";
}

/** Map StageRun command results → check field (empty = NOT_REQUIRED). */
export function checksFromCommandResults(
  results: CommandResult[] | null | undefined,
): CheckResult {
  if (!results || results.length === 0) return "NOT_REQUIRED";
  if (results.every((r) => r.ok)) return "PASS";
  if (results.some((r) => !r.ok)) return "FAIL";
  return "UNKNOWN";
}

/** Map STOP packet named command results → check field. */
export function checksFromPacketNamedResults(
  results: Array<{ command: string; result: string }> | null | undefined,
): CheckResult | null {
  if (!results || results.length === 0) return null;
  const parsed = results.map((r) => parseCheckText(r.result));
  if (parsed.every((p) => p === "PASS")) return "PASS";
  if (parsed.some((p) => p === "FAIL")) return "FAIL";
  if (parsed.every((p) => p === "SKIPPED" || p === "NOT_REQUIRED")) {
    return "NOT_REQUIRED";
  }
  if (parsed.some((p) => p === "NOT_AVAILABLE" || p === "UNKNOWN")) {
    return parsed.find((p) => p === "FAIL") ? "FAIL" : "UNKNOWN";
  }
  return "UNKNOWN";
}

export function parseCheckText(text: string | null | undefined): CheckResult {
  if (!text || !text.trim()) return "NOT_AVAILABLE";
  const t = text.toUpperCase().trim();
  if (
    t === "NOT_REQUIRED" ||
    t === "NOT REQUIRED" ||
    t.includes("NOT_REQUIRED")
  ) {
    return "NOT_REQUIRED";
  }
  if (
    t === "NOT_AVAILABLE" ||
    t === "NOT AVAILABLE" ||
    t === "N/A" ||
    t === "NA" ||
    /\bNOT[\s_-]?RUN\b/.test(t) ||
    t.includes("NOT RUN")
  ) {
    return "NOT_AVAILABLE";
  }
  if (t.includes("PASS") || t === "OK") return "PASS";
  if (t.includes("FAIL")) return "FAIL";
  if (t.includes("SKIP")) return "SKIPPED";
  return "UNKNOWN";
}

/**
 * Canonical STOP packet hash for persistent Discord dedupe.
 * Includes runId + material status/evidence. Excludes volatile notify paths.
 */
export function hashStopPacket(packet: StopPacket): string {
  const canonical = {
    stage: packet.stage,
    lane: packet.lane,
    runId: packet.runId,
    status: packet.status,
    stageResult: packet.stageResult,
    stopReason: packet.stopReason,
    whatChanged: packet.whatChanged,
    filesChanged: [...packet.filesChanged].sort(),
    smokeResults: packet.smokeResults,
    auditResults: packet.auditResults,
    regressionResults: packet.regressionResults,
    michaelActionRequired: packet.michaelActionRequired,
    chatgptReviewNeeded: packet.chatgptReviewNeeded,
    nextStageProposed: packet.nextStageProposed,
    autoContinueEligible: packet.autoContinueEligible,
    safetyState: packet.safetyState,
    evidenceSummary: packet.evidenceSummary,
    knownBlockers: packet.knownBlockers,
    biggestRemainingGap: packet.biggestRemainingGap,
  };
  return createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}

/** Stable delivery key: stageId + stopPacketHash + notificationType + destination. */
export function buildDeliveryKey(opts: {
  stageId: string;
  stopPacketHash: string;
  notificationType: string;
  destination?: string;
}): string {
  const destination = opts.destination || DISCORD_DESTINATION;
  return createHash("sha256")
    .update(
      [
        opts.stageId,
        opts.stopPacketHash,
        opts.notificationType,
        destination,
      ].join("|"),
    )
    .digest("hex");
}

/** Fallback hash when no STOP packet is provided (run-identity based). */
function hashRunFallback(run: StageRun, result: NotifyStopResult): string {
  const canonical = {
    runId: run.runId,
    stageId: run.stageId,
    status: run.status,
    stageResult: run.stageResult,
    stopReason: run.stopReason,
    smoke: run.smokeResults.map((r) => ({
      c: r.command,
      ok: r.ok,
      e: r.exitCode,
    })),
    audit: run.auditResults.map((r) => ({
      c: r.command,
      ok: r.ok,
      e: r.exitCode,
    })),
    regression: run.regressionResults.map((r) => ({
      c: r.command,
      ok: r.ok,
      e: r.exitCode,
    })),
    result,
  };
  return createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}

function hasHumanAction(
  run: StageRun,
  packet?: StopPacket | null,
): boolean {
  const actions =
    packet?.michaelActionRequired?.length
      ? packet.michaelActionRequired
      : run.michaelActionRequired;
  if (!actions || actions.length === 0) return false;
  return actions.some((a) => a.trim().toUpperCase() !== "NONE");
}

/**
 * Map current StageRun status + stopReason → notify result, or null if silent.
 */
export function resolveNotifyResult(
  run: StageRun,
  packet?: StopPacket | null,
): NotifyStopResult | null {
  const status = (packet?.status || run.status || "").toUpperCase();
  const reason = (packet?.stopReason || run.stopReason || "").toUpperCase();

  if (
    status === "RUNNING" ||
    status === "PENDING" ||
    status === "VERIFYING" ||
    status === "PLANNED" ||
    status === "APPROVED"
  ) {
    return null;
  }

  if (status === "FAIL") return "FAIL";

  if (status === "PAUSED_RECOVERABLE") {
    if (reason === "USAGE_LIMIT") return "USAGE_LIMIT";
    if (reason === "PROVIDER_QUOTA_EXHAUSTED") return "PROVIDER_QUOTA_EXHAUSTED";
    if (reason === "RATE_LIMITED") return "RATE_LIMITED";
    return "PAUSED_RECOVERABLE";
  }

  if (status === "BLOCKED") {
    if (
      reason.includes("EXTERNAL_SETUP") ||
      reason === "EXTERNAL_SETUP_REQUIRED"
    ) {
      return "EXTERNAL_SETUP_REQUIRED";
    }
    if (
      reason.includes("HARDWARE") ||
      reason === "HARDWARE_NOT_CONFIRMED"
    ) {
      return "HARDWARE_GATE";
    }
    if (
      reason.includes("MONEY") ||
      reason === "INFRASTRUCTURE_MONEY_GATE_NOT_CLEARED"
    ) {
      return "MONEY_GATE";
    }
    return "BLOCKED";
  }

  if (status === "REVIEW_REQUIRED") return "REVIEW_REQUIRED";

  // Gate reasons that may land as BLOCKED/FAIL already handled; also map raw reasons
  if (reason === "EXTERNAL_SETUP_REQUIRED") return "EXTERNAL_SETUP_REQUIRED";
  if (reason === "HARDWARE_NOT_CONFIRMED") return "HARDWARE_GATE";
  if (reason === "INFRASTRUCTURE_MONEY_GATE_NOT_CLEARED") return "MONEY_GATE";

  if (hasHumanAction(run, packet)) return "HUMAN_ACTION_REQUIRED";

  // Ordinary PASS (and similar) — silent
  if (status === "PASS" || status === "COMPLETE" || status === "SKIPPED") {
    return null;
  }

  if (isNotifyStop(status)) return status;

  return null;
}

export function shouldNotify(
  run: StageRun | null | undefined,
  packet?: StopPacket | null,
): {
  notify: boolean;
  reason: NotificationDispatchResult["reason"];
  result?: NotifyStopResult;
} {
  if (!run || !run.runId) {
    return { notify: false, reason: "INVALID_RUN" };
  }
  const status = (packet?.status || run.status || "").toUpperCase();
  if (
    status === "RUNNING" ||
    status === "PENDING" ||
    status === "VERIFYING"
  ) {
    return { notify: false, reason: "SILENT_RUNNING" };
  }
  const result = resolveNotifyResult(run, packet);
  if (!result) {
    return { notify: false, reason: "SILENT_NON_STOP" };
  }
  return { notify: true, reason: "SENT", result };
}

/**
 * Populate smoke/audit/security/autonomy from persisted StageRun + STOP packet.
 * Prefer packet evidence when present. Never invent PASS.
 */
export function mapChecks(
  run: StageRun,
  packet?: StopPacket | null,
): {
  smoke: CheckResult;
  audit: CheckResult;
  security: CheckResult;
  autonomy: CheckResult;
} {
  const smokePacket = checksFromPacketNamedResults(packet?.smokeResults);
  const auditPacket = checksFromPacketNamedResults(packet?.auditResults);
  const smoke = smokePacket ?? checksFromCommandResults(run.smokeResults);
  const audit = auditPacket ?? checksFromCommandResults(run.auditResults);

  let security: CheckResult = "NOT_AVAILABLE";
  let autonomy: CheckResult = "NOT_AVAILABLE";

  if (packet?.regressionResults) {
    security = parseCheckText(packet.regressionResults.security);
    autonomy = parseCheckText(packet.regressionResults.autonomy);
  } else if (run.regressionResults?.length) {
    const sec = run.regressionResults.filter((r) =>
      /security|cyber/i.test(r.command),
    );
    const aut = run.regressionResults.filter((r) =>
      /autonomy/i.test(r.command),
    );
    security = sec.length
      ? checksFromCommandResults(sec)
      : "NOT_AVAILABLE";
    autonomy = aut.length
      ? checksFromCommandResults(aut)
      : "NOT_AVAILABLE";
  }

  return { smoke, audit, security, autonomy };
}

export function buildNotificationPayload(
  input: NotifyStageStopInput,
  result: NotifyStopResult,
  stopPacketPath: string,
): OrchestratorNotificationPayload {
  const { run, packet, stageName, lane } = input;
  const checks = mapChecks(run, packet);
  const chatgptReviewNeeded =
    packet?.chatgptReviewNeeded === "YES" ||
    result === "REVIEW_REQUIRED" ||
    result === "MONEY_GATE" ||
    result === "HARDWARE_GATE" ||
    result === "EXTERNAL_SETUP_REQUIRED" ||
    result === "HUMAN_ACTION_REQUIRED";

  const humanActionRequired =
    hasHumanAction(run, packet) ||
    result === "HUMAN_ACTION_REQUIRED" ||
    chatgptReviewNeeded;

  const stopPacketHash = packet
    ? hashStopPacket(packet)
    : hashRunFallback(run, result);
  const deliveryKey = buildDeliveryKey({
    stageId: run.stageId,
    stopPacketHash,
    notificationType: result,
    destination: DISCORD_DESTINATION,
  });

  return {
    stage: stageName || packet?.stage || run.stageId,
    result,
    stopReason:
      (packet?.stopReason || run.stopReason || "").toString().trim() ||
      `Stage stopped with ${result}`,
    smokeResult: asCheck(checks.smoke),
    auditResult: asCheck(checks.audit),
    securityResult: asCheck(checks.security),
    autonomyResult: asCheck(checks.autonomy),
    chatgptReviewNeeded: Boolean(chatgptReviewNeeded),
    stopPacketPath,
    stageRunId: run.runId,
    notifiedAt: new Date().toISOString(),
    deliveryKey,
    stopPacketHash,
    automatedReviewResult: input.automatedReviewResult ?? null,
    humanActionRequired,
    branch: run.branch,
    prUrl: input.prUrl ?? null,
    lane: lane || packet?.lane || null,
    stageResult: packet?.stageResult ?? run.stageResult,
    nextStageEligibility:
      input.nextStageEligibility ??
      (packet
        ? `autoContinue=${packet.autoContinueEligible}; next=${packet.nextStageProposed || "none"}`
        : null),
  };
}

export function formatNotificationMessage(
  payload: OrchestratorNotificationPayload,
): string {
  return [
    `Rick Development Orchestrator — STOP`,
    `stage: ${payload.stage}`,
    `result: ${payload.result}`,
    `stop reason: ${payload.stopReason}`,
    `smoke: ${payload.smokeResult}`,
    `audit: ${payload.auditResult}`,
    `security: ${payload.securityResult}`,
    `autonomy: ${payload.autonomyResult}`,
    `ChatGPT review needed: ${payload.chatgptReviewNeeded ? "YES" : "NO"}`,
    `STOP packet: ${payload.stopPacketPath}`,
  ].join("\n");
}

/** Discord-friendly build alert (Notifications Stage 2). */
const QUOTA_NOTIFY_RESULTS: readonly string[] = [
  "PAUSED_RECOVERABLE",
  "USAGE_LIMIT",
  "PROVIDER_QUOTA_EXHAUSTED",
  "RATE_LIMITED",
];

export function formatBuildAlert(
  payload: OrchestratorNotificationPayload,
): string {
  const human =
    payload.humanActionRequired || payload.chatgptReviewNeeded ? "YES" : "NO";
  const isQuotaPause = QUOTA_NOTIFY_RESULTS.includes(payload.result);
  return [
    "RICK BUILD ALERT",
    "",
    `Stage: ${payload.stage}`,
    `Result: ${payload.stageResult || payload.result}`,
    `Status: ${payload.result}`,
    "",
    ...(isQuotaPause
      ? [
          `QUOTA PAUSE: ${payload.stopReason} — recoverable, NOT a stage FAIL.`,
          "Completed work preserved. Will resume automatically when capacity is available.",
          "",
        ]
      : []),
    `Smoke: ${payload.smokeResult}`,
    `Audit: ${payload.auditResult}`,
    `Security: ${payload.securityResult}`,
    `Autonomy: ${payload.autonomyResult}`,
    "",
    `Automated review: ${payload.automatedReviewResult || "n/a"}`,
    `Human action required: ${human}`,
    "",
    `Next stage eligibility: ${payload.nextStageEligibility || "n/a"}`,
    `STOP packet: ${payload.stopPacketPath}`,
  ].join("\n");
}

/**
 * Notify Michael when a stage reaches a STOP condition.
 * Does not mutate the StageRun itself.
 * Idempotent by persistent deliveryKey (stageId + stopPacketHash + type + destination).
 * Diagnostic ping is NOT part of this production STOP path.
 */
export async function notifyOnStageStop(
  input: NotifyStageStopInput,
): Promise<NotificationDispatchResult> {
  const gate = shouldNotify(input.run, input.packet);
  if (!gate.notify || !gate.result) {
    return { sent: false, silent: true, reason: gate.reason };
  }

  const stopPacketPath =
    input.stopPacketPath ||
    `(no packet path — ${input.run.runId})`;

  const payload = buildNotificationPayload(
    input,
    gate.result,
    stopPacketPath,
  );

  // Primary: persistent delivery key (survives restart / retry / quota re-entry).
  if (payload.deliveryKey) {
    const byKey = await findNotificationByDeliveryKey(payload.deliveryKey);
    if (byKey) {
      return {
        sent: false,
        silent: true,
        reason: "DEDUPED",
        notificationId: byKey.id,
        payload: byKey.payload,
      };
    }
  }

  // Legacy fallback for pre-deliveryKey store rows.
  const existing = await findNotificationByRunResult(
    input.run.runId,
    gate.result,
  );
  if (existing) {
    return {
      sent: false,
      silent: true,
      reason: "DEDUPED",
      notificationId: existing.id,
      payload: existing.payload,
    };
  }

  const message = formatNotificationMessage(payload);
  const alert = formatBuildAlert(payload);
  const id = `orch_notif_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  await appendNotification({
    id,
    payload,
    channel: "inbox",
    createdAt: payload.notifiedAt,
    acknowledged: false,
    deliveryAttempts: [],
    deliveryKey: payload.deliveryKey,
  });

  if (process.env.RICK_ORCH_SKIP_ATTENTION !== "1") {
    try {
      await raiseAttention({
        kind: "APPROVAL_REQUIRED",
        title: `Orchestrator STOP: ${payload.stage} → ${payload.result}`,
        detail: message,
      });
    } catch {
      // Attention raise is best-effort; inbox already persisted.
    }
  }

  const notifier = createDiscordNotifier(input.notifier);
  let discord: NotificationDispatchResult["discord"];
  try {
    const delivery = await notifier.send(alert);
    discord = {
      mode: delivery.mode,
      ok: delivery.ok,
      detail: delivery.detail,
    };
    await appendDeliveryAttempt(id, {
      at: new Date().toISOString(),
      channel: "discord",
      mode: delivery.mode,
      ok: delivery.ok,
      detail: delivery.detail,
    });
  } catch (e) {
    discord = {
      mode: "NOT_CONFIGURED",
      ok: false,
      detail: e instanceof Error ? e.message : "discord send failed",
    };
    try {
      await appendDeliveryAttempt(id, {
        at: new Date().toISOString(),
        channel: "discord",
        mode: "NOT_CONFIGURED",
        ok: false,
        detail: discord.detail,
      });
    } catch {
      /* persist best-effort */
    }
  }

  return {
    sent: true,
    silent: false,
    reason: "SENT",
    notificationId: id,
    payload,
    discord,
  };
}

export { NOTIFY_STOP_RESULTS };
