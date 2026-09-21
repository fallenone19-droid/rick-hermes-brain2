/**
 * Stage D prepared action packets — prepare ≠ execute.
 * GENERIC_APPROVAL_EXECUTOR = NO
 */
import { getDbInternal, getSchemaVersion, withUserStateTransaction } from "./db.js";
import { newId } from "./security.js";
import { recordActivity } from "./activity.js";

export const GENERIC_APPROVAL_EXECUTOR = false;
export const STALE_APPROVAL_CAN_EXECUTE = false;

const STATUSES = new Set([
  "PREPARED",
  "WAITING_FOR_APPROVAL",
  "APPROVED_NOT_EXECUTED",
  "STALE",
  "CANCELLED",
  "COMPLETE",
]);

function ensure() {
  if (getSchemaVersion() < 6) throw new Error("STAGE_D_SCHEMA_REQUIRED");
}

function rowToPacket(r) {
  if (!r) return null;
  let preconditions = [];
  try {
    preconditions = r.preconditions_json ? JSON.parse(r.preconditions_json) : [];
  } catch {
    preconditions = [];
  }
  return {
    actionId: r.action_id,
    actionType: r.action_type,
    target: r.target,
    project: r.project,
    taskId: r.task_id,
    approvalId: r.approval_id,
    preconditions,
    expectedEffect: r.expected_effect,
    rollbackInformation: r.rollback_info,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function createPreparedAction(input) {
  ensure();
  const actionType = String(input.actionType || "").trim();
  const target = String(input.target || "").trim();
  if (!actionType || !target) throw new Error("actionType and target required");
  const status = STATUSES.has(input.status) ? input.status : "PREPARED";
  const actionId = newId("apkt");
  const now = new Date().toISOString();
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
  recordActivity({
    kind: "action_packet_prepared",
    summary: `Prepared action packet: ${actionType} → ${target}`,
    detail: { actionId, status },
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
  // Never execute arbitrary work — COMPLETE only marks packet bookkeeping
  if (status === "COMPLETE" && GENERIC_APPROVAL_EXECUTOR) {
    throw new Error("GENERIC_APPROVAL_EXECUTOR must remain NO");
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
        JSON.stringify({ reason, prior: p.status }),
        actionId,
      );
  });
  return getPreparedAction(actionId);
}

/**
 * Stage D must not use packets to bypass gates.
 */
export function assertPacketDoesNotExecute(packet) {
  if (!packet) return true;
  if (GENERIC_APPROVAL_EXECUTOR) throw new Error("GENERIC_APPROVAL_EXECUTOR must be NO");
  if (STALE_APPROVAL_CAN_EXECUTE && packet.status === "STALE") {
    throw new Error("STALE_APPROVAL_CAN_EXECUTE must be NO");
  }
  return true;
}
