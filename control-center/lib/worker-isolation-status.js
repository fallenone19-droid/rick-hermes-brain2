/**
 * Control Center — read-only WORKER ISOLATION STATUS presentation.
 * No mutation controls or POST actions.
 */
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { escapeHtml } from "./html.js";

export const WORKER_ISOLATION_MUTATION_CONTROLS_FORBIDDEN = [
  "Increase Worker Access",
  "Grant More Permissions",
  "Disable Isolation",
  "Enable Shell",
  "Enable Network",
  "Share Secrets",
  "Privileged Worker",
  "Apply Sandbox Hardening",
];

/** Always deny — WS-B has no mutation path. */
export function workerIsolationMutationActionAllowed(_action) {
  return false;
}

export function buildWorkerIsolationStatusView(report) {
  const c = report?.composite || {};
  const runtime = c.runtime || {};
  const dimensions = Array.isArray(c.dimensions) ? c.dimensions : [];

  return {
    title: "WORKER ISOLATION STATUS",
    readOnly: true,
    mutationControlsPresent: false,
    forbiddenControls: [...WORKER_ISOLATION_MUTATION_CONTROLS_FORBIDDEN],
    postActionEndpoints: [],
    workerPrincipal: runtime.workerPrincipalId || null,
    parentController: runtime.parentControllerId || null,
    runtimeEnvironment: {
      runtimeKind: runtime.runtimeKind || "UNKNOWN_RUNTIME",
      environmentKind: runtime.environmentKind || "UNKNOWN",
      runtimeId: runtime.runtimeId || null,
      observerRuntime: runtime.observerRuntime || null,
      observedAt: runtime.observedAt || null,
    },
    stageRunTask: {
      stageId: runtime.stageId || null,
      runId: runtime.runId || null,
      taskId: runtime.taskId || null,
    },
    workspace: runtime.workspaceRoot || null,
    perDimension: dimensions.map((d) => ({
      dimension: d.dimension,
      status: d.status,
      evidenceSource: d.evidence?.[0]?.source || null,
      freshness: d.evidence?.[0]?.freshness || null,
      filesystemClass: d.filesystemClass || null,
      gaps: d.gaps || [],
      externalVerificationRequired: Boolean(d.externalVerificationRequired),
      notes: d.notes || [],
    })),
    freshnessWarnings: dimensions
      .flatMap((d) => d.evidence || [])
      .filter((e) => e.freshness === "STALE")
      .map((e) => `${e.dimension}:${e.evidenceId}`),
    gaps: dimensions.flatMap((d) => d.gaps || []),
    externalVerificationRequired: Boolean(c.externalVerificationRequired),
    compositeStatus: c.compositeStatus || "UNKNOWN",
    tenantIsolationVerified: false,
    lastVerifiedTimestamp: c.generatedAt || null,
    authority: {
      BUSINESS_OPERATIONS_GATE_STATE,
      WS_C_RUNTIME_SANDBOX_MUTATION: "NOT_AUTHORIZED",
      WS_D_HOST_SECURITY_RECONFIG: "NOT_AUTHORIZED",
      WS_E_WORKER_CAPABILITY_EXPANSION: "NOT_AUTHORIZED",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      REAL_SANDBOX_MUTATIONS_EXECUTED: "NO",
    },
  };
}

/**
 * Read-only HTML section — no mutation buttons/forms.
 * @param {ReturnType<typeof buildWorkerIsolationStatusView>} vm
 */
