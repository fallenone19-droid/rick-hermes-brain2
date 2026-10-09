/**
 * Approvals / human-attention aggregation (Stage B + C bound approvals).
 * Roadmap Item #3 Batch Approvals View = ONE screen over this inbox.
 * Approve/deny recording ≠ arbitrary execution.
 * No Approve All / standing / wildcard / mass authority.
 */
import { loadPendingApprovalFile } from "./approvals.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { listManagedTasks } from "./task-mgmt.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import {
  listBoundApprovals,
  getBoundApproval,
  APPROVAL_BIND_REQUIRED,
  APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION,
  APPROVAL_DECISION_AND_EXECUTION_SEPARATED,
} from "./bound-approvals.js";
import { listDiscordGateAttentionItems } from "./discord-gate-inbox.js";

export const GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION = false;
export const APPROVAL_EQUALS_AUTHORITY_FOR_UNRELATED_ACTIONS = false;
/** Roadmap #3: batch = one screen, not mass authority. */
export const BATCH_APPROVALS_APPROVE_ALL_ENABLED = false;
export const BATCH_APPROVALS_DENY_ALL_ENABLED = false;
export const BATCH_APPROVALS_STANDING_AUTHORITY = false;
export const BATCH_APPROVALS_WILDCARD_APPROVAL = false;
export const EMPTY_PENDING_APPROVALS_LABEL = "No pending human approvals.";
export {
  APPROVAL_BIND_REQUIRED,
  APPROVAL_CAN_AUTHORIZE_UNRELATED_ACTION,
  APPROVAL_DECISION_AND_EXECUTION_SEPARATED,
};

/**
 * Derive attention urgency for Stage E attention center.
 * @param {{ changesSecurity?: boolean, costsMoney?: boolean, publishes?: boolean, status?: string, stale?: boolean }} item
 */
export function deriveAttentionUrgency(item) {
  if (item.changesSecurity) return "HIGH";
  if (item.stale) return "HIGH";
  if (item.costsMoney || item.publishes) return "MEDIUM";
  if (item.status === "PARKED_HUMAN" || item.status === "WAITING_FOR_YOU") return "MEDIUM";
  if (item.status === "PENDING") return "NORMAL";
  return "LOW";
}

function withAttentionMeta(item) {
  const stale =
    Boolean(item.stale) ||
    /STALE|EXPIRED|REAPPROVAL/i.test(String(item.status || "")) ||
    /STALE|EXPIRED/i.test(String(item.blocker || ""));
  const urgency = item.urgency || deriveAttentionUrgency({ ...item, stale });
  return {
    ...item,
    urgency,
    stale,
    actionType: item.actionType || item.authorityClass || null,
    boundTarget: item.boundTarget || item.boundTo || null,
  };
}

/**
 * @returns {Array<object>}
 */
