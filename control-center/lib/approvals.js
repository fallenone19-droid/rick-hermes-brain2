import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { rickRoot } from "./env.js";
import { getDbInternal, getSchemaVersion, assertWritableBindingPair, useTenantBindingWrites } from "./db.js";
import { evaluateApproveGate } from "./gates.js";
import { createReceipt, markAttempted, markVerified, getReceipt } from "./audit.js";
import { writeAudit } from "./audit.js";
import { resolveCcWriteBinding } from "./c2b-binding.js";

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

export function consumptionKey({ stageId, taskId, approvalId, tenantId = null }) {
  const base = [stageId || "", taskId || "", approvalId || ""].join("|");
  if (tenantId) return `tenant/${String(tenantId).toLowerCase()}::${base}`;
  return `legacy-unbound::${base}`;
}

export function isConsumed(opts) {
  const token = consumptionKey(opts);
  const row = getDbInternal()
    .prepare("SELECT token FROM approval_consumptions WHERE token = ?")
    .get(token);
  if (row) return true;
  // Historical raw tokens (pre-C2B) — read only, no rewrite
  const raw = [opts.stageId || "", opts.taskId || "", opts.approvalId || ""].join(
    "|",
  );
  const hist = getDbInternal()
    .prepare("SELECT token FROM approval_consumptions WHERE token = ?")
    .get(raw);
  return Boolean(hist);
}

export function recordConsumption(opts) {
  const pair =
    useTenantBindingWrites()
      ? resolveCcWriteBinding({
          surface: "approval_consumptions",
          context: opts.tenantContext,
          allowLegacyUnbound:
            opts.allowLegacyUnbound === true ||
            (opts.tenantContext == null && opts.allowLegacyUnbound !== false),
          failClosedIfMissing:
            opts.tenantContext == null && opts.allowLegacyUnbound === false,
        })
      : { tenant_id: null, tenant_binding_status: "LEGACY_UNBOUND" };
  const token = consumptionKey({
    stageId: opts.stageId,
    taskId: opts.taskId,
    approvalId: opts.approvalId,
    tenantId: pair.tenant_id,
  });
  if (useTenantBindingWrites()) {
    assertWritableBindingPair(pair.tenant_id, pair.tenant_binding_status);
    getDbInternal()
      .prepare(
        `INSERT INTO approval_consumptions (token, stage_id, task_id, approval_id, consumed_at, actor, tenant_id, tenant_binding_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        token,
        opts.stageId || "",
        opts.taskId || "",
        opts.approvalId || "",
        new Date().toISOString(),
        opts.actor || "michael",
        pair.tenant_id,
        pair.tenant_binding_status,
      );
    return;
  }
  getDbInternal()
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
    tenantId: opts.tenantContext?.tenantId || null,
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
    tenantContext: opts.tenantContext,
    allowLegacyUnbound: opts.allowLegacyUnbound,
  });

  if (!gate.ok) {
    markAttempted(receipt.id, `refused ${gate.reason}`);
    writeAudit({
      actor: opts.actor || "michael",
      action: "APPROVE_REFUSED",
      target: boundStageId || boundTaskId,
      detail: gate.reason,
      ip: opts.ip || "",
      tenantContext: opts.tenantContext,
      allowLegacyUnbound: opts.allowLegacyUnbound,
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
      tenantContext: opts.tenantContext,
      allowLegacyUnbound: opts.allowLegacyUnbound,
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
    tenantId: opts.tenantContext?.tenantId || null,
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
    tenantContext: opts.tenantContext,
    allowLegacyUnbound: opts.allowLegacyUnbound,
  });
  return {
    ok: verified,
    reason: verified ? "CONSUMED" : "VERIFY_FAILED",
    receipt: getReceipt(receipt.id),
    consumed: verified,
  };
}
