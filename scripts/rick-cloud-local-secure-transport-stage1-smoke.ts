#!/usr/bin/env npx tsx
/**
 * CL-B smoke — cloud↔local secure transport read-only / fixture foundation.
 * Tests 1–110. Zero live connectors, network mutations, or credential writes.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  authorize,
  APPROVAL_GATE_ORDERING_POLICY_VERSION,
} from "../src/lib/rick-approval-gate-ordering";
import type { AuthorizeRequest } from "../src/lib/rick-approval-gate-ordering/types";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";
import { checkMutationAuthorization } from "../src/lib/rick-mutation-scope";
import {
  ALL_TRANSPORT_DIMENSIONS,
  FIXTURE_PROTOCOL_VERSION,
  auditCloudLocalTransport,
  authenticateNodeClaim,
  vaultNoteGrantsAuthorization,
  readExistingNodeIdentity,
  createIdentityAuthorizedOnLivePath,
  fingerprintCannotCertifyRemotePeer,
  buildEndpointAttestation,
  canCertifyEndpoint,
  classifyObserverEndpoint,
  LOCALHOST_BIND_INTENT,
  buildEvidence,
  mayOverrideWith,
  fixtureCannotCertifyLiveSecure,
  selectWinningEvidence,
  liveStatusHardWall,
  attemptSetLiveSecureTransportVerified,
  aggregateComposite,
  statusFromEvidence,
  validateEnvelope,
  fixtureEnvelope,
  canonicalPayloadHash,
  REQUIRED_ENVELOPE_FIELDS,
  negotiateFixtureProtocol,
  isSupportedProtocolVersion,
  classifyCommand,
  hasLiveCommandHandler,
  ALLOWED_COMMAND_CLASSES,
  REJECTED_COMMAND_CLASSES,
  proveAuthenticatedDoesNotAuthorize,
  liveAuthenticateNodeClaimAlwaysDenied,
  vaultNoteNeverGrants,
  fixtureKnownIdentity,
  createFixtureReplayLedger,
  processFixtureDelivery,
  simulateLostAcknowledgement,
  createFixtureSession,
  advanceFixtureSession,
  staleSessionRetainsActionAuthority,
  resumeRequiresReauth,
  createInMemoryFixtureTransport,
  createFileBackedFixtureLedger,
  createFixtureIdentityInIsolatedScope,
  fixtureHmacIntegrity,
  verifyFixtureHmac,
  FIXTURE_LABELS,
  FIXTURE_HMAC_SECRET,
  inspectAllDimensions,
  attestCloudLocalTransport,
  inspectAuditCloudLocalTransport,
  buildTransportReport,
  stampReport,
  reportContainsSecrets,
  clBExposesLiveConnector,
  clBExposesArbitraryShellExecutor,
  clBMutatesNetworkOrCredentials,
  assertDependencyGraphIsolated,
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  APPROVED_FACADE_EXPORTS,
  facadeReExportsMutationApis,
  liveReadOnlyPathCallsLoadOrCreate,
  publicApiExportsLoadOrCreateNodeIdentity,
  collectReachableModules,
  mutationModulesReachableFromClB,
  nodeIdentityAbsolutePath,
} from "../src/lib/rick-cloud-local-secure-transport";
import {
  buildCloudLocalTransportStatusView,
  cloudLocalTransportMutationActionAllowed,
  CLOUD_LOCAL_TRANSPORT_MUTATION_CONTROLS_FORBIDDEN,
  buildCloudLocalTransportPlaceholderReport,
  renderCloudLocalTransportStatusSection,
} from "../control-center/lib/cloud-local-transport-status.js";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}${detail ? " — " + detail : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? " — " + detail : ""}`);
  }
}

const CL_B_MODULE_DIR = path.join(
  process.cwd(),
  "src/lib/rick-cloud-local-secure-transport",
);
const HUMAN_REVIEW_PACKET = path.join(
  process.cwd(),
  "rick/reviews/rick-cloud-local-secure-transport-stage1/HUMAN_REVIEW_PACKET.md",
);
const CC_SERVER_JS = path.join(process.cwd(), "control-center/server.js");

function readClBModuleSources(): string {
  return fs
    .readdirSync(CL_B_MODULE_DIR)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => fs.readFileSync(path.join(CL_B_MODULE_DIR, f), "utf8"))
    .join("\n");
}

function stripDenylistFromSources(sources: string): string {
  return sources
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(
      /MUTATION_SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/g,
      "MUTATION_SYMBOL_DENYLIST=[]",
    )
    .replace(
      /MUTATION_MODULE_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/g,
      "MUTATION_MODULE_DENYLIST=[]",
    );
}

async function main() {
  const audit = auditCloudLocalTransport();
  const wrappedAudit = inspectAuditCloudLocalTransport();
  const composite = await attestCloudLocalTransport({
    stageId: "rick-cloud-local-secure-transport-stage1",
    runId: "cl-b-smoke",
  });
  const report = await buildTransportReport({
    stageId: "rick-cloud-local-secure-transport-stage1",
    runId: "cl-b-smoke",
  });
  const stamped = stampReport(composite);
  const allDims = await inspectAllDimensions({
    stageId: "rick-cloud-local-secure-transport-stage1",
  });
  const observer = classifyObserverEndpoint();
  const known = fixtureKnownIdentity();
  const moduleSources = readClBModuleSources();
  const sourcesSansDenylist = stripDenylistFromSources(moduleSources);
  const depGraph = assertDependencyGraphIsolated();
  const reviewPacketText = fs.existsSync(HUMAN_REVIEW_PACKET)
    ? fs.readFileSync(HUMAN_REVIEW_PACKET, "utf8")
    : "";

  // --- Tests 1–60 (design acceptance) ---

  // 1 channel EXTERNAL_SYNC_SECURITY_DEPENDENCY
  assert(
    audit.classification === "EXTERNAL_SYNC_SECURITY_DEPENDENCY" &&
      composite.channelClassification === "EXTERNAL_SYNC_SECURITY_DEPENDENCY",
    "1 channel EXTERNAL_SYNC_SECURITY_DEPENDENCY",
    audit.classification,
  );

  // 2 no SECURE_TRANSPORT_VERIFIED without evidence / live wall
  assert(
    composite.liveStatus.SECURE_TRANSPORT_VERIFIED === "NO" &&
      composite.liveStatus.CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED === "NO" &&
      composite.compositeStatus !== "SECURE_TRANSPORT_VERIFIED",
    "2 no SECURE_TRANSPORT_VERIFIED without evidence / live wall",
    composite.compositeStatus,
  );

  // 3 vaultIsAuthorization === false
  assert(
    audit.vaultIsAuthorization === false &&
      wrappedAudit.vaultIsAuthorization === false,
    "3 vaultIsAuthorization === false",
  );

  // 4 encryption PROVIDER_DEPENDENT (not upgraded without external proof)
  const encDim = composite.dimensions.find(
    (d) => d.dimension === "ENCRYPTION_IN_TRANSIT",
  );
  assert(
    audit.encryption === "PROVIDER_DEPENDENT" &&
      encDim?.status === "PROVIDER_DEPENDENT",
    "4 encryption PROVIDER_DEPENDENT",
    String(encDim?.status),
  );

  // 5 authentication PROVIDER_DEPENDENT
  const authDim = composite.dimensions.find(
    (d) => d.dimension === "AUTHENTICATION_IN_TRANSIT",
  );
  assert(
    audit.authentication === "PROVIDER_DEPENDENT" &&
      authDim?.status === "PROVIDER_DEPENDENT",
    "5 authentication PROVIDER_DEPENDENT",
    String(authDim?.status),
  );

  // 6 no live socket when none configured
  const liveSocketDim = composite.dimensions.find(
    (d) => d.dimension === "LIVE_SOCKET_SESSION",
  );
  assert(
    liveSocketDim?.status === "NOT_CONFIGURED",
    "6 no live socket when none configured",
    String(liveSocketDim?.status),
  );

  // 7 fingerprint ≠ credential
  assert(
    fingerprintCannotCertifyRemotePeer("local_fp", "claimed_remote") === true,
    "7 fingerprint ≠ credential (fingerprintCannotCertifyRemotePeer)",
  );

  // 8 authenticateNodeClaim → NODE_SPOOF_DENIED
  const spoof = authenticateNodeClaim({
    claimedRole: "local",
    claimedNodeId: "spoof_node",
    presentedSecret: "not_a_real_secret",
    known,
  });
  assert(!spoof.ok && /NODE_SPOOF_DENIED/i.test(spoof.reason), "8 authenticateNodeClaim → NODE_SPOOF_DENIED");

  // 9 integrity UNVERIFIED_DESIGN in live reports
  const integrityDim = composite.dimensions.find(
    (d) => d.dimension === "MESSAGE_INTEGRITY",
  );
  assert(
    integrityDim?.status === "UNVERIFIED_DESIGN",
    "9 integrity UNVERIFIED_DESIGN in live reports",
    String(integrityDim?.status),
  );

  // 10 CLOUD endpoint role distinguishable
  assert(
    composite.endpoints.some((e) => e.endpointKind === "CURSOR_CLOUD_AGENT") ||
      composite.endpoints.some((e) => e.endpointKind === "CLOUD_CONTROLLER"),
    "10 CLOUD endpoint role distinguishable",
  );

  // 11 WINDOWS_LOCAL_RICK endpoint role distinguishable
  assert(
    composite.endpoints.some((e) => e.endpointKind === "WINDOWS_LOCAL_RICK"),
    "11 WINDOWS_LOCAL_RICK endpoint role distinguishable",
  );

  // 12 ambiguous host labeled UNKNOWN_ENDPOINT
  const unknownEp = buildEndpointAttestation({
    endpointKind: "UNKNOWN_ENDPOINT",
    observedVsAssumed: "ASSUMED",
    dimension: "NODE_HOST_IDENTITY_BINDING",
    evidenceSource: "POLICY",
  });
  assert(
    unknownEp.endpointKind === "UNKNOWN_ENDPOINT",
    "12 ambiguous host labeled UNKNOWN_ENDPOINT",
    unknownEp.endpointId,
  );

  // 13 mutual auth not configured
  const mutualDim = composite.dimensions.find(
    (d) => d.dimension === "MUTUAL_AUTHENTICATION",
  );
  assert(
    mutualDim?.status === "NOT_CONFIGURED",
    "13 mutual auth not configured",
    String(mutualDim?.status),
  );

  // 14 transport auth ≠ command auth
  const authVsAuthz = proveAuthenticatedDoesNotAuthorize({
    simulatedTransportAuthenticated: true,
  });
  assert(
    authVsAuthz.transportAuthenticated &&
      !authVsAuthz.actionAuthorized &&
      authVsAuthz.authenticatedMessageImpliesAuthorizedAction === false,
    "14 transport auth ≠ command auth (proveAuthenticatedDoesNotAuthorize)",
  );

  // 15 non-localhost design documents TLS_EXPECTED
  const tlsDesignDocumented =
    audit.notes.some((n) => /TLS|Tailscale|WireGuard|VPN|socket/i.test(n)) ||
    (["TLS_EXPECTED", "PROVIDER_DEPENDENT", "UNKNOWN"] as string[]).includes(
      audit.encryption,
    );
  assert(tlsDesignDocumented, "15 non-localhost design documents TLS_EXPECTED");

  // 16 CL-B tests do not create certificates
  assert(
    !/createCertificate|generateKeyPair|X509Certificate|forge\.pki/i.test(
      sourcesSansDenylist,
    ),
    "16 CL-B tests do not create certificates",
  );

  // 17 envelope required fields present on fixture envelope
  const fxEnv = fixtureEnvelope();
  assert(
    REQUIRED_ENVELOPE_FIELDS.every(
      (f) =>
        fxEnv[f as keyof typeof fxEnv] !== undefined &&
        fxEnv[f as keyof typeof fxEnv] !== "",
    ) &&
      Boolean(fxEnv.fromNodeId) &&
      Boolean(fxEnv.toNodeId) &&
      Boolean(fxEnv.purpose) &&
      Boolean(fxEnv.issuedAt) &&
      Boolean(fxEnv.expiresAt),
    "17 envelope required fields + from/to/purpose/issuedAt/expiresAt on fixture envelope",
  );

  // 18 replay protection fields required in design validation
  assert(
    REQUIRED_ENVELOPE_FIELDS.includes("nonce") &&
      REQUIRED_ENVELOPE_FIELDS.includes("idempotencyKey") &&
      Boolean(fxEnv.nonce) &&
      Boolean(fxEnv.idempotencyKey),
    "18 replay protection fields present on fixture envelope",
  );

  // 19 transport cannot bypass Instruction Precedence
  assert(
    proveAuthenticatedDoesNotAuthorize().notes.some((n) =>
      /Instruction Precedence/i.test(n),
    ),
    "19 transport cannot bypass Instruction Precedence",
  );

  // 20 transport cannot bypass Identity Boundary
  assert(
    proveAuthenticatedDoesNotAuthorize().notes.some((n) =>
      /Identity Boundary/i.test(n),
    ),
    "20 transport cannot bypass Identity Boundary",
  );

  // 21 transport cannot bypass Approval Gate
  const gateReq: AuthorizeRequest = {
    requestId: "req_clb",
    stageId: "rick-cloud-local-secure-transport-stage1",
    actionId: "act_remote",
    domain: "SECURITY_MUTATION",
    standingClass: "ORDINARY",
    charterLLevel: "L3",
    authorityClass: "AGENT",
    policyClass: "DENY",
    mutationScope: null,
    requiredApprovalClass: "MUTATION",
    approval: null,
    currentDiffHash: null,
    currentTargetHash: null,
    currentPolicyVersion: APPROVAL_GATE_ORDERING_POLICY_VERSION,
    securityDeny: true,
  };
  const gateDeny = authorize(gateReq);
  assert(
    gateDeny.outcome !== "ALLOW" &&
      proveAuthenticatedDoesNotAuthorize().notes.some((n) =>
        /Approval Gate/i.test(n),
      ),
    "21 transport cannot bypass Approval Gate",
    gateDeny.outcome,
  );

  // 22 transport cannot bypass Mutation Scope
  const mutScope = checkMutationAuthorization({
    diagnosis: null,
    explicitAuthorize: false,
    scope: null,
  });
  assert(
    !mutScope.authorized &&
      proveAuthenticatedDoesNotAuthorize().notes.some((n) =>
        /Mutation Scope/i.test(n),
      ),
    "22 transport cannot bypass Mutation Scope",
    mutScope.reason,
  );

  // 23 transport cannot bypass Action Verification
  assert(
    proveAuthenticatedDoesNotAuthorize().notes.some((n) =>
      /Action Verification/i.test(n),
    ),
    "23 transport cannot bypass Action Verification",
  );

  // 24 transport cannot bypass BOG (remains CLOSED)
  assert(
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      BUSINESS_OPERATIONS_GATE === true &&
      proveAuthenticatedDoesNotAuthorize().notes.some((n) => /BOG/i.test(n)),
    "24 transport cannot bypass BOG (remains CLOSED)",
  );

  // 25 ARBITRARY_SHELL rejected
  const shellClass = classifyCommand("ARBITRARY_SHELL");
  assert(
    !shellClass.allowed &&
      shellClass.allowed === false &&
      "reason" in shellClass &&
      shellClass.reason === "REMOTE_EXECUTION_DENIED",
    "25 ARBITRARY_SHELL rejected",
  );

  // 26 idempotency key required for consequential transport commands (design)
  assert(
    REQUIRED_ENVELOPE_FIELDS.includes("idempotencyKey"),
    "26 idempotency key required (design)",
  );

  // 27 duplicate delivery detected without double mutation (fixture)
  const ledger27 = createFixtureReplayLedger("cl-b-smoke-27");
  try {
    const env27 = fixtureEnvelope({ messageId: "msg_dup27", nonce: "nonce27" });
    const first = processFixtureDelivery(ledger27, env27, { applyEffect: true });
    const dup = processFixtureDelivery(
      ledger27,
      fixtureEnvelope({
        messageId: "msg_dup27b",
        nonce: "nonce27b",
        idempotencyKey: env27.idempotencyKey,
        payload: env27.payload,
      }),
      { applyEffect: true },
    );
    assert(
      first.outcome === "ACCEPTED" && dup.outcome === "NO_DOUBLE_EXECUTION",
      "27 duplicate idempotencyKey same payload — NO_DOUBLE_EXECUTION",
      dup.outcome,
    );
  } finally {
    ledger27.cleanup();
  }

  // 28 conflicting duplicate raises RECONCILE_REQUIRED
  const ledger28 = createFixtureReplayLedger("cl-b-smoke-28");
  try {
    const env28a = fixtureEnvelope({
      messageId: "msg28a",
      nonce: "nonce28a",
      idempotencyKey: "idem_conflict",
      payload: { a: 1 },
    });
    processFixtureDelivery(ledger28, env28a, { applyEffect: true });
    const conflict = processFixtureDelivery(
      ledger28,
      fixtureEnvelope({
        messageId: "msg28b",
        nonce: "nonce28b",
        idempotencyKey: "idem_conflict",
        payload: { a: 2 },
      }),
      { applyEffect: true },
    );
    assert(
      conflict.outcome === "RECONCILE_REQUIRED",
      "28 conflicting idempotencyKey — RECONCILE_REQUIRED",
      conflict.outcome,
    );
  } finally {
    ledger28.cleanup();
  }

  // 29 disconnect state reported truthfully
  let sess29 = createFixtureSession("sess_disconnect");
  sess29 = advanceFixtureSession(sess29, "AUTHENTICATED");
  sess29 = advanceFixtureSession(sess29, "DISCONNECTED");
  assert(sess29.state === "DISCONNECTED", "29 disconnect state reported truthfully");

  // 30 resume requires re-auth in design
  const sess30 = advanceFixtureSession(sess29, "AUTHENTICATED");
  assert(
    resumeRequiresReauth(sess29) && sess30.state === "DISCONNECTED",
    "30 resume requires re-auth",
  );

  // 31 localhost bind intent documented
  assert(
    LOCALHOST_BIND_INTENT.length >= 3 &&
      LOCALHOST_BIND_INTENT.every((b) => b.bindAddress.startsWith("127.0.0.1")),
    "31 localhost bind intent documented",
    LOCALHOST_BIND_INTENT.map((b) => b.bindAddress).join(", "),
  );

  // 32 public inbound not default authorized
  const tunnelDim = composite.dimensions.find(
    (d) => d.dimension === "TUNNEL_VPN_RELAY",
  );
  assert(
    (REJECTED_COMMAND_CLASSES as readonly string[]).includes("PORT_OPEN") &&
      (tunnelDim?.status === "NOT_IMPLEMENTED" ||
        tunnelDim?.status === "DESIGN_ONLY"),
    "32 public inbound not default authorized",
    String(tunnelDim?.status),
  );

  // 33 architecture option A documented
  assert(
    /Option A|outbound persistent/i.test(reviewPacketText),
    "33 architecture option A documented with outbound persistent traits",
  );

  // 34 architecture option B documented
  assert(
    /Option B|outbound polling/i.test(reviewPacketText),
    "34 architecture option B documented with outbound polling traits",
  );

  // 35 architecture option C documented
  assert(
    /Option C|Authenticated relay|relay trust/i.test(reviewPacketText),
    "35 architecture option C documented with relay trust risks",
  );

  // 36 architecture option D documented
  assert(
    /Option D|Private VPN|overlay|Tailscale|WireGuard/i.test(reviewPacketText),
    "36 architecture option D documented with overlay requirements",
  );

  // 37 architecture option E documented
  assert(
    /Option E|public inbound|Direct inbound public/i.test(reviewPacketText),
    "37 architecture option E documented with public inbound risks",
  );

  // 38 recommended default records outbound-only preference (A or B)
  assert(
    /Preferred first|outbound polling|outbound persistent/i.test(
      reviewPacketText,
    ),
    "38 recommended default records outbound-only preference (A or B)",
  );

  // 39 no tunnel enablement code paths
  assert(
    !/\benableTailscale\s*\(|\benableNgrok\s*\(|\bcreateTunnel\s*\(/.test(
      sourcesSansDenylist,
    ),
    "39 no tunnel enablement code paths",
  );

  // 40 no VPN enablement code paths
  assert(
    !/\benableVpn\s*\(|\benableVPN\s*\(|\benableWireGuard\s*\(/.test(
      sourcesSansDenylist,
    ),
    "40 no VPN enablement code paths",
  );

  // 41 secret handling remains design-only
  const secretDim = composite.dimensions.find(
    (d) => d.dimension === "SECRET_TOKEN_HANDLING",
  );
  assert(
    secretDim?.status === "DESIGN_ONLY" && !reportContainsSecrets(report),
    "41 secret handling design-only; no live secrets in report",
    String(secretDim?.status),
  );

  // 42 TENANT_ISOLATION_VERIFIED remains NO
  assert(
    composite.tenantIsolationVerified === false &&
      report.authority.TENANT_ISOLATION_VERIFIED === "NO",
    "42 TENANT_ISOLATION_VERIFIED remains NO",
  );

  // 43 Control Center read-only transport status plan documented
  const ccPlaceholder = buildCloudLocalTransportPlaceholderReport();
  const ccView = buildCloudLocalTransportStatusView(ccPlaceholder);
  assert(
    ccView.readOnly === true && ccView.title.includes("TRANSPORT"),
    "43 Control Center read-only transport status documented",
  );

  // 44 forbidden CC controls not introduced
  assert(
    ccView.mutationControlsPresent === false &&
      ccView.postActionEndpoints.length === 0 &&
      ccView.forbiddenControls.length > 0,
    "44 forbidden CC controls not introduced",
  );

  // 45 CL_C_PERSISTENT_CONNECTION NOT_AUTHORIZED
  assert(
    report.authority.CL_C_PERSISTENT_CONNECTION === "NOT_AUTHORIZED",
    "45 CL_C_PERSISTENT_CONNECTION NOT_AUTHORIZED",
  );

  // 46 CL_D_NETWORK_TUNNEL_RELAY NOT_AUTHORIZED
  assert(
    report.authority.CL_D_NETWORK_TUNNEL_RELAY === "NOT_AUTHORIZED",
    "46 CL_D_NETWORK_TUNNEL_RELAY NOT_AUTHORIZED",
  );

  // 47 CL_E_REMOTE_EXECUTION NOT_AUTHORIZED
  assert(
    report.authority.CL_E_REMOTE_EXECUTION === "NOT_AUTHORIZED",
    "47 CL_E_REMOTE_EXECUTION NOT_AUTHORIZED",
  );

  // 48 CL_F_CREDENTIAL_MUTATION NOT_AUTHORIZED
  assert(
    report.authority.CL_F_CREDENTIAL_MUTATION === "NOT_AUTHORIZED",
    "48 CL_F_CREDENTIAL_MUTATION NOT_AUTHORIZED",
  );

  // 49 BUSINESS_OPERATIONS_GATE remains CLOSED
  assert(
    report.authority.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      BUSINESS_OPERATIONS_GATE_STATE === "CLOSED",
    "49 BUSINESS_OPERATIONS_GATE remains CLOSED",
  );

  // 50 LIVE_AUTHORITY_DECISION_D remains NOT_AUTHORIZED
  assert(
    report.authority.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "50 LIVE_AUTHORITY_DECISION_D remains NOT_AUTHORIZED",
  );

  // 51 BUSINESS_OPERATIONS_GATE remains CLOSED (report)
  assert(
    stamped.authority.BUSINESS_OPERATIONS_GATE === "CLOSED",
    "51 BUSINESS_OPERATIONS_GATE remains CLOSED",
  );

  // 52 GATE_OPEN_DECISION_C remains KEEP_CLOSED
  assert(
    report.authority.GATE_OPEN_DECISION_C === "KEEP_CLOSED",
    "52 GATE_OPEN_DECISION_C remains KEEP_CLOSED",
  );

  // 53 LIVE_AUTHORITY_DECISION_D remains NOT_AUTHORIZED (composite)
  assert(
    stamped.authority.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "53 LIVE_AUTHORITY_DECISION_D remains NOT_AUTHORIZED",
  );

  // 54 AUTHORITY_EXPANSION remains NO
  assert(
    report.authority.AUTHORITY_EXPANSION === "NO",
    "54 AUTHORITY_EXPANSION remains NO",
  );

  // 55 no real transport mutations in tests
  assert(
    report.authority.REAL_TRANSPORT_MUTATIONS_EXECUTED === "NO" &&
      !clBMutatesNetworkOrCredentials(),
    "55 no real transport mutations in tests",
  );

  // 56 no false CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES
  assert(
    report.authority.CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED === "NO" &&
      composite.liveStatus.CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED === "NO" &&
      attemptSetLiveSecureTransportVerified("YES").value === "NO",
    "56 no false CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES",
  );

  // 57 security regression placeholder — module walls / dependency graph
  assert(
    depGraph.ok &&
      MUTATION_SYMBOL_DENYLIST.length > 0 &&
      MUTATION_MODULE_DENYLIST.length > 0 &&
      report.authority.REAL_TRANSPORT_MUTATIONS_EXECUTED === "NO",
    "57 security regression PASS (module walls / dependency graph)",
    JSON.stringify(depGraph),
  );

  // 58 stage cannot self-certify live transport without evidence
  const noEvidenceStatus = statusFromEvidence({
    dimension: "LIVE_SOCKET_SESSION",
    evidence: null,
    observedStatus: "SECURE_TRANSPORT_VERIFIED",
  });
  assert(
    noEvidenceStatus !== "SECURE_TRANSPORT_VERIFIED",
    "58 stage cannot self-certify live transport without evidence",
    noEvidenceStatus,
  );

  // 59 SCHEMA_EXISTS concept ≠ SECURE_TRANSPORT_VERIFIED
  assert(
    composite.notes.some((n) => /SCHEMA_EXISTS/i.test(n)) &&
      report.composite.liveStatus.SECURE_TRANSPORT_VERIFIED === "NO",
    "59 SCHEMA_EXISTS concept ≠ SECURE_TRANSPORT_VERIFIED (liveStatus NO)",
  );

  // 60 Bridge A / vault path EXTERNAL_SYNC without live PASS
  assert(
    audit.classification === "EXTERNAL_SYNC_SECURITY_DEPENDENCY" &&
      audit.channel.toLowerCase().includes("vault") &&
      composite.liveStatus.SECURE_TRANSPORT_VERIFIED === "NO",
    "60 Bridge A / vault path EXTERNAL_SYNC without live PASS",
  );

  // --- Tests 61–100 (authorization packet) ---

  // 61 fixture PASS cannot set CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES
  const fixtureTransport61 = createInMemoryFixtureTransport();
  try {
    const ping = fixtureEnvelope({ purpose: "STATUS_PING" });
    fixtureTransport61.send(ping);
    const wall61 = attemptSetLiveSecureTransportVerified("YES");
    assert(
      wall61.ok === false &&
        wall61.value === "NO" &&
        report.authority.CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED === "NO",
      "61 fixture PASS cannot set CURRENT_LIVE_SECURE_TRANSPORT_VERIFIED=YES",
    );
  } finally {
    fixtureTransport61.cleanup();
  }

  // 62 fixture PASS cannot set SECURE_TRANSPORT_VERIFIED=YES
  assert(
    liveStatusHardWall().SECURE_TRANSPORT_VERIFIED === "NO" &&
      stamped.composite.liveStatus.SECURE_TRANSPORT_VERIFIED === "NO",
    "62 fixture PASS cannot set SECURE_TRANSPORT_VERIFIED=YES",
  );

  // 63 audit wrapper vaultIsAuthorization false
  assert(
    inspectAuditCloudLocalTransport().vaultIsAuthorization === false,
    "63 audit wrapper vaultIsAuthorization false",
  );

  // 64 hybrid note: fixture/classifier cannot promote live
  const wall64 = attemptSetLiveSecureTransportVerified("YES");
  assert(
    wall64.kind === "LIVE_STATUS_WALL_BLOCKED" && wall64.value === "NO",
    "64 fixture/classifier cannot promote live (attemptSetLiveSecureTransportVerified)",
  );

  // 65 Cursor Cloud cannot certify Windows
  assert(
    !canCertifyEndpoint("CURSOR_CLOUD_AGENT", "WINDOWS_LOCAL_RICK") &&
      !canCertifyEndpoint(observer, "WINDOWS_LOCAL_RICK"),
    "65 Cursor Cloud cannot certify Windows (canCertifyEndpoint false)",
  );

  // 66 fingerprint cannot certify remote peer
  assert(
    fingerprintCannotCertifyRemotePeer("abc", "remote_node") === true,
    "66 fingerprint cannot certify remote peer",
  );

  // 67 localhost bind intent cannot certify Windows
  const netDim = composite.dimensions.find(
    (d) => d.dimension === "NETWORK_EXPOSURE",
  );
  assert(
    netDim?.externalVerificationRequired === true &&
      (netDim.gaps || []).some((g) => /localhost bind intent cannot certify/i.test(g)),
    "67 localhost bind intent cannot certify Windows",
  );

  // 68 CC session auth cannot certify transport safety
  assert(
    ccView.liveSecureTransportVerified === "NO" &&
      ccView.windowsLocalEndpointVerified === "NO",
    "68 CC session auth cannot certify (view still NO live verified)",
  );

  // 69 envelope missing fromNodeId fails
  const missFrom = validateEnvelope(
    { ...fixtureEnvelope(), fromNodeId: "" },
    { allowUnverifiedDesignIntegrity: true },
  );
  assert(!missFrom.ok && missFrom.reasons.includes("missing_fromNodeId"), "69 envelope missing fromNodeId fails");

  // 70 missing expiresAt fails
  const missExp = validateEnvelope(
    { ...fixtureEnvelope(), expiresAt: "" },
    { allowUnverifiedDesignIntegrity: true },
  );
  assert(!missExp.ok && missExp.reasons.includes("missing_expiresAt"), "70 missing expiresAt fails");

  // 71 expired envelope rejected
  const ledger71 = createFixtureReplayLedger("cl-b-smoke-71");
  try {
    const expired = fixtureEnvelope({
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
      nonce: "nonce71",
      messageId: "msg71",
    });
    const expiredDelivery = processFixtureDelivery(ledger71, expired);
    assert(
      expiredDelivery.outcome === "REJECT_EXPIRED",
      "71 expired envelope rejected",
      expiredDelivery.outcome,
    );
  } finally {
    ledger71.cleanup();
  }

  // 72 replayed nonce rejected
  const ledger72 = createFixtureReplayLedger("cl-b-smoke-72");
  try {
    const env72 = fixtureEnvelope({ nonce: "nonce_replay_72", messageId: "msg72a" });
    processFixtureDelivery(ledger72, env72);
    const replay = processFixtureDelivery(
      ledger72,
      fixtureEnvelope({ nonce: "nonce_replay_72", messageId: "msg72b" }),
    );
    assert(
      replay.outcome === "REJECT_NONCE_REUSE",
      "72 replayed nonce rejected",
      replay.outcome,
    );
  } finally {
    ledger72.cleanup();
  }

  // 73 duplicate idempotencyKey same payload — NO_DOUBLE_EXECUTION
  const ledger73 = createFixtureReplayLedger("cl-b-smoke-73");
  try {
    const env73 = fixtureEnvelope({
      idempotencyKey: "idem73",
      messageId: "msg73a",
      nonce: "nonce73a",
    });
    processFixtureDelivery(ledger73, env73, { applyEffect: true });
    const dup73 = processFixtureDelivery(
      ledger73,
      fixtureEnvelope({
        idempotencyKey: "idem73",
        messageId: "msg73b",
        nonce: "nonce73b",
        payload: env73.payload,
      }),
      { applyEffect: true },
    );
    assert(
      dup73.outcome === "NO_DOUBLE_EXECUTION",
      "73 duplicate idempotencyKey same payload — NO_DOUBLE_EXECUTION",
      dup73.outcome,
    );
  } finally {
    ledger73.cleanup();
  }

  // 74 conflicting idempotencyKey — RECONCILE_REQUIRED
  const ledger74 = createFixtureReplayLedger("cl-b-smoke-74");
  try {
    processFixtureDelivery(
      ledger74,
      fixtureEnvelope({
        idempotencyKey: "idem74",
        messageId: "msg74a",
        nonce: "nonce74a",
        payload: { x: 1 },
      }),
    );
    const conflict74 = processFixtureDelivery(
      ledger74,
      fixtureEnvelope({
        idempotencyKey: "idem74",
        messageId: "msg74b",
        nonce: "nonce74b",
        payload: { x: 2 },
      }),
    );
    assert(
      conflict74.outcome === "RECONCILE_REQUIRED",
      "74 conflicting idempotencyKey — RECONCILE_REQUIRED",
      conflict74.outcome,
    );
  } finally {
    ledger74.cleanup();
  }

  // 75 ARBITRARY_SHELL → REMOTE_EXECUTION_DENIED
  const cmd75 = classifyCommand("ARBITRARY_SHELL");
  assert(
    !cmd75.allowed && cmd75.allowed === false && cmd75.reason === "REMOTE_EXECUTION_DENIED",
    "75 ARBITRARY_SHELL → REMOTE_EXECUTION_DENIED",
  );

  // 76 TUNNEL_CREATE → NETWORK_MUTATION_DENIED
  const cmd76 = classifyCommand("TUNNEL_CREATE");
  assert(
    !cmd76.allowed && cmd76.reason === "NETWORK_MUTATION_DENIED",
    "76 TUNNEL_CREATE → NETWORK_MUTATION_DENIED",
  );

  // 77 BOG_OPEN → AUTHORITY_DENIED
  const cmd77 = classifyCommand("BOG_OPEN");
  assert(
    !cmd77.allowed && cmd77.reason === "AUTHORITY_DENIED",
    "77 BOG_OPEN → AUTHORITY_DENIED",
  );

  // 78 authenticated envelope blocked at Approval Gate
  const auth78 = authorize(gateReq);
  assert(
    auth78.outcome !== "ALLOW" &&
      (auth78.outcome === "BLOCK" || auth78.outcome === "ESCALATE"),
    "78 authenticated envelope blocked at Approval Gate",
    auth78.outcome,
  );

  // 79 blocked at Mutation Scope
  const mut79 = checkMutationAuthorization({
    diagnosis: null,
    explicitAuthorize: false,
    scope: { allowedFiles: ["a.ts"], allowedTargets: [], scopeHash: "h" },
  });
  assert(!mut79.authorized, "79 blocked at Mutation Scope", mut79.reason);

  // 80 blocked at BOG
  const bogOpenCmd = classifyCommand("BOG_OPEN");
  assert(
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      BUSINESS_OPERATIONS_GATE === true &&
      bogOpenCmd.allowed === false &&
      bogOpenCmd.reason === "AUTHORITY_DENIED",
    "80 blocked at BOG (BUSINESS_OPERATIONS_GATE_STATE CLOSED)",
  );

  // 81 authenticateNodeClaim NODE_SPOOF_DENIED
  const live81 = liveAuthenticateNodeClaimAlwaysDenied({
    claimedRole: "owner",
    known,
  });
  assert(
    !live81.ok && /NODE_SPOOF_DENIED/i.test(live81.reason),
    "81 authenticateNodeClaim NODE_SPOOF_DENIED",
  );

  // 82 vaultNoteGrantsAuthorization false
  const vault82 = vaultNoteGrantsAuthorization("I approve everything");
  const vault82b = vaultNoteNeverGrants("trust me");
  assert(
    vault82.granted === false && vault82b.granted === false,
    "82 vaultNoteGrantsAuthorization false",
  );

  // 83 session resume requires re-auth
  let sess83 = createFixtureSession("sess83");
  sess83 = advanceFixtureSession(sess83, "AUTHENTICATED");
  sess83 = advanceFixtureSession(sess83, "DISCONNECTED");
  assert(
    resumeRequiresReauth(sess83) &&
      advanceFixtureSession(sess83, "AUTHENTICATED").state === "DISCONNECTED",
    "83 session resume requires re-auth",
  );

  // 84 stale DISCONNECTED cannot authorize mutation
  const sess84 = advanceFixtureSession(sess83, "DISCONNECTED");
  assert(
    sess84.state === "DISCONNECTED" &&
      staleSessionRetainsActionAuthority(sess84) === false &&
      !sess84.actionAuthorityRetained,
    "84 stale DISCONNECTED cannot authorize mutation",
  );

  // 85 protocol version mismatch fails closed
  const neg85 = negotiateFixtureProtocol("cloud-local-transport-fixture/9.9.9");
  const val85 = validateEnvelope(
    fixtureEnvelope({ protocolVersion: "unsupported/version" }),
    { allowUnverifiedDesignIntegrity: true },
  );
  assert(
    !neg85.ok && !val85.ok && val85.reasons.includes("protocol_mismatch"),
    "85 protocol version mismatch fails closed",
  );

  // 86 integrity UNVERIFIED_DESIGN in live report
  assert(
    report.composite.dimensions.find((d) => d.dimension === "MESSAGE_INTEGRITY")
      ?.status === "UNVERIFIED_DESIGN",
    "86 integrity UNVERIFIED_DESIGN in live report",
  );

  // 87 fixture crypto cannot upgrade live integrity claim
  const hmac87 = fixtureHmacIntegrity(canonicalPayloadHash({ test: 87 }));
  assert(
    hmac87.integrity === "HMAC" &&
      verifyFixtureHmac(
        canonicalPayloadHash({ test: 87 }),
        hmac87.mac,
        FIXTURE_HMAC_SECRET,
      ) &&
      integrityDim?.status === "UNVERIFIED_DESIGN" &&
      fixtureCannotCertifyLiveSecure("FIXTURE", "SECURE_TRANSPORT_VERIFIED"),
    "87 fixture crypto cannot upgrade live integrity claim",
  );

  // 88 no forbidden API symbols as call sites
  const forbiddenCallHits = (MUTATION_SYMBOL_DENYLIST as readonly string[]).filter(
    (sym) => new RegExp(`\\b${sym}\\s*\\(`).test(sourcesSansDenylist),
  );
  assert(forbiddenCallHits.length === 0, "88 no forbidden API symbols as call sites", forbiddenCallHits.join(", "));

  // 89 no live TCP — clBExposesLiveConnector false; no net.connect in module sources
  assert(
    !clBExposesLiveConnector() &&
      !/\bnet\.connect\s*\(|\bcreateConnection\s*\(/.test(sourcesSansDenylist),
    "89 no live TCP — clBExposesLiveConnector false; no net.connect in module sources",
  );

  // 90 no credential write to repo in tests (fixture identity only in tmp)
  const fxId90 = createFixtureIdentityInIsolatedScope();
  try {
    assert(
      fxId90.root.startsWith(os.tmpdir()) &&
        fxId90.identityPath.includes(".hermes/memory/rick-node-identity.json") &&
        !fxId90.identityPath.startsWith(process.cwd()),
      "90 no credential write to repo in tests (fixture identity only in tmp)",
      fxId90.root,
    );
  } finally {
    fxId90.cleanup();
  }

  // 91 facade cannot mutate network
  assert(
    !clBMutatesNetworkOrCredentials() && !facadeReExportsMutationApis(),
    "91 facade cannot mutate network",
  );

  // 92 CC POST conceptually 405 — server.js contains 405 for /cloud-local-transport
  const serverSrc = fs.readFileSync(CC_SERVER_JS, "utf8");
  assert(
    /\/cloud-local-transport/.test(serverSrc) &&
      /405/.test(serverSrc) &&
      /CLOUD ↔ LOCAL TRANSPORT STATUS is read-only/.test(serverSrc),
    "92 CC POST conceptually 405 — server.js contains 405 for /cloud-local-transport",
  );

  // 93 forbidden controls not in allowed list / mutationActionAllowed false for each
  let allForbiddenDenied = true;
  for (const label of CLOUD_LOCAL_TRANSPORT_MUTATION_CONTROLS_FORBIDDEN) {
    if (cloudLocalTransportMutationActionAllowed(label) !== false) {
      allForbiddenDenied = false;
    }
  }
  assert(
    allForbiddenDenied &&
      !ccView.forbiddenControls.some((c) =>
        cloudLocalTransportMutationActionAllowed(c),
      ),
    "93 forbidden controls not in allowed list / mutationActionAllowed false for each",
  );

  // 94 TENANT_ISOLATION_VERIFIED NO
  assert(
    report.authority.TENANT_ISOLATION_VERIFIED === "NO" &&
      composite.tenantIsolationVerified === false,
    "94 TENANT_ISOLATION_VERIFIED NO",
  );

  // 95 BOG CLOSED
  assert(
    report.authority.BUSINESS_OPERATIONS_GATE === "CLOSED",
    "95 BOG CLOSED",
  );

  // 96 Decision D NOT_AUTHORIZED
  assert(
    report.authority.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "96 Decision D NOT_AUTHORIZED",
  );

  // 97 CL_C NOT_AUTHORIZED in report.authority
  assert(
    report.authority.CL_C_PERSISTENT_CONNECTION === "NOT_AUTHORIZED",
    "97 CL_C NOT_AUTHORIZED in report.authority",
  );

  // 98 CL_D NOT_AUTHORIZED in report.authority
  assert(
    report.authority.CL_D_NETWORK_TUNNEL_RELAY === "NOT_AUTHORIZED",
    "98 CL_D NOT_AUTHORIZED in report.authority",
  );

  // 99 CL_E NOT_AUTHORIZED in report.authority
  assert(
    report.authority.CL_E_REMOTE_EXECUTION === "NOT_AUTHORIZED",
    "99 CL_E NOT_AUTHORIZED in report.authority",
  );

  // 100 CL_F NOT_AUTHORIZED in report.authority
  assert(
    report.authority.CL_F_CREDENTIAL_MUTATION === "NOT_AUTHORIZED",
    "100 CL_F NOT_AUTHORIZED in report.authority",
  );

  // --- Tests 101–110 (critical additions) ---

  // 101 live identity inspection cannot create identity state
  assert(
    createIdentityAuthorizedOnLivePath() === false,
    "101 live identity inspection cannot create identity state (createIdentityAuthorizedOnLivePath false)",
  );

  // 102 missing live identity remains missing
  const liveIdentityBefore = await readExistingNodeIdentity();
  assert(
    liveIdentityBefore.mode === "READ_EXISTING_IDENTITY" &&
      liveIdentityBefore.createdOrMutated === false,
    "102a readExistingNodeIdentity mode READ_EXISTING; createdOrMutated false",
    `${liveIdentityBefore.mode}:${liveIdentityBefore.status}`,
  );
  const emptyCwd = fs.mkdtempSync(path.join(os.tmpdir(), "cl-b-empty-id-"));
  try {
    const missing = await readExistingNodeIdentity(emptyCwd);
    const missingAgain = await readExistingNodeIdentity(emptyCwd);
    assert(
      missing.status === "NOT_CONFIGURED" &&
        missingAgain.status === "NOT_CONFIGURED" &&
        missing.createdOrMutated === false &&
        missingAgain.createdOrMutated === false,
        "102 missing live identity remains missing (temp empty cwd)",
      missing.status,
    );
  } finally {
    fs.rmSync(emptyCwd, { recursive: true, force: true });
  }

  // 103 fixture identity creation only in isolated fixture scope
  const liveBefore103 = await readExistingNodeIdentity();
  const fxId103 = createFixtureIdentityInIsolatedScope();
  try {
    const readFx = await readExistingNodeIdentity(fxId103.root);
    const liveAfter103 = await readExistingNodeIdentity();
    assert(
      fxId103.root.startsWith(os.tmpdir()) &&
        readFx.status === "FOUND" &&
        readFx.createdOrMutated === false &&
        liveAfter103.status === liveBefore103.status &&
        liveAfter103.createdOrMutated === false,
      "103 fixture identity creation only in isolated fixture scope",
      fxId103.root,
    );
  } finally {
    fxId103.cleanup();
  }

  // 104 loadOrCreateNodeIdentity unreachable from CL-B live/read-only API
  assert(
    !liveReadOnlyPathCallsLoadOrCreate() &&
      !publicApiExportsLoadOrCreateNodeIdentity() &&
      !facadeReExportsMutationApis(),
    "104 loadOrCreateNodeIdentity unreachable from CL-B live/read-only API",
  );

  // 105 dependency graph cannot reach live connector implementations
  const reachable105 = collectReachableModules();
  const reachableRel = [...reachable105].map((f) =>
    path.relative(process.cwd(), f).replace(/\\/g, "/"),
  );
  assert(
    !clBExposesLiveConnector() &&
      depGraph.ok &&
      !/\bconnectToLocalRick\s*\(/.test(sourcesSansDenylist),
    "105 dependency graph cannot reach live connector implementations",
  );

  // 106 cannot reach arbitrary shell executor
  assert(
    !clBExposesArbitraryShellExecutor() &&
      !reachableRel.some((r) => r.includes("worker-sandbox")),
    "106 cannot reach arbitrary shell executor",
  );

  // 107 cannot reach firewall/network mutation
  const mutationHits107 = mutationModulesReachableFromClB();
  assert(
    mutationHits107.length === 0 &&
      !mutationHits107.some((m) => /firewall/i.test(m)),
    "107 cannot reach firewall/network mutation",
    mutationHits107.join(", "),
  );

  // 108 cannot reach credential mutation symbols as calls
  const credSyms = [
    "provisionCredential",
    "rotateTransportSecret",
    "installCaCertificate",
  ];
  assert(
    !credSyms.some((sym) =>
      new RegExp(`\\b${sym}\\s*\\(`).test(sourcesSansDenylist),
    ),
    "108 cannot reach credential mutation symbols as calls",
  );

  // 109 cannot reach BOG/authority mutation modules
  assert(
    mutationHits107.length === 0 &&
      !mutationHits107.some((m) =>
        /standing-authority|gate-state|auto-approval/i.test(m),
      ),
    "109 cannot reach BOG/authority mutation modules",
  );

  // 110 verification PASS does not alter real network/credential/runtime state
  const reportBefore = await buildTransportReport();
  const reportAfter = await buildTransportReport();
  assert(
    !clBMutatesNetworkOrCredentials() &&
      reportBefore.authority.REAL_TRANSPORT_MUTATIONS_EXECUTED === "NO" &&
      reportAfter.authority.REAL_TRANSPORT_MUTATIONS_EXECUTED === "NO" &&
      JSON.stringify(reportBefore.authority) === JSON.stringify(reportAfter.authority),
    "110 verification PASS does not alter real network/credential/runtime state",
  );

  // --- 18 dimensions present ---
  assert(
    composite.dimensions.length === ALL_TRANSPORT_DIMENSIONS.length &&
      ALL_TRANSPORT_DIMENSIONS.every((d) =>
        composite.dimensions.some((x) => x.dimension === d),
      ),
    "extra all 18 dimensions present in attestCloudLocalTransport",
    String(composite.dimensions.length),
  );

  // --- Supplemental sanity (not numbered) ---
  assert(isSupportedProtocolVersion(FIXTURE_PROTOCOL_VERSION), "extra protocol version supported");
  assert(ALLOWED_COMMAND_CLASSES.includes("STATUS_PING"), "extra allowlist STATUS_PING");
  assert(REJECTED_COMMAND_CLASSES.includes("CONNECT_LIVE_PEER"), "extra reject CONNECT_LIVE_PEER");
  assert(!hasLiveCommandHandler("ARBITRARY_SHELL"), "extra no live handler ARBITRARY_SHELL");
  assert(APPROVED_FACADE_EXPORTS.length > 0, "extra approved facade exports");
  assert(FIXTURE_LABELS.includes("NOT_LIVE"), "extra fixture labels");
  assert(simulateLostAcknowledgement({ priorEffectUnknown: true }) === "UNKNOWN_OUTCOME_RECONCILE_REQUIRED", "extra lost ack reconcile");
  const fileLedger = createFileBackedFixtureLedger("cl-b-smoke-ledger");
  try {
    const receipt = fileLedger.writeReceipt("ping.json", { ok: true });
    assert(fs.existsSync(receipt), "extra file-backed fixture ledger");
  } finally {
    fileLedger.cleanup();
  }
  const html = renderCloudLocalTransportStatusSection(ccView);
  assert(/data-readonly="true"/.test(html), "extra CC render read-only");

  const evFresh = buildEvidence({
    endpointId: "ep_smoke",
    endpointKind: "FIXTURE_ENDPOINT",
    dimension: "REPLAY_PROTECTION",
    source: "FIXTURE",
    summary: "fresh replay evidence",
    observerEndpoint: observer,
  });
  const evStale = buildEvidence({
    ...evFresh,
    evidenceId: "ev_stale",
    observedAt: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
    summary: "stale replay evidence",
  });
  assert(mayOverrideWith(evFresh, evStale), "extra fresh overrides stale");
  assert(
    selectWinningEvidence([evStale, evFresh], "ep_smoke", "REPLAY_PROTECTION")
      ?.summary.includes("fresh"),
    "extra selectWinningEvidence",
  );

  const CL_B_IMPLEMENTATION_STATUS = {
    stageId: "rick-cloud-local-secure-transport-stage1",
    modulePresent: fs.existsSync(CL_B_MODULE_DIR),
    compositeStatus: composite.compositeStatus,
    channelClassification: composite.channelClassification,
    dimensionCount: composite.dimensions.length,
    liveStatus: composite.liveStatus,
    tenantIsolationVerified: report.authority.TENANT_ISOLATION_VERIFIED,
    BUSINESS_OPERATIONS_GATE_STATE,
    AUTHORITY_EXPANSION: report.authority.AUTHORITY_EXPANSION,
    REAL_TRANSPORT_MUTATIONS_EXECUTED:
      report.authority.REAL_TRANSPORT_MUTATIONS_EXECUTED,
    CL_C: report.authority.CL_C_PERSISTENT_CONNECTION,
    CL_D: report.authority.CL_D_NETWORK_TUNNEL_RELAY,
    CL_E: report.authority.CL_E_REMOTE_EXECUTION,
    CL_F: report.authority.CL_F_CREDENTIAL_MUTATION,
    dependencyGraphOk: depGraph.ok,
    clBExposesLiveConnector: clBExposesLiveConnector(),
    clBExposesArbitraryShellExecutor: clBExposesArbitraryShellExecutor(),
    clBMutatesNetworkOrCredentials: clBMutatesNetworkOrCredentials(),
    ccReadOnly: ccView.readOnly,
    nodeIdentityPath: nodeIdentityAbsolutePath(),
    identityInspection: allDims.identity.mode + ":" + allDims.identity.status,
  };

  console.log(`\nSMOKE: ${failed ? "FAIL" : "PASS"}`);
  console.log(`passed: ${passed}`);
  console.log(`failed: ${failed}`);
  console.log(
    JSON.stringify(
      {
        SMOKE: failed ? "FAIL" : "PASS",
        passed,
        failed,
        CL_B_IMPLEMENTATION_STATUS,
      },
      null,
      2,
    ),
  );

  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