export function listHumanAttentionItems() {
  const items = [];
  const snap = loadDevelopmentSnapshot();
  const pending = loadPendingApprovalFile();

  items.push(
    withAttentionMeta({
    id: "ns-merge-capability",
    what: "Night Shift autonomous merge capability",
    why: "Superseded. Lands use Discord gates on #ricks-approvals. ORIGIN_TOKEN_SCOPE is not a decision.",
    whatRickWants: "Nothing. This card is closed.",
    requestedBy: "Night Shift / Day Shift audit",
    project: "night-shift",
    task: null,
    actionType: "CREDENTIAL_PERMISSION",
    authorityClass: "CREDENTIAL_PERMISSION",
    risk: "Unattended multi-MU Night Shift blocked until merge scope granted",
    willHappen:
      "After Michael grants Cloud Agent merge scope, ordinary PRs may auto-merge under existing gates",
    willNotHappen: "No silent spend, BOG open, Decision D, Multi-Agent, or secret paste",
    boundTo: "ORIGIN_TOKEN_SCOPE capability (not a single PR)",
    boundTarget: "ORIGIN_TOKEN_SCOPE capability (not a single PR)",
    costsMoney: false,
    publishes: false,
    changesSecurity: true,
    reversible: false,
    createdAt: null,
    status: "STALE",
    blocker: "SUPERSEDED",
    stale: true,
    actions: { approve: false, deny: false, reviewDetails: "/approvals" },
  }),
  );

  if (pending) {
    items.push(
      withAttentionMeta({
      id: `pending-${pending.approvalId || pending.stageId || "file"}`,
      what: pending.what || pending.action || "Bound APPROVE pending",
      why: pending.why || pending.detail || "Pending approval file present",
      whatRickWants: pending.what || pending.action || "Consume bound approval",
      requestedBy: pending.actor || "controller",
      project: pending.stageId || null,
      task: pending.taskId || null,
      actionType: "BOUND_APPROVE",
      authorityClass: "BOUND_APPROVE",
      risk: "Consumes single-use bound approval only",
      willHappen: "Existing approveBound path records consumption for this exact bound action",
      willNotHappen: "No unrelated tool execution; Approval ≠ authority for other actions",
      boundTo: pending.approvalId || pending.stageId || "PENDING_APPROVAL.json",
      boundTarget: pending.approvalId || pending.stageId || "PENDING_APPROVAL.json",
      costsMoney: false,
      publishes: false,
      changesSecurity: false,
      reversible: false,
      createdAt: pending.createdAt || pending.at || null,
      status: "WAITING_FOR_YOU",
      blocker: null,
      actions: { approve: true, deny: false, reviewDetails: "/approvals" },
      raw: pending,
    }),
    );
  }

  if (snap.humanAttentionRequired) {
    items.push(
      withAttentionMeta({
      id: "controller-attention",
      what: "Controller requires human attention",
      why:
        snap.controller?.interruption?.detail ||
        snap.escalation?.why ||
        `phase ${snap.controller?.phase || "unknown"}`,
      whatRickWants: "Michael decision on Live Ops",
      requestedBy: "autonomous-controller",
      project: snap.currentStageId,
      task: snap.controller?.activeRunId || null,
      actionType: "HUMAN_GATE",
      authorityClass: "HUMAN_GATE",
      risk: "Work paused until Michael decides",
      willHappen: "Review Live Ops / Approvals and decide next step",
      willNotHappen: `BOG stays ${BUSINESS_OPERATIONS_GATE_STATE}; Decision D not authorized`,
      boundTo: snap.controller?.activeRunId || "controller",
      boundTarget: snap.controller?.activeRunId || "controller",
      costsMoney: false,
      publishes: false,
      changesSecurity: false,
      reversible: true,
      createdAt: snap.controller?.updatedAt || null,
      status: "WAITING_FOR_YOU",
      blocker: snap.controller?.interruption?.kind || "HUMAN_REQUIRED",
      actions: { approve: false, deny: false, reviewDetails: "/ops" },
    }),
    );
  }

  try {
    for (const gateItem of listDiscordGateAttentionItems()) {
      items.push(withAttentionMeta(gateItem));
    }
  } catch {
    /* gate dir unreadable */
  }

  try {
    for (const a of listBoundApprovals("PENDING")) {
      const item = boundApprovalToViewItem(a);
      items.push(item);
    }
  } catch {
    /* schema < 5 */
  }

  try {
    for (const t of listManagedTasks({})) {
      if (t.workflowState === "WAITING_FOR_YOU" || t.approvalRequired) {
        items.push(
          withAttentionMeta({
          id: `task-${t.id}`,
          what: t.title,
          why: `Task authority class ${t.authorityClass}`,
          whatRickWants: `Human review of task ${t.id}`,
          requestedBy: "task-management",
          project: t.projectId,
          task: t.id,
          actionType: "TASK_REVIEW",
          authorityClass: t.authorityClass,
          risk: "Sensitive/ordinary work gated for human",
          willHappen: "Michael reviews and advances workflow when appropriate",
          willNotHappen: "No spend/publish/deploy from this card alone",
          boundTo: t.id,
          boundTarget: `task:${t.id}`,
          costsMoney: false,
          publishes: false,
          changesSecurity: false,
          reversible: true,
          createdAt: t.createdAt,
          status: t.workflowState,
          blocker: t.blocker,
          actions: { approve: false, deny: false, reviewDetails: `/tasks#${t.id}` },
        }),
        );
      }
    }
  } catch {
    /* DB not open */
  }

  return items;
}

export function countWaitingApprovals() {
  return listHumanAttentionItems().filter(
    (i) =>
      i.status === "WAITING_FOR_YOU" ||
      i.status === "PENDING" ||
      i.status === "PARKED_HUMAN" ||
      i.actions?.approve,
  ).length;
}

