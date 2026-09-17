/**
 * Control Center — read-only MONITORING STATUS presentation.
 * No mutation controls or POST actions. Fixtures labeled FIXTURE.
 */
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { escapeHtml } from "./html.js";

export const MONITORING_MUTATION_CONTROLS_FORBIDDEN = [
  "Open BOG From Alert",
  "Bypass Approval Gate",
  "Grant Decision D",
  "Enable Live Transport",
  "Publish Customer Status",
  "Mute All Security Gates",
  "Auto-Remediate Production",
  "Provision Credential From Alert",
];

/** Always deny — monitoring surface has no mutation path. */
export function monitoringMutationActionAllowed(_action) {
  return false;
}

export function buildMonitoringStatusView(report) {
  const health = report?.health || {};
  const components = Array.isArray(health.components) ? health.components : [];
  const authority = report?.authority || {};

  return {
    title: "MONITORING STATUS",
    readOnly: true,
    mutationControlsPresent: false,
    forbiddenControls: [...MONITORING_MUTATION_CONTROLS_FORBIDDEN],
    postActionEndpoints: [],
    overallHealth: health.overall || "UNKNOWN",
    healthProvenance: health.provenance || "UNKNOWN",
    liveHealthyCertified: false,
    fixtureHealthyCertifiesLive: false,
    openAlertCount: report?.openAlertCount ?? 0,
    eventCount: report?.eventCount ?? 0,
    components: components.map((c) => ({
      componentId: c.componentId,
      label: c.label,
      level: c.level,
      provenance: c.provenance,
      summary: c.summary,
      fixtureLabels: c.fixtureLabels || [],
      observedAt: c.observedAt || null,
    })),
    fixtureLabels: report?.fixtureLabels || [],
    lastGeneratedAt: report?.generatedAt || null,
    notes: report?.notes || [],
    authority: {
      BUSINESS_OPERATIONS_GATE_STATE,
      CLASSIFICATION: authority.CLASSIFICATION || "ORDINARY_DEVELOPMENT",
      ORDINARY_BOUNDS: authority.ORDINARY_BOUNDS || "INTERNAL_ONLY",
      LIVE_AUTHORITY_DECISION_D:
        authority.LIVE_AUTHORITY_DECISION_D || "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_HEALTH_CERTIFIED_FROM_FIXTURE: "NO",
      CUSTOMER_MESSAGING: "NO",
      PRODUCTION_INFRA_MUTATION: "NO",
      CREDENTIAL_MUTATION: "NO",
      LIVE_TRANSPORT: "NO",
    },
  };
}

/**
 * Read-only HTML section — no mutation buttons/forms.
 */
export function renderMonitoringStatusSection(vm) {
  const esc = escapeHtml;
  const rows = (vm.components || [])
    .map(
      (c) =>
        `<tr><td>${esc(c.label || c.componentId)}</td><td>${esc(c.level)}</td><td>${esc(c.provenance)}</td><td>${esc((c.fixtureLabels || []).join(", "))}</td><td>${esc(c.summary || "")}</td></tr>`,
    )
    .join("");
  const forbidden = (vm.forbiddenControls || [])
    .map((c) => `<li>${esc(c)} — denied</li>`)
    .join("");
  const fixtureNote = (vm.fixtureLabels || []).length
    ? `<p class="note"><strong>FIXTURE</strong> labels present — does not certify live health.</p>`
    : `<p class="note">No fixture labels on this view.</p>`;

  return `<section class="monitoring-status" data-readonly="true">
  <h1>${esc(vm.title || "MONITORING STATUS")}</h1>
  <p class="lede">Read-only internal monitoring. BUSINESS_OPERATIONS_GATE = ${esc(vm.authority?.BUSINESS_OPERATIONS_GATE_STATE || "CLOSED")}. LIVE_HEALTH_CERTIFIED_FROM_FIXTURE = NO. TENANT_ISOLATION_VERIFIED = NO.</p>
  <dl>
    <dt>Overall health</dt><dd><strong>${esc(vm.overallHealth)}</strong></dd>
    <dt>Health provenance</dt><dd>${esc(vm.healthProvenance)}</dd>
    <dt>Live healthy certified</dt><dd>NO</dd>
    <dt>Fixture certifies live</dt><dd>NO</dd>
    <dt>Open alerts</dt><dd>${esc(String(vm.openAlertCount))}</dd>
    <dt>Events</dt><dd>${esc(String(vm.eventCount))}</dd>
    <dt>Generated</dt><dd>${esc(vm.lastGeneratedAt || "n/a")}</dd>
  </dl>
  ${fixtureNote}
  <h2>Components</h2>
  <table class="kv"><thead><tr><th>Component</th><th>Level</th><th>Provenance</th><th>Fixture</th><th>Summary</th></tr></thead>
  <tbody>${rows || `<tr><td colspan="5">No components</td></tr>`}</tbody></table>
  <h2>Forbidden mutation controls</h2>
  <ul>${forbidden}</ul>
  <p class="note">mutationControlsPresent=${esc(String(vm.mutationControlsPresent))} · postActionEndpoints=${esc(String((vm.postActionEndpoints || []).length))} · readOnly=${esc(String(vm.readOnly))}</p>
</section>`;
}

/** Inert FIXTURE placeholder when live monitoring unavailable to CC process. */
export function buildMonitoringPlaceholderReport() {
  return {
    reportId: "mrpt_cc_placeholder",
    generatedAt: new Date().toISOString(),
    stageId: "rick-monitoring-alerting-foundation-stage1",
    runId: "cc-placeholder",
    health: {
      overall: "FIXTURE_HEALTHY",
      provenance: "FIXTURE",
      components: [
        {
          componentId: "system",
          label: "System",
          level: "FIXTURE_HEALTHY",
          provenance: "FIXTURE",
          summary: "FIXTURE placeholder — does not certify live health",
          fixtureLabels: ["FIXTURE", "FIXTURE_ONLY", "NOT_LIVE"],
        },
        {
          componentId: "controller",
          label: "Controller",
          level: "UNKNOWN",
          provenance: "UNKNOWN",
          summary: "No live evidence in CC process",
        },
      ],
      liveHealthyCertified: false,
      fixtureHealthyCertifiesLive: false,
      generatedAt: new Date().toISOString(),
      notes: [
        "CC presentation placeholder — FIXTURE only",
        "LIVE_HEALTH_CERTIFIED_FROM_FIXTURE=NO",
      ],
    },
    openAlertCount: 0,
    eventCount: 0,
    authority: {
      CLASSIFICATION: "ORDINARY_DEVELOPMENT",
      ORDINARY_BOUNDS: "INTERNAL_ONLY",
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      GATE_OPEN_DECISION_C: "KEEP_CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_HEALTH_CERTIFIED_FROM_FIXTURE: "NO",
      CUSTOMER_MESSAGING: "NO",
      PRODUCTION_INFRA_MUTATION: "NO",
      CREDENTIAL_MUTATION: "NO",
      LIVE_TRANSPORT: "NO",
    },
    notes: ["CC FIXTURE placeholder"],
    fixtureLabels: ["FIXTURE", "FIXTURE_ONLY", "NOT_LIVE"],
  };
}
