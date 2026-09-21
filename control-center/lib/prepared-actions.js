/**
 * Stage E prepared action packets v2 — prepare ≠ execute.
 * STALE_ACTION_PACKET_EXECUTABLE = NO
 * GENERIC_EXTERNAL_ACTION_EXECUTOR = NO
 * SENSITIVE_EXTERNAL_ACTION_EXECUTION = NO
 */
import { createHash } from "node:crypto";
import { getDbInternal, getSchemaVersion, withUserStateTransaction } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";
import {
  getBoundApproval,
  createBoundApproval,
  APPROVAL_BIND_REQUIRED,
  STALE_APPROVAL_CAN_EXECUTE,
  GENERIC_APPROVAL_EXECUTOR,
} from "./bound-approvals.js";
import { getManagedTask } from "./task-mgmt.js";

export const GENERIC_APPROVAL_EXECUTOR_FLAG = false;
export const GENERIC_EXTERNAL_ACTION_EXECUTOR = false;
export const STALE_ACTION_PACKET_EXECUTABLE = false;
export const SENSITIVE_EXTERNAL_ACTION_EXECUTION = false;
export const APPROVAL_FOR_PACKET_A_CAN_EXECUTE_PACKET_B = false;
export { APPROVAL_BIND_REQUIRED, STALE_APPROVAL_CAN_EXECUTE, GENERIC_APPROVAL_EXECUTOR };

const STATUSES = new Set([
  "DRAFT",
  "PREPARED",
  "WAITING_FOR_APPROVAL",
  "APPROVED_NOT_EXECUTED",
  "BLOCKED",
  "STALE",
  "CANCELLED",
  "COMPLETE",
]);

const SENSITIVE_TYPES = new Set([
  "SPEND",
  "AD_PURCHASE",
  "PAYMENT",
  "TRANSFER",
  "PAYOUT_CHANGE",
  "PUBLISH",
  "UPLOAD",
  "SOCIAL_POST",
  "SECURITY_POLICY_CHANGE",
  "CREDENTIAL_CHANGE",
  "INFRASTRUCTURE_CHANGE",
  "DESTRUCTIVE_EXTERNAL",
  "MULTI_AGENT_START",
  "BOG_OPEN",
  "DECISION_D",
]);

const LOCAL_ALLOWED = new Set([
  "TASK_STATE_MUTATION",
  "REPORT_SNAPSHOT",
  "PROVIDER_SYNC_READONLY",
  "APPROVAL_DECISION_RECORD",
  "ORDINARY_LOCAL",
  "PREPARE_ONLY",
]);

function ensure() {
  if (getSchemaVersion() < 6) throw new Error("STAGE_D_SCHEMA_REQUIRED");
}

