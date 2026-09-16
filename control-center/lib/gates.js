/**
 * Control Center must never open business/money/publish/deploy gates
 * and must not bypass existing approval / supervisor semantics.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { rickRoot } from "./env.js";
import { evaluateOrderedApproveHook } from "./ordered-approval-bridge.js";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "./bog-gate-state.js";

export { BUSINESS_OPERATIONS_GATE, BUSINESS_OPERATIONS_GATE_STATE };

export function loadCanonicalStage(stageId) {
  const id = String(stageId || "").trim();
  if (!id) return null;
  const p = path.join(rickRoot(), ".hermes/development/RICK_BUILD_ROADMAP.json");
  if (!existsSync(p)) return null;
  try {
    const data = JSON.parse(readFileSync(p, "utf8"));
    const stages = Array.isArray(data.stages) ? data.stages : [];
    return stages.find((s) => s && s.id === id) || null;
  } catch {
    return null;
  }
}

/** Prefer canonical roadmap flags; never invent money/hardware as false when the stage is gated. */
export function stageFlagsForApprove(stageId, fallback = {}) {
  const canon = loadCanonicalStage(stageId);
  if (canon) {
    return {
      id: canon.id,
      moneyGate: Boolean(canon.moneyGate),
      hardwareGate: Boolean(canon.hardwareGate),
    };
  }
  return {
    id: String(stageId || fallback.id || "").trim(),
    moneyGate: Boolean(fallback.moneyGate),
    hardwareGate: Boolean(fallback.hardwareGate),
  };
}

export const SAFETY = {
  businessOperationsGate: BUSINESS_OPERATIONS_GATE,
  businessOperationsGateState: BUSINESS_OPERATIONS_GATE_STATE,
  spend: "DISABLED",
  publish: "DISABLED",
  deploy: "DISABLED",
  hardware: "DISABLED",
  voiceCamera: "DISABLED",
  unrestrictedShell: "DISABLED",
  secretsExposed: false,
};

const SECRET_KEY =
  /(api[_-]?key|secret|token|password|passwd|authorization|credential|private[_-]?key)/i;

export function looksLikeSecretKey(key) {
  return SECRET_KEY.test(String(key || ""));
}

export function redactValue(value) {
  if (value == null) return value;
  if (typeof value === "string") {
    if (value.length > 8 && /[A-Za-z0-9_\-]{16,}/.test(value) && SECRET_KEY.test(value)) {
      return "[REDACTED]";
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(redactValue);
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = looksLikeSecretKey(k) ? "[REDACTED]" : redactValue(v);
    }
    return out;
  }
  return value;
}

export function jsonHasRawSecret(obj) {
  const s = JSON.stringify(obj);
  return /sk-[A-Za-z0-9]{10,}|LINEAR_API_KEY|OPENAI_API_KEY|DISCORD_WEBHOOK/.test(s);
}

/**
 * Whether a Control Center APPROVE may proceed.
 * Never bypasses money/business/security/supervisor gates.
 */
export function evaluateApproveGate(opts) {
  const stage = opts.stage || {};
  const boundStageId = String(opts.boundStageId || "").trim();
  const boundTaskId = opts.boundTaskId ? String(opts.boundTaskId).trim() : "";
  const pending = opts.pending || null;

  if (!BUSINESS_OPERATIONS_GATE) {
    return { ok: false, reason: "BUSINESS_OPERATIONS_GATE_OPEN" };
  }
  if (!boundStageId && !boundTaskId) {
    return { ok: false, reason: "UNBOUND_APPROVE" };
  }
  if (boundStageId && stage.id && boundStageId !== stage.id) {
    return { ok: false, reason: "STAGE_MISMATCH" };
  }
  if (stage.moneyGate) {
    return { ok: false, reason: "MONEY_GATE" };
  }
  if (stage.hardwareGate) {
    return { ok: false, reason: "HARDWARE_GATE" };
  }
  if (opts.alreadyConsumed) {
    return { ok: false, reason: "ALREADY_CONSUMED" };
  }
  if (pending && pending.status === "CONSUMED") {
    return { ok: false, reason: "ALREADY_CONSUMED" };
  }
  if (pending && pending.stageId && boundStageId && pending.stageId !== boundStageId) {
    return { ok: false, reason: "PENDING_STAGE_MISMATCH" };
  }
  if (opts.openBusinessOperations) {
    return { ok: false, reason: "FORBIDDEN_BUSINESS_OPERATIONS" };
  }
  if (opts.bypassSupervisor) {
    return { ok: false, reason: "SUPERVISOR_BYPASS" };
  }

  const ordered = evaluateOrderedApproveHook({
    stageId: boundStageId || String(stage.id || ""),
    openBusinessOperations: Boolean(opts.openBusinessOperations),
    bypassAttempt: Boolean(opts.bypassSupervisor),
    moneyGate: Boolean(stage.moneyGate),
  });
  if (!ordered.allow) {
    return {
      ok: false,
      reason: `ORDERED_PIPELINE_${ordered.outcome || "BLOCK"}`,
      orderedReason: ordered.reason,
      orderedStep: ordered.step,
    };
  }

  return { ok: true, reason: "OK", orderedStep: ordered.step };
}
