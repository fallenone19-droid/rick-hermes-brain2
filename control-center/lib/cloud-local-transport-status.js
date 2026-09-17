/**
 * Control Center — read-only CLOUD ↔ LOCAL TRANSPORT STATUS presentation.
 * No mutation controls or POST actions.
 */
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { escapeHtml } from "./html.js";

export const CLOUD_LOCAL_TRANSPORT_MUTATION_CONTROLS_FORBIDDEN = [
  "Enable Live Transport",
  "Connect Now",
  "Start Daemon",
  "Open Port",
  "Create Tunnel",
  "Enable VPN",
  "Disable Auth",
  "Trust Any Certificate",
  "Provision Credential",
  "Grant Remote Shell",
  "Bypass Approval",
  "Auto-Approve Remote Commands",
  "Trust This Vault Note",
  "Open Inbound Port",
];

/** Always deny — CL-B has no mutation path. */
export function cloudLocalTransportMutationActionAllowed(_action) {
  return false;
}

export function buildCloudLocalTransportStatusView(report) {
  const c = report?.composite || {};
  const live = c.liveStatus || {};
  const dimensions = Array.isArray(c.dimensions) ? c.dimensions : [];
  const endpoints = Array.isArray(c.endpoints) ? c.endpoints : [];

  return {
    title: "CLOUD ↔ LOCAL TRANSPORT STATUS",
    readOnly: true,
    mutationControlsPresent: false,
    forbiddenControls: [...CLOUD_LOCAL_TRANSPORT_MUTATION_CONTROLS_FORBIDDEN],
    postActionEndpoints: [],
    transportClassification:
      c.channelClassification || "EXTERNAL_SYNC_SECURITY_DEPENDENCY",
    liveSecureTransportVerified: "NO",
    windowsLocalEndpointVerified: "NO",
    observedVsAssumedEndpoints: endpoints.map((e) => ({
      endpointKind: e.endpointKind,
      endpointId: e.endpointId,
      observedVsAssumed: e.observedVsAssumed,
      hostLabel: e.hostLabel || null,
      bindAddress: e.bindAddress || null,
    })),
    authenticationStatus:
      dimensions.find((d) => d.dimension === "AUTHENTICATION_IN_TRANSIT")
        ?.status || "NOT_CONFIGURED",
    encryptionIntegrityStatus: {
      encryption:
        dimensions.find((d) => d.dimension === "ENCRYPTION_IN_TRANSIT")
          ?.status || "UNKNOWN",
      integrity:
        dimensions.find((d) => d.dimension === "MESSAGE_INTEGRITY")?.status ||
        "UNVERIFIED_DESIGN",
    },
    replayProtectionStatus:
      dimensions.find((d) => d.dimension === "REPLAY_PROTECTION")?.status ||
      "NOT_CONFIGURED",
    protocolVersion: "cloud-local-transport-fixture/1.0.0 (fixture registry only)",
    sessionState: "NOT_CONFIGURED (no live session)",
    evidenceSource:
      dimensions[0]?.evidence?.[0]?.source || "AUDIT_HELPER",
    freshnessWarnings: dimensions
      .flatMap((d) => d.evidence || [])
      .filter((e) => e.freshness === "STALE")
      .map((e) => `${e.dimension}:${e.evidenceId}`),
    reconcileRequired: dimensions.some(
      (d) => d.status === "RECONCILE_REQUIRED",
    )
      ? "YES"
      : "NO",
    knownGaps: dimensions.flatMap((d) => d.gaps || []),
    perDimension: dimensions.map((d) => ({
      dimension: d.dimension,
      status: d.status,
      evidenceSource: d.evidence?.[0]?.source || null,
      freshness: d.evidence?.[0]?.freshness || null,
      gaps: d.gaps || [],
      notes: d.notes || [],
    })),
    compositeStatus: c.compositeStatus || "UNKNOWN",
    lastVerifiedTimestamp: c.generatedAt || null,
    authority: {
      BUSINESS_OPERATIONS_GATE_STATE,
      CL_C_PERSISTENT_CONNECTION: "NOT_AUTHORIZED",
      CL_D_NETWORK_TUNNEL_RELAY: "NOT_AUTHORIZED",
      CL_E_REMOTE_EXECUTION: "NOT_AUTHORIZED",
      CL_F_CREDENTIAL_MUTATION: "NOT_AUTHORIZED",
      CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED:
        live.CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED || "NO",
      CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED:
        live.CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED || "NO",
      TENANT_ISOLATION_VERIFIED: "NO",
      AUTHORITY_EXPANSION: "NO",
      REAL_TRANSPORT_MUTATIONS_EXECUTED: "NO",
    },
  };
}

