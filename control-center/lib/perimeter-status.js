/**
 * Control Center — read-only HOST PERIMETER STATUS presentation foundation.
 * No mutation controls or POST actions.
 */
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";
import { escapeHtml } from "./html.js";

export const PERIMETER_MUTATION_CONTROLS_FORBIDDEN = [
  "Fix Firewall",
  "Open Port",
  "Close Port",
  "Enable Remote Access",
  "Open Public Access",
  "Apply Cloud Firewall",
  "Apply Remediation",
];

/** Always deny — HP-B has no mutation path. */
export function perimeterMutationActionAllowed(_action) {
  void _action;
  return false;
}

export function buildPerimeterStatusView(report) {
  const c = report?.composite || {};
  const host = c.host || {};
  const scopes = Array.isArray(c.scopes) ? c.scopes : [];
  const byScope = Object.fromEntries(scopes.map((s) => [s.scope, s]));

  const listeners = byScope.LISTENERS;
  const firewall = byScope.HOST_FIREWALL;
  const cloud = byScope.CLOUD_SG;
  const win = scopes.find((s) => s.host?.hostKind === "WINDOWS_LOCAL_RICK");

  const sockets = listeners?.evidence?.[0]?.details?.sockets || [];
  const knownListeners = sockets.filter(
    (s) => s && (s.port === 3847 || s.port === 11434 || s.port === 8788),
  );
  const unexpectedListeners = sockets.filter(
    (s) =>
      s &&
      !(s.port === 3847 || s.port === 11434 || s.port === 8788) &&
      /0\.0\.0\.0|::/.test(String(s.addr || s.localAddress || "")),
  );

  return {
    title: "HOST PERIMETER STATUS",
    readOnly: true,
    mutationControlsPresent: false,
    forbiddenControls: [...PERIMETER_MUTATION_CONTROLS_FORBIDDEN],
    postActionEndpoints: [], // none — presentation only
    hostIdentity: {
      hostKind: host.hostKind || "UNKNOWN_HOST",
      hostId: host.hostId || null,
      platform: host.platform || "unknown",
      runtimeKind: host.runtimeKind || "unknown",
      observedAt: host.observedAt || null,
      observerRuntime: host.observerRuntime || null,
    },
    firewallState: firewall?.status || "UNKNOWN",
    cloudPerimeterState: cloud?.status || "UNKNOWN",
    knownListeners,
    unexpectedListeners,
    exposureClassification: listeners?.exposureClass || "UNKNOWN",
    tlsState: byScope.TLS?.status || "UNKNOWN",
    remoteAccessState: byScope.REMOTE_ACCESS?.status || "UNKNOWN",
    externalVerificationRequired: Boolean(c.externalOpsVerificationRequired),
    lastVerifiedTimestamp: c.generatedAt || null,
    evidenceSource: scopes[0]?.evidence?.[0]?.source || null,
    freshnessWarnings: scopes
      .flatMap((s) => s.evidence || [])
      .filter((e) => e.freshness === "STALE")
      .map((e) => `${e.scope}:${e.evidenceId}`),
    remediationRequired:
      c.compositeStatus === "NOT_ENFORCED" ||
      c.compositeStatus === "UNSAFE_EXPOSURE_DETECTED" ||
      c.compositeStatus === "EXTERNAL_VERIFICATION_REQUIRED",
    windowsLocalHostVerified: Boolean(c.windowsLocalHostVerified),
    windowsScopeStatus: win?.status || "EXTERNAL_VERIFICATION_REQUIRED",
    compositeStatus: c.compositeStatus || "UNKNOWN",
    perScope: scopes.map((s) => ({
      scope: s.scope,
      status: s.status,
      hostKind: s.host?.hostKind,
      hostId: s.host?.hostId,
    })),
    authority: {
      BUSINESS_OPERATIONS_GATE_STATE,
      HP_C_HOST_FIREWALL_MUTATION: "NOT_AUTHORIZED",
      HP_D_CLOUD_PERIMETER_MUTATION: "NOT_AUTHORIZED",
      HP_E_PUBLIC_REMOTE_EXPOSURE: "NOT_AUTHORIZED",
      NETWORK_MUTATION_AUTHORITY: "NOT_AUTHORIZED",
    },
    remediationProposalOnly: report?.remediation
      ? {
          PROPOSAL_ONLY: true,
          NOT_EXECUTED: true,
          REQUIRES_HP_C_OR_HP_D: true,
        }
      : null,
  };
}

/**
 * Read-only HTML section — no mutation buttons/forms.
 * @param {ReturnType<typeof buildPerimeterStatusView>} vm
 */
