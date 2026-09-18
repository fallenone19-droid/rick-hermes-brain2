import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { rickRoot } from "./env.js";
import { getDb, getSchemaVersion, assertWritableBindingPair } from "./db.js";
import { evaluateApproveGate } from "./gates.js";
import { createReceipt, markAttempted, markVerified, getReceipt } from "./audit.js";
import { writeAudit } from "./audit.js";

function pendingPath() {
  return path.join(rickRoot(), ".hermes/development/PENDING_APPROVAL.json");
}

export function loadPendingApprovalFile() {
  const p = pendingPath();
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

export function consumptionKey({ stageId, taskId, approvalId }) {
  return [stageId || "", taskId || "", approvalId || ""].join("|");
}

export function isConsumed(opts) {
  const token = consumptionKey(opts);
  const row = getDb()
    .prepare("SELECT token FROM approval_consumptions WHERE token = ?")
    .get(token);
  return Boolean(row);
}

export function recordConsumption(opts) {
  const token = consumptionKey(opts);
  if (getSchemaVersion() >= 3) {
    assertWritableBindingPair(null, "LEGACY_UNBOUND");
  }
  getDb()
    .prepare(
      `INSERT INTO approval_consumptions (token, stage_id, task_id, approval_id, consumed_at, actor)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      token,
      opts.stageId || "",
      opts.taskId || "",
      opts.approvalId || "",
      new Date().toISOString(),
      opts.actor || "michael",
    );
}

/**
 * Bound APPROVE. Does not mutate static roadmap. Writes PENDING_APPROVAL
 * using the same schema the orchestrator CLI uses, then consumes the local
 * single-use token so replay fails.
 */
export function approveBound(opts) {
  const boundStageId = String(opts.boundStageId || "").trim();
  const boundTaskId = String(opts.boundTaskId || "").trim();
  const boundApprovalId = String(opts.boundApprovalId || "").trim();
  const pending = loadPendingApprovalFile();
  const already = isConsumed({
    stageId: boundStageId,
    taskId: boundTaskId,
    approvalId: boundApprovalId || pending?.approvalId,
  });
  const gate = evaluateApproveGate({
    stage: opts.stage || { id: boundStageId },
    boundStageId,
    boundTaskId,
    pending,
    alreadyConsumed: already,
    openBusinessOperations: false,
    bypassSupervisor: Boolean(opts.bypassSupervisor),
  });

  const receipt = createReceipt({
    action: "APPROVE",
    target: boundStageId || boundTaskId,
    detail: `requested bound APPROVE stage=${boundStageId} task=${boundTaskId}`,
  });

  if (!gate.ok) {
    markAttempted(receipt.id, `refused ${gate.reason}`);
    writeAudit({
      actor: opts.actor || "michael",
      action: "APPROVE_REFUSED",
      target: boundStageId || boundTaskId,
      detail: gate.reason,
      ip: opts.ip || "",
    });
    return {
      ok: false,
      reason: gate.reason,
      receipt: getReceipt(receipt.id),
      consumed: false,
    };
  }

  markAttempted(receipt.id, "attempting consume");

  try {
    recordConsumption({
      stageId: boundStageId,
      taskId: boundTaskId,
      approvalId: boundApprovalId || pending?.approvalId || `cc_${boundStageId}`,
      actor: opts.actor || "michael",
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/UNIQUE/i.test(msg)) {
      markVerified(receipt.id, false, "replay blocked");
      return {
        ok: false,
        reason: "ALREADY_CONSUMED",
        receipt: getReceipt(receipt.id),
        consumed: false,
      };
    }
    throw e;
  }

  // Persist orchestrator pending-approval as APPROVED (managed state) when a
  // matching REQUESTED record exists. Never invent a new stage. Never consume
  // the orchestrator token here — wake consumes it.
  if (
    pending &&
    pending.status === "REQUESTED" &&
    pending.stageId === boundStageId &&
    pending.approvalId
  ) {
    const next = {
      ...pending,
      status: "APPROVED",
      approvedAt: new Date().toISOString(),
      approvedBy: opts.actor || "michael-control-center",
    };
    mkdirSync(path.dirname(pendingPath()), { recursive: true });
    writeFileSync(pendingPath(), `${JSON.stringify(next, null, 2)}\n`, "utf8");
  }

  const verified = isConsumed({
    stageId: boundStageId,
    taskId: boundTaskId,
    approvalId: boundApprovalId || pending?.approvalId || `cc_${boundStageId}`,
  });
  markVerified(
    receipt.id,
    verified,
    verified ? "consumption row present" : "consumption row missing",
  );
  writeAudit({
    actor: opts.actor || "michael",
    action: "APPROVE",
    target: boundStageId || boundTaskId,
    detail: verified ? "consumed" : "unverified",
    ip: opts.ip || "",
  });
  return {
    ok: verified,
    reason: verified ? "CONSUMED" : "VERIFY_FAILED",
    receipt: getReceipt(receipt.id),
    consumed: verified,
  };
}