function materialFingerprint(input) {
  const payload = JSON.stringify({
    actionType: input.actionType,
    target: input.target,
    project: input.project || null,
    taskId: input.taskId || null,
    expectedEffect: input.expectedEffect || null,
    preconditions: input.preconditions || [],
    authorityClass: input.authorityClass || null,
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 24);
}

function rowToPacket(r) {
  if (!r) return null;
  let preconditions = [];
  let approvalRequirements = [];
  let boundApprovalIds = [];
  let detail = null;
  try {
    preconditions = r.preconditions_json ? JSON.parse(r.preconditions_json) : [];
  } catch {
    preconditions = [];
  }
  try {
    approvalRequirements = r.approval_requirements_json
      ? JSON.parse(r.approval_requirements_json)
      : [];
  } catch {
    approvalRequirements = [];
  }
  try {
    boundApprovalIds = r.bound_approval_ids_json
      ? JSON.parse(r.bound_approval_ids_json)
      : [];
  } catch {
    boundApprovalIds = [];
  }
  try {
    detail = r.detail_json ? JSON.parse(r.detail_json) : null;
  } catch {
    detail = null;
  }
  if (r.approval_id && !boundApprovalIds.includes(r.approval_id)) {
    boundApprovalIds = [...boundApprovalIds, r.approval_id];
  }
  return {
    ACTION_ID: r.action_id,
    actionId: r.action_id,
    ACTION_TYPE: r.action_type,
    actionType: r.action_type,
    PROJECT: r.project,
    project: r.project,
    TASK: r.task_id,
    taskId: r.task_id,
    TARGET: r.target,
    target: r.target,
    AUTHORITY_CLASS: r.authority_class || detail?.authorityClass || null,
    authorityClass: r.authority_class || detail?.authorityClass || null,
    PRECONDITIONS: preconditions,
    preconditions,
    APPROVAL_REQUIREMENTS: approvalRequirements,
    approvalRequirements,
    BOUND_APPROVAL_IDS: boundApprovalIds,
    boundApprovalIds,
    approvalId: r.approval_id,
    EXPECTED_EFFECT: r.expected_effect,
    expectedEffect: r.expected_effect,
    ROLLBACK_INFO: r.rollback_info,
    rollbackInformation: r.rollback_info,
    CREATED_AT: r.created_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    STATUS: r.status,
    status: r.status,
    materialFingerprint: r.material_fingerprint || null,
    detail,
  };
}

export function isSensitiveActionType(actionType) {
  const t = String(actionType || "").toUpperCase();
  return (
    SENSITIVE_TYPES.has(t) ||
    /SPEND|PUBLISH|PAYMENT|TRANSFER|UPLOAD|CREDENTIAL|MULTI_AGENT|BOG|DECISION_D/i.test(
      t,
    )
  );
}

/**
 * Create prepared action packet (v2 fields when schema >= 7).
 */
export function createPreparedAction(input) {
  ensure();
  const actionType = String(input.actionType || "").trim();
  const target = String(input.target || "").trim();
  if (!actionType || !target) throw new Error("actionType and target required");
  const status = STATUSES.has(input.status) ? input.status : "PREPARED";
  const actionId = newId("apkt");
  const now = new Date().toISOString();
  const fingerprint = materialFingerprint(input);
  const authorityClass =
    input.authorityClass ||
    (isSensitiveActionType(actionType) ? "REQUIRES_APPROVAL" : "ORDINARY");
  const approvalRequirements = input.approvalRequirements ||
    (authorityClass === "REQUIRES_APPROVAL" ? ["bound_approval"] : []);
  const boundIds = input.boundApprovalIds || (input.approvalId ? [input.approvalId] : []);
  const schema = getSchemaVersion();

  if (schema >= 7) {
    getDbInternal()
      .prepare(
        `INSERT INTO prepared_action_packets
         (action_id, action_type, target, project, task_id, approval_id, preconditions_json,
          expected_effect, rollback_info, status, created_at, updated_at, detail_json,
          authority_class, approval_requirements_json, bound_approval_ids_json, material_fingerprint)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        actionId,
        actionType,
        target,
        input.project || null,
        input.taskId || null,
        input.approvalId || boundIds[0] || null,
        JSON.stringify(input.preconditions || []),
        input.expectedEffect || null,
        input.rollbackInformation || null,
        status,
        now,
        now,
        JSON.stringify({
          ...(input.detail || {}),
          authorityClass,
          sensitive: isSensitiveActionType(actionType),
        }),
        authorityClass,
        JSON.stringify(approvalRequirements),
        JSON.stringify(boundIds),
        fingerprint,
      );
  } else {
    getDbInternal()
      .prepare(
        `INSERT INTO prepared_action_packets
         (action_id, action_type, target, project, task_id, approval_id, preconditions_json,
          expected_effect, rollback_info, status, created_at, updated_at, detail_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        actionId,
        actionType,
        target,
        input.project || null,
        input.taskId || null,
        input.approvalId || null,
        JSON.stringify(input.preconditions || []),
        input.expectedEffect || null,
        input.rollbackInformation || null,
        status,
        now,
        now,
        input.detail ? JSON.stringify(input.detail) : null,
      );
  }
  recordActivity({
    kind: "action_packet_prepared",
    summary: `Prepared action packet: ${actionType} → ${target}`,
    detail: { actionId, status, authorityClass },
    taskId: input.taskId || null,
    projectId: input.project || null,
  });
  return getPreparedAction(actionId);
}

export function getPreparedAction(actionId) {
  ensure();
  return rowToPacket(
    getDbInternal()
      .prepare("SELECT * FROM prepared_action_packets WHERE action_id = ?")
      .get(actionId),
  );
}

export function listPreparedActions(status) {
  ensure();
  if (status) {
    return getDbInternal()
      .prepare(
        "SELECT * FROM prepared_action_packets WHERE status = ? ORDER BY updated_at DESC",
      )
      .all(status)
      .map(rowToPacket);
  }
  return getDbInternal()
    .prepare("SELECT * FROM prepared_action_packets ORDER BY updated_at DESC")
    .all()
    .map(rowToPacket);
}

export function setPreparedActionStatus(actionId, status, reason = "") {
  ensure();
  if (!STATUSES.has(status)) throw new Error("invalid prepared action status");
  const p = getPreparedAction(actionId);
  if (!p) throw new Error("action packet not found");
  if (status === "COMPLETE" && GENERIC_EXTERNAL_ACTION_EXECUTOR) {
    throw new Error("GENERIC_EXTERNAL_ACTION_EXECUTOR must remain NO");
  }
  const now = new Date().toISOString();
  withUserStateTransaction(() => {
    getDbInternal()
      .prepare(
        "UPDATE prepared_action_packets SET status=?, updated_at=?, detail_json=? WHERE action_id=?",
      )
      .run(
        status,
        now,
        JSON.stringify({ reason, prior: p.status, ...(p.detail || {}) }),
        actionId,
      );
  });
  if (status === "STALE") {
    recordActivity({
      kind: "action_stale",
      summary: `Action packet stale: ${actionId}`,
      detail: { actionId, reason },
      taskId: p.taskId,
    });
  }
  return getPreparedAction(actionId);
}

/**
 * Bind approval to exact packet. Cross-packet approval cannot execute.
 */
export function bindApprovalToPacket(actionId, approvalId) {
  ensure();
  if (!APPROVAL_BIND_REQUIRED) throw new Error("APPROVAL_BIND_REQUIRED must be YES");
  const packet = getPreparedAction(actionId);
  if (!packet) throw new Error("action packet not found");
  const approval = getBoundApproval(approvalId);
  if (!approval) throw new Error("approval not found");
  if (
    approval.resourceTarget !== `action:${actionId}` &&
    approval.resourceTarget !== packet.target &&
    approval.bounds?.actionId !== actionId
  ) {
    throw new Error("APPROVAL_FOR_PACKET_A_CAN_EXECUTE_PACKET_B_DENIED");
  }
  const boundIds = [...new Set([...(packet.boundApprovalIds || []), approvalId])];
  const now = new Date().toISOString();
  if (getSchemaVersion() >= 7) {
    getDbInternal()
      .prepare(
        `UPDATE prepared_action_packets SET approval_id=?, bound_approval_ids_json=?, status=?, updated_at=? WHERE action_id=?`,
      )
      .run(
        approvalId,
        JSON.stringify(boundIds),
        approval.status === "APPROVED" ? "APPROVED_NOT_EXECUTED" : "WAITING_FOR_APPROVAL",
        now,
        actionId,
      );
  } else {
    getDbInternal()
      .prepare(
        `UPDATE prepared_action_packets SET approval_id=?, status=?, updated_at=? WHERE action_id=?`,
      )
      .run(
        approvalId,
        approval.status === "APPROVED" ? "APPROVED_NOT_EXECUTED" : "WAITING_FOR_APPROVAL",
        now,
        actionId,
      );
  }
  return getPreparedAction(actionId);
}

/**
 * Revalidate packet before any use. Material change → STALE / REAPPROVAL_REQUIRED.
 */
export function revalidateActionPacket(actionId, currentContext = {}) {
  ensure();
  const packet = getPreparedAction(actionId);
  if (!packet) return { ok: false, status: "STALE", reason: "not_found" };
  if (packet.status === "STALE" || packet.status === "CANCELLED") {
    return { ok: false, status: packet.status, reason: "already_terminal" };
  }
  if (STALE_ACTION_PACKET_EXECUTABLE && packet.status === "STALE") {
    throw new Error("STALE_ACTION_PACKET_EXECUTABLE must be NO");
  }

  const fp = materialFingerprint({
    actionType: packet.actionType,
    target: currentContext.target || packet.target,
    project: currentContext.project || packet.project,
    taskId: currentContext.taskId || packet.taskId,
    expectedEffect: currentContext.expectedEffect || packet.expectedEffect,
    preconditions: currentContext.preconditions || packet.preconditions,
    authorityClass: currentContext.authorityClass || packet.authorityClass,
  });

  if (packet.materialFingerprint && currentContext.target && currentContext.target !== packet.target) {
    setPreparedActionStatus(actionId, "STALE", "target_changed");
    return { ok: false, status: "STALE", reason: "target_changed", reapprovalRequired: true };
  }

  if (packet.taskId) {
    try {
      const task = getManagedTask(packet.taskId);
      if (!task || task.workflowState === "CANCELLED" || task.workflowState === "DONE") {
        setPreparedActionStatus(actionId, "STALE", "task_state_changed");
        return { ok: false, status: "STALE", reason: "task_state_changed", reapprovalRequired: true };
      }
    } catch {
      /* task optional */
    }
  }

  for (const aid of packet.boundApprovalIds || []) {
    const a = getBoundApproval(aid);
    if (!a) {
      setPreparedActionStatus(actionId, "STALE", "approval_missing");
      return { ok: false, status: "STALE", reason: "approval_missing", reapprovalRequired: true };
    }
    if (["STALE", "EXPIRED", "CONSUMED", "DENIED", "REAPPROVAL_REQUIRED"].includes(a.status)) {
      setPreparedActionStatus(actionId, "STALE", `approval_${a.status}`);
      return {
        ok: false,
        status: "STALE",
        reason: `approval_${a.status}`,
        reapprovalRequired: true,
      };
    }
    if (
      a.resourceTarget !== `action:${actionId}` &&
      a.resourceTarget !== packet.target &&
      a.bounds?.actionId !== actionId
    ) {
      if (APPROVAL_FOR_PACKET_A_CAN_EXECUTE_PACKET_B) {
        throw new Error("cross-packet approval leak");
      }
      return {
        ok: false,
        status: "STALE",
        reason: "approval_packet_mismatch",
        reapprovalRequired: true,
      };
    }
  }

  if (isSensitiveActionType(packet.actionType)) {
    if (SENSITIVE_EXTERNAL_ACTION_EXECUTION) {
      throw new Error("SENSITIVE_EXTERNAL_ACTION_EXECUTION must be NO");
    }
    return {
      ok: true,
      status: packet.status,
      executable: false,
      reason: "sensitive_prepare_only",
      fingerprint: fp,
    };
  }

  if (!LOCAL_ALLOWED.has(String(packet.actionType).toUpperCase()) && !LOCAL_ALLOWED.has("ORDINARY_LOCAL")) {
    // ordinary unknown types are prepare-only unless explicitly local
  }

  const localOk =
    LOCAL_ALLOWED.has(String(packet.actionType).toUpperCase()) ||
    packet.authorityClass === "ORDINARY";

  return {
    ok: true,
    status: packet.status,
    executable: localOk && packet.status === "APPROVED_NOT_EXECUTED" && !isSensitiveActionType(packet.actionType),
    fingerprint: fp,
    note: localOk
      ? "Local deterministic ops only when already authorized"
      : "Prepare/approve only — no external execution",
  };
}

/**
 * Attempt bounded local execution only. Sensitive always blocked.
 */
export function tryExecutePreparedAction(actionId) {
  const v = revalidateActionPacket(actionId);
  if (!v.ok) return { executed: false, ...v };
  const packet = getPreparedAction(actionId);
  if (isSensitiveActionType(packet.actionType)) {
    return {
      executed: false,
      status: packet.status,
      reason: "SENSITIVE_EXTERNAL_ACTION_EXECUTION=NO",
    };
  }
  if (GENERIC_EXTERNAL_ACTION_EXECUTOR) {
    throw new Error("GENERIC_EXTERNAL_ACTION_EXECUTOR must be NO");
  }
  if (packet.status === "STALE" && !STALE_ACTION_PACKET_EXECUTABLE) {
    return { executed: false, status: "STALE", reason: "stale_not_executable" };
  }
  // Stage E: only mark COMPLETE for bookkeeping of already-authorized local ops
  // that the caller already performed — this function does not call externals.
  if (v.executable && packet.actionType.toUpperCase() === "REPORT_SNAPSHOT") {
    setPreparedActionStatus(actionId, "COMPLETE", "local_report_snapshot_authorized");
    return { executed: true, status: "COMPLETE", kind: "local_report" };
  }
  if (v.executable && packet.actionType.toUpperCase() === "APPROVAL_DECISION_RECORD") {
    setPreparedActionStatus(actionId, "COMPLETE", "local_approval_record");
    return { executed: true, status: "COMPLETE", kind: "local_approval" };
  }
  return {
    executed: false,
    status: packet.status,
    reason: "no_external_executor — prepare/approve only unless local kind matched",
  };
}

/**
 * Prepare next ordinary step for a project/task (chat / UI).
 */
export function prepareNextStepForProject({ project, taskId, sensitive = false } = {}) {
  if (sensitive) {
    const packet = createPreparedAction({
      actionType: "PREPARE_ONLY",
      target: taskId ? `task:${taskId}` : `project:${project || "unknown"}`,
      project: project || null,
      taskId: taskId || null,
      authorityClass: "REQUIRES_APPROVAL",
      expectedEffect: "Prepared sensitive step — waiting for Michael approval; will NOT execute",
      status: "WAITING_FOR_APPROVAL",
      preconditions: ["human_approval"],
      approvalRequirements: ["bound_approval"],
    });
    const approval = createBoundApproval({
      actionType: "PREPARE_ONLY",
      resourceTarget: `action:${packet.actionId}`,
      project: project || null,
      taskId: taskId || null,
      requestedAction: "Approve prepared sensitive step (execution still separate)",
      authorityClass: "REQUIRES_APPROVAL",
      expectedEffect: packet.expectedEffect,
      costsMoney: false,
      publishes: false,
      changesSecurity: false,
      bounds: { actionId: packet.actionId },
    });
    bindApprovalToPacket(packet.actionId, approval.approvalId);
    return { packet: getPreparedAction(packet.actionId), approval, executed: false };
  }
  return {
    packet: createPreparedAction({
      actionType: "ORDINARY_LOCAL",
      target: taskId ? `task:${taskId}` : `project:${project || "unknown"}`,
      project: project || null,
      taskId: taskId || null,
      authorityClass: "ORDINARY",
      expectedEffect: "Ordinary local task/report prep — no spend/publish",
      status: "PREPARED",
      preconditions: ["ordinary_authority"],
    }),
    approval: null,
    executed: false,
  };
}

export function assertPacketDoesNotExecute(packet) {
  if (!packet) return true;
  if (GENERIC_EXTERNAL_ACTION_EXECUTOR) {
    throw new Error("GENERIC_EXTERNAL_ACTION_EXECUTOR must be NO");
  }
  if (GENERIC_APPROVAL_EXECUTOR) throw new Error("GENERIC_APPROVAL_EXECUTOR must be NO");
  if (STALE_ACTION_PACKET_EXECUTABLE && packet.status === "STALE") {
    throw new Error("STALE_ACTION_PACKET_EXECUTABLE must be NO");
  }
  if (SENSITIVE_EXTERNAL_ACTION_EXECUTION && isSensitiveActionType(packet.actionType)) {
    throw new Error("SENSITIVE_EXTERNAL_ACTION_EXECUTION must be NO");
  }
  return true;
}