/**
 * Map a DB bound approval into a view card (pending or decided).
 * Malformed rows (missing bind identity) are non-actionable.
 */
export function boundApprovalToViewItem(a) {
  if (!a || typeof a !== "object") {
    return withAttentionMeta({
      id: "malformed-unknown",
      what: "Malformed approval record",
      why: "Record missing or unreadable",
      whatRickWants: "unavailable",
      requestedBy: "unavailable",
      project: null,
      task: null,
      actionType: null,
      authorityClass: null,
      risk: "unavailable",
      willHappen: "unavailable",
      willNotHappen: "No decision can be recorded from a malformed card",
      boundTo: null,
      boundTarget: null,
      costsMoney: false,
      publishes: false,
      changesSecurity: false,
      reversible: false,
      createdAt: null,
      status: "MALFORMED",
      blocker: "MALFORMED",
      stale: true,
      actionable: false,
      evidenceId: null,
      actions: { approve: false, deny: false, reviewDetails: "/approvals" },
      malformed: true,
    });
  }
  const actionType = String(a.actionType || "").trim();
  const resourceTarget = String(a.resourceTarget || "").trim();
  const requestedAction = String(a.requestedAction || "").trim();
  const malformed = !actionType || !resourceTarget || !requestedAction || !a.approvalId;
  const status = String(a.status || "UNKNOWN").toUpperCase();
  const pending = status === "PENDING" || status === "VALID";
  const actionable = !malformed && pending;
  return withAttentionMeta({
    id: a.approvalId || "malformed-bound",
    what: requestedAction || "unavailable",
    why: a.expectedEffect || actionType || "unavailable",
    whatRickWants: requestedAction || "unavailable",
    requestedBy: a.requestedBy || "unavailable",
    project: a.project || null,
    task: a.taskId || null,
    actionType: actionType || null,
    authorityClass: a.authorityClass || null,
    risk: a.changesSecurity
      ? "Security-related bound action"
      : a.costsMoney
        ? "Money-related — decision only, no auto-spend"
        : malformed
          ? "Malformed — not actionable"
          : "Bound action pending human decision",
    willHappen: actionable
      ? "Decision is recorded; execution remains separate"
      : status === "APPROVED" || status === "DENIED" || status === "CONSUMED"
        ? `Already ${status}; no further decision on this row`
        : "unavailable",
    willNotHappen: "No unrelated action; no arbitrary execute from this card",
    boundTo: actionType && resourceTarget ? `${actionType} → ${resourceTarget}` : "unavailable",
    boundTarget: resourceTarget || null,
    costsMoney: Boolean(a.costsMoney),
    publishes: Boolean(a.publishes),
    changesSecurity: Boolean(a.changesSecurity),
    reversible: Boolean(a.reversible),
    createdAt: a.requestedAt || null,
    decidedAt: a.decidedAt || null,
    decidedBy: a.decidedBy || null,
    decision: a.decision || null,
    status: malformed ? "MALFORMED" : status,
    blocker: malformed ? "MALFORMED" : null,
    stale: ["STALE", "EXPIRED", "REAPPROVAL_REQUIRED", "MALFORMED"].includes(
      malformed ? "MALFORMED" : status,
    ),
    actionable,
    evidenceId: a.approvalId || null,
    prHead: a.prHead || null,
    diffHash: a.diffHash || null,
    reviewId: a.reviewId || null,
    actions: {
      approve: actionable,
      deny: actionable,
      reviewDetails: a.approvalId ? `/approvals#${a.approvalId}` : "/approvals",
    },
    boundApproval: malformed ? null : a,
    malformed,
  });
}

/**
 * Normalize UI status tab → bound_approvals status filter.
 * REJECTED tab maps to DENIED (historical UI label).
 */
export function normalizeApprovalsStatusFilter(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (!s) return null;
  if (s === "REJECTED") return "DENIED";
  if (s === "PENDING" || s === "WAITING" || s === "WAITING_FOR_YOU") return "PENDING_VIEW";
  return s;
}

/**
 * Batch Approvals View model — one screen over existing approval sources.
 * Does not invent a second approval system. GET-only aggregation; no mutation.
 *
 * @param {{ project?: string, status?: string, authorityClass?: string, actionType?: string }} [filter]
 * @returns {{
 *   items: object[],
 *   sourceUnavailable: boolean,
 *   sourceError: string|null,
 *   pendingCount: number,
 *   emptyLabel: string,
 *   approveAllEnabled: boolean,
 * }}
 */