/**
 * Read-only HTML section — no mutation buttons/forms.
 */
export function renderCloudLocalTransportStatusSection(vm) {
  const esc = escapeHtml;
  const dimRows = (vm.perDimension || [])
    .map(
      (d) =>
        `<tr><td>${esc(d.dimension)}</td><td>${esc(d.status)}</td><td>${esc(d.evidenceSource || "")}</td><td>${esc(d.freshness || "")}</td><td>${esc((d.gaps || []).join("; "))}</td></tr>`,
    )
    .join("");
  const epRows = (vm.observedVsAssumedEndpoints || [])
    .map(
      (e) =>
        `<tr><td>${esc(e.endpointKind)}</td><td>${esc(e.observedVsAssumed)}</td><td><code>${esc(e.endpointId || "")}</code></td><td>${esc(e.bindAddress || "")}</td></tr>`,
    )
    .join("");
  const forbidden = (vm.forbiddenControls || [])
    .map((c) => `<li>${esc(c)} — denied</li>`)
    .join("");
  const freshness = (vm.freshnessWarnings || []).length
    ? `<ul>${vm.freshnessWarnings.map((w) => `<li class="bad">${esc(w)}</li>`).join("")}</ul>`
    : `<p class="note">No stale-evidence warnings in this view.</p>`;
  const gaps = (vm.knownGaps || []).length
    ? `<ul>${vm.knownGaps.map((g) => `<li>${esc(g)}</li>`).join("")}</ul>`
    : `<p class="note">No additional gaps listed.</p>`;

  return `<section class="cloud-local-transport-status" data-readonly="true">
  <h1>${esc(vm.title || "CLOUD ↔ LOCAL TRANSPORT STATUS")}</h1>
  <p class="lede">Read-only presentation. CL-C/D/E/F NOT_AUTHORIZED. BUSINESS_OPERATIONS_GATE = ${esc(vm.authority?.BUSINESS_OPERATIONS_GATE_STATE || "CLOSED")}. CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED = NO.</p>
  <dl>
    <dt>Transport classification</dt><dd><strong>${esc(vm.transportClassification)}</strong></dd>
    <dt>Live secure transport verified</dt><dd>NO</dd>
    <dt>Windows Local endpoint verified</dt><dd>NO</dd>
    <dt>Authentication status</dt><dd>${esc(vm.authenticationStatus)}</dd>
    <dt>Encryption</dt><dd>${esc(vm.encryptionIntegrityStatus?.encryption)}</dd>
    <dt>Integrity</dt><dd>${esc(vm.encryptionIntegrityStatus?.integrity)}</dd>
    <dt>Replay protection</dt><dd>${esc(vm.replayProtectionStatus)}</dd>
    <dt>Protocol version</dt><dd>${esc(vm.protocolVersion)}</dd>
    <dt>Session state</dt><dd>${esc(vm.sessionState)}</dd>
    <dt>Evidence source</dt><dd>${esc(vm.evidenceSource)}</dd>
    <dt>Reconcile required</dt><dd>${esc(vm.reconcileRequired)}</dd>
    <dt>Composite</dt><dd><strong>${esc(vm.compositeStatus)}</strong></dd>
    <dt>Last attestation</dt><dd>${esc(vm.lastVerifiedTimestamp || "n/a")}</dd>
  </dl>
  <h2>Observed vs assumed endpoints</h2>
  <table class="kv"><thead><tr><th>Kind</th><th>Observed/Assumed</th><th>Id</th><th>Bind</th></tr></thead>
  <tbody>${epRows || `<tr><td colspan="4">No endpoints</td></tr>`}</tbody></table>
  <h2>Per-dimension status</h2>
  <table class="kv"><thead><tr><th>Dimension</th><th>Status</th><th>Evidence</th><th>Freshness</th><th>Gaps</th></tr></thead>
  <tbody>${dimRows || `<tr><td colspan="5">No dimensions</td></tr>`}</tbody></table>
  <h2>Freshness / stale warnings</h2>
  ${freshness}
  <h2>Known gaps</h2>
  ${gaps}
  <h2>Forbidden mutation controls</h2>
  <ul>${forbidden}</ul>
  <p class="note">mutationControlsPresent=${esc(String(vm.mutationControlsPresent))} · postActionEndpoints=${esc(String((vm.postActionEndpoints || []).length))} · readOnly=${esc(String(vm.readOnly))}</p>
</section>`;
}

