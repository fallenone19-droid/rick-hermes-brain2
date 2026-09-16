/**
 * Control Center — business approval presentation foundation.
 * No Open-BOG control. No live consequential adapters.
 */
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";

/**
 * @param {object} p
 */
export function buildBusinessApprovalViewModel(p) {
  return {
    taskId: String(p.taskId || ""),
    requestedAction: String(p.requestedAction || ""),
    operationClass: String(p.operationClass || ""),
    charterLLevel: String(p.charterLLevel || ""),
    requesterPrincipal: String(p.requesterPrincipal || ""),
    executorPrincipal: String(p.executorPrincipal || ""),
    resourceOwnerPrincipal: p.resourceOwnerPrincipal || null,
    target: String(p.target || ""),
    parameters: p.parameters && typeof p.parameters === "object" ? p.parameters : {},
    amount: p.amount || null,
    consequences: Array.isArray(p.consequences) ? p.consequences : [],
    requiredApproval: String(p.requiredApproval || ""),
    reversible: Boolean(p.reversible),
    actions: ["Approve", "Reject", "Revise"],
    gateState: BUSINESS_OPERATIONS_GATE_STATE,
    openBogControlPresent: false,
    standingAuthorityGrantPresent: false,
    spendPublishDeployEnablePresent: false,
    liveExecutionAdapter: false,
  };
}

/**
 * @param {ReturnType<typeof buildBusinessApprovalViewModel>} vm
 */
export function renderBusinessApprovalSection(vm) {
  const esc = (s) =>
    String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  return `<section class="bog-business-approval" data-gate="${esc(vm.gateState)}">
  <h2>Business action review</h2>
  <p class="note">BUSINESS_OPERATIONS_GATE = ${esc(vm.gateState)}. No Open-BOG control. Live execution disabled.</p>
  <dl>
    <dt>Task</dt><dd>${esc(vm.taskId)}</dd>
    <dt>Requested action</dt><dd>${esc(vm.requestedAction)}</dd>
    <dt>Operation class</dt><dd>${esc(vm.operationClass)}</dd>
    <dt>Charter level</dt><dd>${esc(vm.charterLLevel)}</dd>
    <dt>Requester</dt><dd>${esc(vm.requesterPrincipal)}</dd>
    <dt>Executor</dt><dd>${esc(vm.executorPrincipal)}</dd>
    <dt>Target</dt><dd>${esc(vm.target)}</dd>
    <dt>Required approval</dt><dd>${esc(vm.requiredApproval)}</dd>
  </dl>
  <div class="actions">${vm.actions.map((a) => `<button type="button" disabled>${esc(a)}</button>`).join(" ")}</div>
</section>`;
}