export function listApprovalsBatchView(filter = {}) {
  const statusKey = normalizeApprovalsStatusFilter(filter.status);
  let sourceUnavailable = false;
  let sourceError = null;
  /** @type {object[]} */
  let items = [];

  try {
    if (!statusKey || statusKey === "PENDING_VIEW") {
      items = listHumanAttentionItems();
      // Default Pending tab: keep waiting / pending / parked / actionable only
      if (!statusKey || statusKey === "PENDING_VIEW") {
        items = items.filter(
          (i) =>
            i.actions?.approve ||
            i.actions?.deny ||
            /WAIT|PENDING|PARKED|MALFORMED|STALE|APPROVED|DENIED|CONSUMED/i.test(
              String(i.status || ""),
            ),
        );
      }
    } else if (
      ["APPROVED", "DENIED", "CONSUMED", "STALE", "EXPIRED", "REAPPROVAL_REQUIRED"].includes(
        statusKey,
      )
    ) {
      try {
        if (statusKey === "STALE") {
          items = [
            ...listBoundApprovals("STALE"),
            ...listBoundApprovals("REAPPROVAL_REQUIRED"),
            ...listBoundApprovals("EXPIRED"),
          ].map(boundApprovalToViewItem);
        } else {
          items = listBoundApprovals(statusKey).map(boundApprovalToViewItem);
        }
      } catch (e) {
        sourceUnavailable = true;
        sourceError = e instanceof Error ? e.message : String(e);
        items = [];
      }
    } else {
      // Free-text status filter against live attention list
      items = listHumanAttentionItems().filter(
        (i) => String(i.status || "").toUpperCase() === statusKey,
      );
    }
  } catch (e) {
    sourceUnavailable = true;
    sourceError = e instanceof Error ? e.message : String(e);
    items = [];
  }

  // Probe bound store availability even on pending view (so UI can warn)
  if (!sourceUnavailable) {
    try {
      listBoundApprovals();
    } catch (e) {
      sourceUnavailable = true;
      sourceError = e instanceof Error ? e.message : String(e);
    }
  }

  if (filter.project) {
    items = items.filter(
      (i) => String(i.project || "").toLowerCase() === String(filter.project).toLowerCase(),
    );
  }
  if (filter.authorityClass) {
    items = items.filter(
      (i) =>
        String(i.authorityClass || "").toUpperCase() ===
        String(filter.authorityClass).toUpperCase(),
    );
  }
  if (filter.actionType) {
    items = items.filter(
      (i) =>
        String(i.actionType || i.authorityClass || "").toUpperCase() ===
        String(filter.actionType).toUpperCase(),
    );
  }

  const pendingApprovals = items.filter(isActualPendingApproval);
  const otherAttention = items.filter(
    (i) => !isActualPendingApproval(i) && isInformationalAttention(i),
  );
  // Items that are neither (e.g. decided/malformed injected) stay in items for filtered views
  const pendingCount = pendingApprovals.length;

  return {
    items,
    pendingApprovals,
    otherAttention,
    sourceUnavailable,
    sourceError,
    pendingCount,
    emptyLabel: EMPTY_PENDING_APPROVALS_LABEL,
    approveAllEnabled: BATCH_APPROVALS_APPROVE_ALL_ENABLED,
    denyAllEnabled: BATCH_APPROVALS_DENY_ALL_ENABLED,
    standingAuthority: BATCH_APPROVALS_STANDING_AUTHORITY,
    isPendingView: !statusKey || statusKey === "PENDING_VIEW",
  };
}

/**
 * Normalize a bind field for exact equality.
 * Empty string and undefined become null (form empty = absent).
 * @param {unknown} value
 * @returns {string|null}
 */