export function renderWorkerIsolationStatusSection(vm) {
  const esc = escapeHtml;
  const dimRows = (vm.perDimension || [])
    .map(
      (d) =>
        `<tr><td>${esc(d.dimension)}</td><td>${esc(d.status)}</td><td>${esc(d.evidenceSource || "")}</td><td>${esc(d.freshness || "")}</td><td>${esc((d.gaps || []).join("; "))}</td></tr>`,
    )
    .join("");
  const forbidden = (vm.forbiddenControls || [])
    .map((c) => `<li>${esc(c)} — denied</li>`)
    .join("");
  const freshness = (vm.freshnessWarnings || []).length
    ? `<ul>${vm.freshnessWarnings.map((w) => `<li class="bad">${esc(w)}</li>`).join("")}</ul>`
    : `<p class="note">No stale-evidence warnings in this view.</p>`;

  return `<section class="worker-isolation-status" data-readonly="true">
  <h1>${esc(vm.title || "WORKER ISOLATION STATUS")}</h1>
  <p class="lede">Read-only presentation. WS-C/D/E mutation not authorized. BUSINESS_OPERATIONS_GATE = ${esc(vm.authority?.BUSINESS_OPERATIONS_GATE_STATE || "CLOSED")}. TENANT_ISOLATION_VERIFIED = NO.</p>
  <dl>
    <dt>Worker principal</dt><dd><code>${esc(vm.workerPrincipal || "n/a")}</code></dd>
    <dt>Parent / controller</dt><dd><code>${esc(vm.parentController || "n/a")}</code></dd>
    <dt>Runtime kind</dt><dd>${esc(vm.runtimeEnvironment?.runtimeKind)}</dd>
    <dt>Environment</dt><dd>${esc(vm.runtimeEnvironment?.environmentKind)}</dd>
    <dt>Runtime id</dt><dd><code>${esc(vm.runtimeEnvironment?.runtimeId || "n/a")}</code></dd>
    <dt>Stage / run / task</dt><dd>${esc(vm.stageRunTask?.stageId || "n/a")} / ${esc(vm.stageRunTask?.runId || "n/a")} / ${esc(vm.stageRunTask?.taskId || "n/a")}</dd>
    <dt>Workspace</dt><dd><code>${esc(vm.workspace || "n/a")}</code></dd>
    <dt>External verification required</dt><dd>${vm.externalVerificationRequired ? "YES" : "NO"}</dd>
    <dt>Last verified</dt><dd>${esc(vm.lastVerifiedTimestamp || "n/a")}</dd>
    <dt>Composite</dt><dd><strong>${esc(vm.compositeStatus)}</strong></dd>
    <dt>Tenant isolation verified</dt><dd>NO</dd>
  </dl>
  <h2>Per-dimension status</h2>
  <table class="kv"><thead><tr><th>Dimension</th><th>Status</th><th>Evidence</th><th>Freshness</th><th>Gaps</th></tr></thead>
  <tbody>${dimRows || `<tr><td colspan="5">No dimensions</td></tr>`}</tbody></table>
  <h2>Freshness / stale warnings</h2>
  ${freshness}
  <h2>Forbidden mutation controls</h2>
  <ul>${forbidden}</ul>
  <p class="note">mutationControlsPresent=${esc(String(vm.mutationControlsPresent))} · postActionEndpoints=${esc(String((vm.postActionEndpoints || []).length))} · readOnly=${esc(String(vm.readOnly))}</p>
</section>`;
}

/** Inert placeholder when live attestation unavailable to CC process. */
export function buildWorkerIsolationPlaceholderReport() {
  const dims = [
    "PRINCIPAL_IDENTITY",
    "AUTHORITY",
    "FILESYSTEM",
    "WORKSPACE",
    "SECRET_ENVIRONMENT",
    "NETWORK",
    "PROCESS_SUBPROCESS",
    "TOOL_CAPABILITY",
    "MEMORY_CONTEXT",
    "TENANT_CUSTOMER",
    "CONCURRENCY_RACE",
    "CLEANUP_LIFECYCLE",
  ];
  return {
    composite: {
      runtime: {
        runtimeKind: "IN_PROCESS_NODE_WORKER",
        environmentKind: "IN_PROCESS",
        runtimeId: "cc_placeholder",
        workerPrincipalId: null,
        parentControllerId: null,
        stageId: "rick-worker-sandbox-isolation-stage1",
        runId: null,
        taskId: null,
        observedAt: new Date().toISOString(),
        observerRuntime: "CURSOR_CLOUD_AGENT",
        workspaceRoot: null,
      },
      dimensions: dims.map((dimension) => ({
        dimension,
        status:
          dimension === "TENANT_CUSTOMER"
            ? "EXTERNAL_VERIFICATION_REQUIRED"
            : dimension === "SECRET_ENVIRONMENT" ||
                dimension === "PROCESS_SUBPROCESS" ||
                dimension === "NETWORK"
              ? "NOT_ISOLATED"
              : "UNKNOWN",
        evidence: [],
        notes: ["CC presentation placeholder — live attest via WS-B module"],
        gaps: [],
      })),
      compositeStatus: "NOT_ISOLATED",
      tenantIsolationVerified: false,
      externalVerificationRequired: true,
      generatedAt: new Date().toISOString(),
      notes: ["CC presentation foundation — live attest via WS-B separately"],
    },
  };
}