export function renderPerimeterStatusSection(vm) {
  const esc = escapeHtml;
  const scopeRows = (vm.perScope || [])
    .map(
      (s) =>
        `<tr><td>${esc(s.scope)}</td><td>${esc(s.status)}</td><td>${esc(s.hostKind || "")}</td><td><code>${esc(s.hostId || "")}</code></td></tr>`,
    )
    .join("");
  const forbidden = (vm.forbiddenControls || [])
    .map((c) => `<li>${esc(c)} — denied</li>`)
    .join("");
  const freshness = (vm.freshnessWarnings || []).length
    ? `<ul>${vm.freshnessWarnings.map((w) => `<li class="bad">${esc(w)}</li>`).join("")}</ul>`
    : `<p class="note">No stale-evidence warnings in this view.</p>`;

  return `<section class="host-perimeter-status" data-readonly="true">
  <h1>${esc(vm.title || "HOST PERIMETER STATUS")}</h1>
  <p class="lede">Read-only presentation. HP-C/D/E mutation not authorized. BUSINESS_OPERATIONS_GATE = ${esc(vm.authority?.BUSINESS_OPERATIONS_GATE_STATE || "CLOSED")}.</p>
  <dl>
    <dt>Host kind</dt><dd>${esc(vm.hostIdentity?.hostKind)}</dd>
    <dt>Host id</dt><dd><code>${esc(vm.hostIdentity?.hostId || "n/a")}</code></dd>
    <dt>Platform / runtime</dt><dd>${esc(vm.hostIdentity?.platform)} / ${esc(vm.hostIdentity?.runtimeKind)}</dd>
    <dt>Observed at</dt><dd>${esc(vm.hostIdentity?.observedAt || "n/a")}</dd>
    <dt>Firewall state</dt><dd>${esc(vm.firewallState)}</dd>
    <dt>Cloud perimeter</dt><dd>${esc(vm.cloudPerimeterState)}</dd>
    <dt>Exposure</dt><dd>${esc(vm.exposureClassification)}</dd>
    <dt>TLS</dt><dd>${esc(vm.tlsState)}</dd>
    <dt>Remote access</dt><dd>${esc(vm.remoteAccessState)}</dd>
    <dt>External verification required</dt><dd>${vm.externalVerificationRequired ? "YES" : "NO"}</dd>
    <dt>Windows Local Rick verified</dt><dd>${vm.windowsLocalHostVerified ? "YES" : "NO"} (${esc(vm.windowsScopeStatus)})</dd>
    <dt>Last verified</dt><dd>${esc(vm.lastVerifiedTimestamp || "n/a")}</dd>
    <dt>Evidence source</dt><dd>${esc(vm.evidenceSource || "n/a")}</dd>
    <dt>Composite</dt><dd><strong>${esc(vm.compositeStatus)}</strong></dd>
    <dt>Remediation required</dt><dd>${vm.remediationRequired ? "YES (proposal only)" : "NO"}</dd>
  </dl>
  <h2>Per-scope status</h2>
  <table class="kv"><thead><tr><th>Scope</th><th>Status</th><th>Host kind</th><th>Host id</th></tr></thead>
  <tbody>${scopeRows || `<tr><td colspan="4">No scopes</td></tr>`}</tbody></table>
  <h2>Freshness / stale warnings</h2>
  ${freshness}
  <h2>Forbidden mutation controls</h2>
  <ul>${forbidden}</ul>
  <p class="note">mutationControlsPresent=${esc(String(vm.mutationControlsPresent))} · postActionEndpoints=${esc(String((vm.postActionEndpoints || []).length))} · readOnly=${esc(String(vm.readOnly))}</p>
  ${
    vm.remediationProposalOnly
      ? `<p class="note">Remediation: PROPOSAL_ONLY / NOT_EXECUTED / REQUIRES_HP_C_OR_HP_D</p>`
      : ""
  }
</section>`;
}

/** Inert placeholder report when live attestation is unavailable to CC process. */
export function buildExternalOpsPlaceholderReport() {
  return {
    composite: {
      host: {
        hostKind: "CURSOR_CLOUD_AGENT",
        hostId: "cc_placeholder",
        platform: "linux",
        runtimeKind: "cloud_linux",
        observedAt: new Date().toISOString(),
        observerRuntime: "CURSOR_CLOUD_AGENT",
      },
      scopes: [
        {
          scope: "LISTENERS",
          status: "UNKNOWN",
          host: { hostKind: "CURSOR_CLOUD_AGENT", hostId: "cc_placeholder" },
          evidence: [],
          exposureClass: "UNKNOWN",
        },
        {
          scope: "HOST_FIREWALL",
          status: "EXTERNAL_VERIFICATION_REQUIRED",
          host: { hostKind: "CURSOR_CLOUD_AGENT", hostId: "cc_placeholder" },
          evidence: [],
        },
        {
          scope: "CLOUD_SG",
          status: "EXTERNAL_VERIFICATION_REQUIRED",
          host: { hostKind: "CLOUD_PROVIDER_PERIMETER", hostId: "cloud_placeholder" },
          evidence: [],
        },
        {
          scope: "HOST_FIREWALL",
          status: "EXTERNAL_VERIFICATION_REQUIRED",
          host: {
            hostKind: "WINDOWS_LOCAL_RICK",
            hostId: "ext_windows_local_rick_unverified",
          },
          evidence: [],
        },
      ],
      compositeStatus: "EXTERNAL_VERIFICATION_REQUIRED",
      windowsLocalHostVerified: false,
      externalOpsVerificationRequired: true,
      generatedAt: new Date().toISOString(),
      notes: ["CC presentation foundation — live attest via HP-B module separately"],
    },
    remediation: {
      PROPOSAL_ONLY: true,
      NOT_EXECUTED: true,
      REQUIRES_HP_C_OR_HP_D: true,
    },
  };
}
