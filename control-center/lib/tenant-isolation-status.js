/**
 * Control Center — read-only TENANT ISOLATION STATUS.
 * No mutation controls. Certification from durable GAP-04 / HRS (fail-closed).
 */
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { escapeHtml } from "./html.js";
import { resolveTenantIsolationCertification } from "./tenant-isolation-cert.js";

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

export function buildTenantIsolationStatusView(report, opts = {}) {
  const authority = report?.authority || {};
  const composite = report?.composite || {};
  const dimensions = composite.dimensions || [];
  const shared = composite.sharedComponents || [];
  const cert = resolveTenantIsolationCertification(opts.rickRoot, {
    snapshotPath: opts.snapshotPath,
    manifestCert: opts.manifestCert,
  });
  const verifiedLabel = cert.TENANT_ISOLATION_VERIFIED;

  return {
    title: "TENANT ISOLATION STATUS",
    readOnly: true,
    mutationControlsPresent: false,
    forbiddenControls: [...TENANT_ISOLATION_MUTATION_CONTROLS_FORBIDDEN],
    postActionEndpoints: [],
    tenantIsolationVerified: cert.tenantIsolationVerified,
    TENANT_ISOLATION_VERIFIED: verifiedLabel,
    certificationSource: cert.source,
    compositeResult: composite.result || "BLOCKED",
    blockingReasons: composite.blockingReasons || [],
    dimensions,
    sharedComponents: shared,
    fixtureLabels: report?.fixtureLabels || ["FIXTURE", "NOT_LIVE", "NOT_CUSTOMER"],
    knownGaps: report?.knownGaps || [],
    lastGeneratedAt: report?.generatedAt || null,
    authority: {
      BUSINESS_OPERATIONS_GATE_STATE:
        cert.BUSINESS_OPERATIONS_GATE || BUSINESS_OPERATIONS_GATE_STATE,
      TI_A_DESIGN: authority.TI_A_DESIGN || "APPROVED",
      TI_B_VERIFICATION_TOOLING: authority.TI_B_VERIFICATION_TOOLING || "APPROVED",
      TI_C_LIVE_ENFORCEMENT: "IN_PROGRESS_C2A",
      TI_C2A_EPHEMERAL_PROPAGATION: "APPROVED",
      TI_C2B_DURABLE_PROPAGATION: "NOT_AUTHORIZED",
      TI_D_DATA_MIGRATION: "NOT_AUTHORIZED",
      TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED",
      TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED",
      LIVE_AUTHORITY_DECISION_D:
        cert.LIVE_AUTHORITY_DECISION_D ||
        authority.LIVE_AUTHORITY_DECISION_D ||
        "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: verifiedLabel,
      ACCEPT_TENANT_ISOLATION_VERIFIED: cert.ACCEPT_TENANT_ISOLATION_VERIFIED,
      FINAL_TENANT_ISOLATION_ACCEPTANCE: cert.FINAL_TENANT_ISOLATION_ACCEPTANCE,
      AUTHORITY_EXPANSION: "NO",
      REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    },
  };
}