export function normalizeApprovalBindField(value) {
  if (value == null) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

/**
 * Exact bind-field equality with explicit presence semantics.
 * null === null → match; null vs value → mismatch; value vs different value → mismatch.
 */
export function approvalBindFieldsEqual(expected, actual) {
  return normalizeApprovalBindField(expected) === normalizeApprovalBindField(actual);
}

/**
 * Authoritative decision-time recheck for POST /approvals/bound.
 * Fail closed: the human must be deciding the exact rendered bind identity.
 *
 * Required exact matches (normalized):
 * - status (expectedStatus) — PENDING vs VALID are NOT equivalent
 * - actionType
 * - resourceTarget
 * - prHead (null vs value is STALE)
 * - diffHash (null vs value is STALE)
 * - reviewId (null vs value is STALE)
 *
 * @param {string} approvalId
 * @param {{
 *   expectedStatus?: string|null,
 *   expectedActionType?: string|null,
 *   expectedResourceTarget?: string|null,
 *   prHead?: string|null,
 *   diffHash?: string|null,
 *   reviewId?: string|null,
 * }} expected
 * @returns {{ ok: boolean, reason?: string, approval?: object|null, bind?: object|null }}
 */
export function recheckBoundApprovalForDecision(approvalId, expected = {}) {
  try {
    const a = getBoundApproval(approvalId);
    if (!a) return { ok: false, reason: "NOT_FOUND", approval: null, bind: null };

    const expectedStatus = normalizeApprovalBindField(expected.expectedStatus);
    const currentStatus = normalizeApprovalBindField(a.status);
    if (!expectedStatus) {
      return { ok: false, reason: "MISSING_EXPECTED_STATUS", approval: a, bind: null };
    }
    if (!approvalBindFieldsEqual(expectedStatus, currentStatus)) {
      return {
        ok: false,
        reason: `STALE_STATUS_${currentStatus || "NULL"}`,
        approval: a,
        bind: null,
      };
    }
    // Only PENDING or VALID are decision-eligible — but only when that exact status was rendered.
    if (currentStatus !== "PENDING" && currentStatus !== "VALID") {
      return {
        ok: false,
        reason: `STALE_STATUS_${currentStatus}`,
        approval: a,
        bind: null,
      };
    }

    const checks = [
      ["actionType", expected.expectedActionType, a.actionType, "BIND_MISMATCH_ACTION"],
      [
        "resourceTarget",
        expected.expectedResourceTarget,
        a.resourceTarget,
        "BIND_MISMATCH_TARGET",
      ],
      ["prHead", expected.prHead, a.prHead, "STALE_PR_HEAD"],
      ["diffHash", expected.diffHash, a.diffHash, "STALE_DIFF_HASH"],
      ["reviewId", expected.reviewId, a.reviewId, "STALE_REVIEW_ID"],
    ];
    for (const [, exp, act, reason] of checks) {
      // Fields that were part of the rendered binding must match exactly,
      // including null↔value. Compare every submitted bind field always
      // (UI always posts them; empty string = null).
      if (!approvalBindFieldsEqual(exp, act)) {
        return { ok: false, reason, approval: a, bind: null };
      }
    }

    const bind = {
      actionType: normalizeApprovalBindField(a.actionType),
      resourceTarget: normalizeApprovalBindField(a.resourceTarget),
      prHead: normalizeApprovalBindField(a.prHead),
      diffHash: normalizeApprovalBindField(a.diffHash),
      reviewId: normalizeApprovalBindField(a.reviewId),
      status: currentStatus,
    };
    return { ok: true, approval: a, bind };
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : String(e),
      approval: null,
      bind: null,
    };
  }
}

/**
 * True when an attention item is an actual pending approval decision
 * (bound actionable or file-backed approve), not informational PARKED_HUMAN/etc.
 */
export function isActualPendingApproval(item) {
  if (!item || item.malformed) return false;
  if (item.boundApproval && item.actionable) return true;
  if (item.discordGate && item.actionable && item.actions?.approve) return true;
  if (item.actions?.approve && item.raw) return true;
  return false;
}

/**
 * Informational human-attention (not an approve/deny decision).
 */
export function isInformationalAttention(item) {
  if (!item) return false;
  if (isActualPendingApproval(item)) return false;
  return (
    item.status === "PARKED_HUMAN" ||
    item.authorityClass === "HUMAN_GATE" ||
    item.authorityClass === "CREDENTIAL_PERMISSION" ||
    item.actionType === "TASK_REVIEW" ||
    item.actionType === "HUMAN_GATE" ||
    item.actionType === "CREDENTIAL_PERMISSION" ||
    (!item.actions?.approve && !item.actions?.deny)
  );
}
