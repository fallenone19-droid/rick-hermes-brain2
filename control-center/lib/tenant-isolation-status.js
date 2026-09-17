/**
 * Control Center — read-only TENANT ISOLATION STATUS.
 * No mutation controls. TENANT_ISOLATION_VERIFIED = NO always.
 */
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { escapeHtml } from "./html.js";

export const TENANT_ISOLATION_MUTATION_CONTROLS_FORBIDDEN = [
  "Create Tenant",
  "Migrate Tenant",
  "Grant Cross-Tenant Access",
  "Disable Isolation",
  "Merge Tenant Data",
  "Impersonate Tenant",
  "Move Credential",
  "Force Cross-Tenant Restore",
  "Approve Production Tenant Use",
];

/** Always deny — tenant isolation surface has no mutation path. */
export function tenantIsolationMutationActionAllowed(_action) {
  return false;
}

export function buildTenantIsolationStatusView(report) {
  const authority = report?.authority || {};
  const composite = report?.composite || {};
  const dimensions = composite.dimensions || [];
  const shared = composite.sharedComponents || [];

  return {
    title: "TENANT ISOLATION STATUS",
    readOnly: true,
    mutationControlsPresent: false,
    forbiddenControls: [...TENANT_ISOLATION_MUTATION_CONTROLS_FORBIDDEN],
    postActionEndpoints: [],
    tenantIsolationVerified: false,
    TENANT_ISOLATION_VERIFIED: "NO",
    compositeResult: composite.result || "BLOCKED",
    blockingReasons: composite.blockingReasons || [],
    dimensions,
    sharedComponents: shared,
    fixtureLabels: report?.fixtureLabels || ["FIXTURE", "NOT_LIVE", "NOT_CUSTOMER"],
    knownGaps: report?.knownGaps || [],
    lastGeneratedAt: report?.generatedAt || null,
    authority: {
      BUSINESS_OPERATIONS_GATE_STATE,
      TI_A_DESIGN: authority.TI_A_DESIGN || "APPROVED",
      TI_B_VERIFICATION_TOOLING: authority.TI_B_VERIFICATION_TOOLING || "APPROVED",
      TI_C_LIVE_ENFORCEMENT: "IN_PROGRESS_C2A",
      TI_C2A_EPHEMERAL_PROPAGATION: "APPROVED",
      TI_C2B_DURABLE_PROPAGATION: "NOT_AUTHORIZED",
      TI_D_DATA_MIGRATION: "NOT_AUTHORIZED",
      TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED",
      TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED",
      LIVE_AUTHORITY_DECISION_D:
        authority.LIVE_AUTHORITY_DECISION_D || "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    },
  };
}

export function renderTenantIsolationStatusSection(vm) {
  const esc = escapeHtml;
  const forbidden = (vm.forbiddenControls || [])
    .map((c) => `<li>${esc(c)} — denied</li>`)
    .join("");
  const dims = (vm.dimensions || [])
    .map(
      (d) =>
        `<tr><td>${esc(d.dimension)}</td><td>${esc(d.status)}</td></tr>`,
    )
    .join("");
  const shared = (vm.sharedComponents || [])
    .map(
      (c) =>
        `<tr><td>${esc(c.componentId)}</td><td>${esc(c.classification)}</td></tr>`,
    )
    .join("");
  const blockers = (vm.blockingReasons || [])
    .slice(0, 12)
    .map((b) => `<li>${esc(b)}</li>`)
    .join("");

  return `<section class="tenant-isolation-status" data-readonly="true">
  <h1>${esc(vm.title || "TENANT ISOLATION STATUS")}</h1>
  <p class="lede">Read-only verification status. TENANT_ISOLATION_VERIFIED = NO. BUSINESS_OPERATIONS_GATE = ${esc(vm.authority?.BUSINESS_OPERATIONS_GATE_STATE || "CLOSED")}. Fixtures never certify live isolation.</p>
  <dl>
    <dt>TENANT_ISOLATION_VERIFIED</dt><dd><strong>NO</strong></dd>
    <dt>Composite</dt><dd>${esc(vm.compositeResult || "BLOCKED")}</dd>
    <dt>Generated</dt><dd>${esc(vm.lastGeneratedAt || "n/a")}</dd>
  </dl>
  <h2>Per-dimension statuses</h2>
  <table><thead><tr><th>Dimension</th><th>Status</th></tr></thead><tbody>${dims || "<tr><td colspan=2>n/a</td></tr>"}</tbody></table>
  <h2>Shared component classifications</h2>
  <table><thead><tr><th>Component</th><th>Class</th></tr></thead><tbody>${shared || "<tr><td colspan=2>n/a</td></tr>"}</tbody></table>
  <h2>Blocking conditions</h2>
  <ul>${blockers || "<li>none listed</li>"}</ul>
  <h2>Forbidden mutation controls</h2>
  <ul>${forbidden}</ul>
  <p class="note">mutationControlsPresent=${esc(String(vm.mutationControlsPresent))} · postActionEndpoints=${esc(String((vm.postActionEndpoints || []).length))} · readOnly=${esc(String(vm.readOnly))}</p>
</section>`;
}

export function buildTenantIsolationPlaceholderReport() {
  return {
    reportId: "tir_cc_placeholder",
    generatedAt: new Date().toISOString(),
    stageId: "rick-tenant-isolation-verification-stage1",
    classification: "SENSITIVE_HUMAN_REQUIRED",
    fixtureLabels: ["FIXTURE", "NOT_LIVE", "NOT_CUSTOMER"],
    knownGaps: [
      "Placeholder CC report — live composite not computed in-process",
      "TENANT_ISOLATION_VERIFIED remains NO",
    ],
    composite: {
      result: "FIXTURE_ONLY",
      tenantIsolationVerified: false,
      blockingReasons: [
        "placeholder: TENANT_ISOLATION_VERIFIED remains NO",
      ],
      dimensions: [],
      sharedComponents: [],
      generatedAt: new Date().toISOString(),
      notes: ["FIXTURE placeholder"],
    },
    authority: {
      TI_A_DESIGN: "APPROVED",
      TI_B_VERIFICATION_TOOLING: "APPROVED",
      TI_C_LIVE_ENFORCEMENT: "NOT_AUTHORIZED",
      TI_D_DATA_MIGRATION: "NOT_AUTHORIZED",
      TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED",
      TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED",
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    },
  };
}
