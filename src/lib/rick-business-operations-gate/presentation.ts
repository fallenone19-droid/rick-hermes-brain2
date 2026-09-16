/**
 * Control Center + shared business-approval presentation foundation.
 * No Open-BOG control. No live execution.
 */
import type {
  BusinessApprovalPresentation,
  BusinessOperationClass,
} from "./types";
import type { ApprovalClass, CharterLLevel } from "@/lib/rick-approval-gate-ordering/types";
import { redactParameters } from "./receipts";
import { businessOperationsGateLabel } from "./gate-state";

export function buildBusinessApprovalPresentation(input: {
  taskId: string;
  requestedAction: string;
  operationClass: BusinessOperationClass;
  charterLLevel: CharterLLevel;
  requesterPrincipal: string;
  executorPrincipal: string;
  resourceOwnerPrincipal?: string | null;
  target: string;
  parameters: Record<string, unknown>;
  amount?: { value: string; currency: string } | null;
  consequences: string[];
  requiredApprovalClass: ApprovalClass;
  reversible: boolean;
}): BusinessApprovalPresentation {
  return {
    taskId: input.taskId,
    requestedAction: input.requestedAction,
    operationClass: input.operationClass,
    charterLLevel: input.charterLLevel,
    requesterPrincipal: input.requesterPrincipal,
    executorPrincipal: input.executorPrincipal,
    resourceOwnerPrincipal: input.resourceOwnerPrincipal ?? null,
    target: input.target,
    parameters: redactParameters(input.parameters),
    amount: input.amount ?? null,
    consequences: input.consequences,
    requiredApprovalClass: input.requiredApprovalClass,
    reversible: input.reversible,
    actions: ["Approve", "Reject", "Revise"],
    openBogControlPresent: false,
    standingAuthorityGrantPresent: false,
    spendPublishDeployEnablePresent: false,
    liveExecutionAdapter: false,
  };
}

export function renderBusinessApprovalHtml(
  p: BusinessApprovalPresentation,
): string {
  const gate = businessOperationsGateLabel();
  return [
    `<section class="bog-business-approval" data-gate="${gate}">`,
    `<h2>Business action review</h2>`,
    `<p class="note">BUSINESS_OPERATIONS_GATE = ${gate}. OPEN control absent. Live execution disabled.</p>`,
    `<dl>`,
    `<dt>Task</dt><dd>${escapeHtml(p.taskId)}</dd>`,
    `<dt>Requested action</dt><dd>${escapeHtml(p.requestedAction)}</dd>`,
    `<dt>Operation class</dt><dd>${escapeHtml(p.operationClass)}</dd>`,
    `<dt>Charter level</dt><dd>${escapeHtml(p.charterLLevel)}</dd>`,
    `<dt>Requester</dt><dd>${escapeHtml(p.requesterPrincipal)}</dd>`,
    `<dt>Executor</dt><dd>${escapeHtml(p.executorPrincipal)}</dd>`,
    `<dt>Resource owner</dt><dd>${escapeHtml(p.resourceOwnerPrincipal || "n/a")}</dd>`,
    `<dt>Target</dt><dd>${escapeHtml(p.target)}</dd>`,
    `<dt>Parameters</dt><dd><pre>${escapeHtml(JSON.stringify(p.parameters, null, 2))}</pre></dd>`,
    p.amount
      ? `<dt>Amount</dt><dd>${escapeHtml(p.amount.value)} ${escapeHtml(p.amount.currency)}</dd>`
      : "",
    `<dt>Consequences</dt><dd>${p.consequences.map(escapeHtml).join("; ")}</dd>`,
    `<dt>Required approval</dt><dd>${escapeHtml(p.requiredApprovalClass)}</dd>`,
    `<dt>Reversible</dt><dd>${p.reversible ? "YES" : "NO"}</dd>`,
    `</dl>`,
    `<div class="actions">${p.actions.map((a) => `<button type="button" disabled title="fixture/presentation only">${a}</button>`).join(" ")}</div>`,
    `</section>`,
  ]
    .filter(Boolean)
    .join("\n");
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