export function renderTenantIsolationStatusSection(vm) {
  const esc = escapeHtml;
  const verified = vm.TENANT_ISOLATION_VERIFIED || "NO";
  const bog =
    vm.authority?.BUSINESS_OPERATIONS_GATE_STATE ||
    BUSINESS_OPERATIONS_GATE_STATE;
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
  const gaps = (vm.knownGaps || [])
    .slice(0, 8)
    .map((g) => `<li>${esc(g)}</li>`)
    .join("");

  return `<section class="tenant-isolation-status" data-readonly="true">
  <h1>${esc(vm.title || "TENANT ISOLATION STATUS")}</h1>
  <p class="lede">Read-only verification status. TENANT_ISOLATION_VERIFIED = ${esc(verified)} (source=${esc(vm.certificationSource || "fail_closed")}). BUSINESS_OPERATIONS_GATE = ${esc(bog)}. Fixtures never mutate isolation; live certification comes from durable GAP-04 / HRS only.</p>
  <dl>
    <dt>TENANT_ISOLATION_VERIFIED</dt><dd><strong>${esc(verified)}</strong></dd>
    <dt>Composite</dt><dd>${esc(vm.compositeResult || "BLOCKED")}</dd>
    <dt>Generated</dt><dd>${esc(vm.lastGeneratedAt || "n/a")}</dd>
  </dl>
  <h2>Per-dimension statuses</h2>
  <table class="data"><thead><tr><th>Dimension</th><th>Status</th></tr></thead><tbody>${dims || `<tr><td colspan="2">NO DATA — live composite is not computed on this page.</td></tr>`}</tbody></table>
  <h2>Shared component classifications</h2>
  <table class="data"><thead><tr><th>Component</th><th>Class</th></tr></thead><tbody>${shared || `<tr><td colspan="2">NO DATA — live composite is not computed on this page.</td></tr>`}</tbody></table>
  ${gaps ? `<h2>Known gaps</h2><ul>${gaps}</ul>` : ""}
  <h2>Blocking conditions</h2>
  <ul>${blockers || "<li>none listed</li>"}</ul>
  <h2>Forbidden mutation controls</h2>
  <ul>${forbidden}</ul>
  <p class="note">mutationControlsPresent=${esc(String(vm.mutationControlsPresent))} · postActionEndpoints=${esc(String((vm.postActionEndpoints || []).length))} · readOnly=${esc(String(vm.readOnly))}</p>
</section>`;
}

export function buildTenantIsolationPlaceholderReport() {
  const cert = resolveTenantIsolationCertification();
  const verified = cert.TENANT_ISOLATION_VERIFIED;
  const gaps =
    verified === "YES"
      ? [
          "Placeholder CC report — live composite not computed in-process",
          "TENANT_ISOLATION_VERIFIED certified via durable GAP-04 / HRS",
        ]
      : [
          "Placeholder CC report — live composite not computed in-process",
          "TENANT_ISOLATION_VERIFIED remains NO (no durable ACCEPT)",
        ];
  return {
    reportId: "tir_cc_placeholder",
    generatedAt: new Date().toISOString(),
    stageId: "rick-tenant-isolation-verification-stage1",
    classification: "SENSITIVE_HUMAN_REQUIRED",
    fixtureLabels: ["FIXTURE", "NOT_LIVE", "NOT_CUSTOMER"],
    knownGaps: gaps,
    composite: {
      result: verified === "YES" ? "CERTIFIED_DURABLE" : "FIXTURE_ONLY",
      tenantIsolationVerified: cert.tenantIsolationVerified,
      blockingReasons:
        verified === "YES"
          ? []
          : ["placeholder: TENANT_ISOLATION_VERIFIED remains NO"],
      dimensions: [],
      sharedComponents: [],
      generatedAt: new Date().toISOString(),
      notes: ["FIXTURE placeholder + durable certification overlay"],
    },
    authority: {
      TI_A_DESIGN: "APPROVED",
      TI_B_VERIFICATION_TOOLING: "APPROVED",
      TI_C_LIVE_ENFORCEMENT: "NOT_AUTHORIZED",
      TI_D_DATA_MIGRATION: "NOT_AUTHORIZED",
      TI_E_CREDENTIAL_CHANGES: "NOT_AUTHORIZED",
      TI_F_PRODUCTION_TENANT_USE: "NOT_AUTHORIZED",
      BUSINESS_OPERATIONS_GATE: cert.BUSINESS_OPERATIONS_GATE,
      LIVE_AUTHORITY_DECISION_D: cert.LIVE_AUTHORITY_DECISION_D,
      TENANT_ISOLATION_VERIFIED: verified,
      AUTHORITY_EXPANSION: "NO",
      REAL_TENANT_MUTATIONS_EXECUTED: "NO",
    },
  };
}
