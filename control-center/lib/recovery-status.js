/**
 * Control Center — read-only RECOVERY STATUS presentation.
 * No mutation controls or POST actions. Fixtures labeled FIXTURE.
 * LIVE_RECOVERY_AUTHORIZED = NO. LIVE_RECOVERY_VERIFIED = NO.
 */
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { escapeHtml } from "./html.js";

export const LIVE_RECOVERY_AUTHORIZED = "NO";

export const RECOVERY_MUTATION_CONTROLS_FORBIDDEN = [
  "Restore Production",
  "Restore Local Rick",
  "Delete Current State",
  "Reset Server",
  "Rollback Production",
  "Restore Credentials",
  "Force Recovery",
];

/** Always deny — recovery surface has no mutation path. */
export function recoveryMutationActionAllowed(_action) {
  return false;
}

export function buildRecoveryStatusView(report) {
  const authority = report?.authority || {};

  return {
    title: "RECOVERY STATUS",
    readOnly: true,
    mutationControlsPresent: false,
    forbiddenControls: [...RECOVERY_MUTATION_CONTROLS_FORBIDDEN],
    postActionEndpoints: [],
    status: report?.status || "UNKNOWN",
    recordCount: report?.recordCount ?? 0,
    receiptCount: report?.receiptCount ?? 0,
    liveRecoveryVerified: false,
    liveRecoveryAuthorized: false,
    LIVE_RECOVERY_AUTHORIZED: LIVE_RECOVERY_AUTHORIZED,
    fixtureLabels: report?.fixtureLabels || [],
    lastGeneratedAt: report?.generatedAt || null,
    notes: report?.notes || [],
    authority: {
      BUSINESS_OPERATIONS_GATE_STATE,
      CLASSIFICATION: authority.CLASSIFICATION || "ORDINARY_DEVELOPMENT",
      ORDINARY_BOUNDS: authority.ORDINARY_BOUNDS || "FIXTURE_SANDBOX_ONLY",
      LIVE_AUTHORITY_DECISION_D:
        authority.LIVE_AUTHORITY_DECISION_D || "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_RECOVERY_VERIFIED: "NO",
      LIVE_RECOVERY_AUTHORIZED: "NO",
      CUSTOMER_MESSAGING: "NO",
      PRODUCTION_INFRA_MUTATION: "NO",
      CREDENTIAL_MUTATION: "NO",
      DESTRUCTIVE_RESTORE: "NO",
    },
  };
}

/**
 * Read-only HTML section — no mutation buttons/forms.
 */
export function renderRecoveryStatusSection(vm) {
  const esc = escapeHtml;
  const forbidden = (vm.forbiddenControls || [])
    .map((c) => `<li>${esc(c)} — denied</li>`)
    .join("");
  const fixtureNote = (vm.fixtureLabels || []).length
    ? `<p class="note"><strong>FIXTURE</strong> labels present — does not certify live recovery.</p>`
    : `<p class="note">No fixture labels on this view.</p>`;

  return `<section class="recovery-status" data-readonly="true">
  <h1>${esc(vm.title || "RECOVERY STATUS")}</h1>
  <p class="lede">Read-only fixture/sandbox recovery validation. BUSINESS_OPERATIONS_GATE = ${esc(vm.authority?.BUSINESS_OPERATIONS_GATE_STATE || "CLOSED")}. LIVE_RECOVERY_VERIFIED = NO. LIVE_RECOVERY_AUTHORIZED = NO. TENANT_ISOLATION_VERIFIED = NO.</p>
  <dl>
    <dt>Status</dt><dd><strong>${esc(vm.status)}</strong></dd>
    <dt>Live recovery verified</dt><dd>NO</dd>
    <dt>Live recovery authorized</dt><dd>NO</dd>
    <dt>Records</dt><dd>${esc(String(vm.recordCount))}</dd>
    <dt>Receipts</dt><dd>${esc(String(vm.receiptCount))}</dd>
    <dt>Generated</dt><dd>${esc(vm.lastGeneratedAt || "n/a")}</dd>
  </dl>
  ${fixtureNote}
  <h2>Forbidden mutation controls</h2>
  <ul>${forbidden}</ul>
  <p class="note">mutationControlsPresent=${esc(String(vm.mutationControlsPresent))} · postActionEndpoints=${esc(String((vm.postActionEndpoints || []).length))} · readOnly=${esc(String(vm.readOnly))}</p>
</section>`;
}

/** Inert FIXTURE placeholder when live recovery unavailable to CC process. */
export function buildRecoveryPlaceholderReport() {
  return {
    reportId: "rrpt_cc_placeholder",
    generatedAt: new Date().toISOString(),
    stageId: "rick-recovery-validation-stage1",
    runId: "cc-placeholder",
    status: "FIXTURE_ONLY",
    recordCount: 0,
    receiptCount: 0,
    liveRecoveryVerified: false,
    liveRecoveryAuthorized: false,
    authority: {
      CLASSIFICATION: "ORDINARY_DEVELOPMENT",
      ORDINARY_BOUNDS: "FIXTURE_SANDBOX_ONLY",
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      GATE_OPEN_DECISION_C: "KEEP_CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_RECOVERY_VERIFIED: "NO",
      LIVE_RECOVERY_AUTHORIZED: "NO",
      CUSTOMER_MESSAGING: "NO",
      PRODUCTION_INFRA_MUTATION: "NO",
      CREDENTIAL_MUTATION: "NO",
      DESTRUCTIVE_RESTORE: "NO",
    },
    notes: [
      "CC presentation placeholder — FIXTURE only",
      "LIVE_RECOVERY_VERIFIED=NO",
      "LIVE_RECOVERY_AUTHORIZED=NO",
    ],
    fixtureLabels: ["FIXTURE", "FIXTURE_ONLY", "NOT_LIVE"],
  };
}