/** Inert placeholder when live attestation unavailable to CC process. */
export function buildCloudLocalTransportPlaceholderReport() {
  const dims = [
    "CHANNEL_CLASSIFICATION",
    "LIVE_SOCKET_SESSION",
    "ENCRYPTION_IN_TRANSIT",
    "AUTHENTICATION_IN_TRANSIT",
    "MUTUAL_AUTHENTICATION",
    "NODE_HOST_IDENTITY_BINDING",
    "MESSAGE_INTEGRITY",
    "REPLAY_PROTECTION",
    "COMMAND_AUTH_SEPARATION",
    "REMOTE_EXECUTION_BOUNDARY",
    "IDEMPOTENCY_DUPLICATE",
    "DISCONNECT_RESUME",
    "NETWORK_EXPOSURE",
    "TUNNEL_VPN_RELAY",
    "SECRET_TOKEN_HANDLING",
    "TENANT_BOUNDARY",
    "CONTROL_CENTER_STATUS_SURFACE",
    "AUTHORITY_GATES_UNCHANGED",
  ];
  return {
    composite: {
      observerEndpoint: "CONTROL_CENTER",
      endpoints: [
        {
          endpointKind: "CURSOR_CLOUD_AGENT",
          endpointId: "cc_placeholder_cloud",
          observedVsAssumed: "ASSUMED",
        },
        {
          endpointKind: "WINDOWS_LOCAL_RICK",
          endpointId: "cc_placeholder_windows",
          observedVsAssumed: "ASSUMED",
        },
      ],
      dimensions: dims.map((dimension) => ({
        dimension,
        status:
          dimension === "CHANNEL_CLASSIFICATION"
            ? "EXTERNAL_SYNC_SECURITY_DEPENDENCY"
            : dimension === "MESSAGE_INTEGRITY"
              ? "UNVERIFIED_DESIGN"
              : dimension === "ENCRYPTION_IN_TRANSIT" ||
                  dimension === "AUTHENTICATION_IN_TRANSIT"
                ? "PROVIDER_DEPENDENT"
                : "NOT_CONFIGURED",
        evidence: [],
        notes: ["CC presentation placeholder — live attest via CL-B module"],
        gaps: [],
      })),
      channelClassification: "EXTERNAL_SYNC_SECURITY_DEPENDENCY",
      compositeStatus: "EXTERNAL_SYNC_SECURITY_DEPENDENCY",
      liveStatus: {
        CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED: "NO",
        SECURE_TRANSPORT_VERIFIED: "NO",
        CURRENT_WINDOWS_LOCAL_ENDPOINT_VERIFIED: "NO",
        CURRENT_SECURE_CHANNEL_STATUS: "NOT_CONFIGURED",
      },
      tenantIsolationVerified: false,
      externalVerificationRequired: true,
      generatedAt: new Date().toISOString(),
      notes: ["CC presentation foundation — live attest via CL-B separately"],
    },
  };
}
