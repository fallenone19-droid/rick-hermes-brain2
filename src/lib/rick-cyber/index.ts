export type * from "@/lib/rick-cyber/types";
export {
  isPrivateOrLocalIpv4,
  isPrivateOrLocalIpv6,
  isPrivateOrLocalIp,
  hostnameLooksLocal,
  DENIED_SCHEMES,
} from "@/lib/rick-cyber/ip";
export {
  evaluateDestination,
  evaluateDestinationSync,
  NETWORK_POLICY_DENIED_MESSAGE,
} from "@/lib/rick-cyber/policy";
export {
  resolveHostnameIps,
  assertResolvedIpsPublic,
} from "@/lib/rick-cyber/dns";
export {
  PROVIDER_REGISTRY,
  getProvider,
  mayAttachProviderCredential,
  isProviderHostAllowed,
} from "@/lib/rick-cyber/providers";
export {
  redactSecretsInText,
  redactUrl,
  redactHeaders,
  safeErrorMessage,
  scrubKnownEnvSecrets,
} from "@/lib/rick-cyber/redact";
export {
  appendNetworkDecision,
  listNetworkDecisions,
  clearNetworkDecisionsForTests,
  getSecurityCounters,
  bumpSecurityCounter,
} from "@/lib/rick-cyber/decision-log";
export {
  checkRateLimit,
  resetRateLimitsForTests,
  API_RATE_LIMITS,
  MAX_JSON_BODY_BYTES,
} from "@/lib/rick-cyber/rate-limit";
export {
  validateOllamaBaseUrl,
  assertOllamaDestinationAllowed,
  OLLAMA_TIMEOUT_MS,
} from "@/lib/rick-cyber/ollama-policy";
export {
  DEFAULT_SANDBOX_NETWORK,
  sandboxAllowsHost,
  describeSandboxNetworkMode,
  SHELL_NETWORK_STATUS,
} from "@/lib/rick-cyber/sandbox-hooks";
export {
  enforceRateLimit,
  readJsonBodyLimited,
  privateCorsHeaders,
  isLoopbackRequest,
} from "@/lib/rick-cyber/api-guard";
export { detectHostEnvironment } from "@/lib/rick-cyber/host-env";
export type {
  HostEnvironmentReport,
  HostPlatform,
  HostRuntimeKind,
} from "@/lib/rick-cyber/host-env";
export {
  APPROVED_PORTS,
  parseSsListen,
  analyzeSockets,
  scanLocalListeners,
  formatExposureReport,
} from "@/lib/rick-cyber/ports";
export type {
  ListeningSocket,
  PortFinding,
  ExposureScanReport,
  ApprovedPort,
} from "@/lib/rick-cyber/ports";
export {
  proposeFirewallPlan,
  validateFirewallPlan,
  approveFirewallPlan,
  applyFirewallPlan,
  verifyFirewallPlan,
  rollbackFirewallPlan,
  getFirewallPlan,
  listFirewallPlans,
  clearFirewallPlansForTests,
  grantFirewallApplyApproval,
  defaultWindowsRickRules,
  defaultLinuxRickRules,
} from "@/lib/rick-cyber/firewall-manager";
export type {
  FirewallRulePlan,
  FirewallRule,
  FirewallPlanStatus,
  FirewallPlatform,
  FirewallVerifyResult,
} from "@/lib/rick-cyber/firewall-types";
export {
  recordSecurityEvent,
  listSecurityEvents,
  clearSecurityEventsForTests,
  reviewProcessIsolation,
  securityStatusSnapshot,
  SECURITY_EVENT_RETENTION_MAX,
} from "@/lib/rick-cyber/monitoring";
export type {
  SecurityEvent,
  SecurityEventKind,
  SecurityEventSeverity,
  IsolationReview,
} from "@/lib/rick-cyber/monitoring";
export {
  detectFirewallBackend,
  checkFirewallLockoutSafety,
  loadExpectedFirewallPosture,
  saveExpectedFirewallPosture,
  defaultExpectedPosture,
  loadEnforcementState,
  saveEnforcementState,
  detectSecurityDrift,
  attemptRealFirewallEnforcement,
} from "@/lib/rick-cyber/firewall-enforce";
export type {
  FirewallEnforcementState,
  FirewallBackend,
  ExpectedFirewallPosture,
  FirewallDriftReport,
} from "@/lib/rick-cyber/firewall-enforce-types";
export {
  runSecurityHealthCheck,
  formatSecurityHealth,
} from "@/lib/rick-cyber/security-health";
export type {
  SecurityHealthReport,
  SecurityFinding,
} from "@/lib/rick-cyber/security-health";
export {
  canActivateProvider,
} from "@/lib/rick-cyber/provider-gate";
export type {
  ProviderActivationResult,
  ProviderId,
} from "@/lib/rick-cyber/provider-gate";
export {
  loadLockdownState,
  enterLockdown,
  exitLockdown,
  recommendIncidentLevel,
  isLockdownActive,
  lockdownBlocksProviderEgress,
  lockdownBlocksConsequential,
} from "@/lib/rick-cyber/lockdown";
export type {
  IncidentLevel,
  LockdownState,
} from "@/lib/rick-cyber/lockdown";
export {
  filterWorkerEnv,
  prepareConstrainedSpawnEnv,
  auditProxyEnvironment,
  assertTlsSecure,
  DEFAULT_CONSTRAINED_RUNNER_POLICY,
} from "@/lib/rick-cyber/constrained-runner";
export {
  auditSensitivePermissions,
  hardenSensitivePermissions,
} from "@/lib/rick-cyber/file-permissions";
export {
  inspectServiceOwnership,
  SYSTEMD_HARDENING_CANDIDATES,
  AVOID_CAPABILITIES,
} from "@/lib/rick-cyber/service-ownership";
export {
  snapshotConfigIntegrity,
  detectConfigIntegrityDrift,
} from "@/lib/rick-cyber/config-integrity";
export {
  RAW_FETCH_INVENTORY,
  summarizeFetchInventory,
} from "@/lib/rick-cyber/raw-fetch-audit";
export {
  classifyNpmAuditJson,
  criticalDependencyBlocksActivation,
} from "@/lib/rick-cyber/dependency-gate";
export { assessFirewallCapability } from "@/lib/rick-cyber/firewall-capability";
export type {
  FirewallCapabilityDecision,
  FirewallCapabilityReport,
} from "@/lib/rick-cyber/firewall-capability";
export {
  probeCloudFirewallAttestation,
  loadCloudFirewallAttestation,
  recordManualCloudAttestation,
} from "@/lib/rick-cyber/cloud-attestation";
export type { CloudFirewallAttestation } from "@/lib/rick-cyber/cloud-attestation";
export {
  defaultWorkerSandboxPolicy,
  resolveSandboxPath,
  resolveSandboxPathSafe,
  detectSandboxIsolation,
  runInWorkerSandbox,
  sandboxReadFile,
  workerMayInvokeConsequentialPrimitive,
} from "@/lib/rick-cyber/worker-sandbox";
export type {
  WorkerSandboxPolicy,
  SandboxIsolationLabel,
  SandboxRunResult,
} from "@/lib/rick-cyber/worker-sandbox";
export {
  loadOrCreateNodeIdentity,
  authenticateNodeClaim,
  auditCloudLocalTransport,
  vaultNoteGrantsAuthorization,
} from "@/lib/rick-cyber/node-identity";
export {
  dispatchSecurityAlert,
  listAlertQueue,
  listOpenCriticalAlerts,
  acknowledgeAlert,
  resolveAlert,
  clearAlertQueueForTests,
  resetAlertDedupeForTests,
  shouldAlert,
  formatUnresolvedCriticalForStatus,
  ConsoleAlertSink,
  PersistentQueueAlertSink,
} from "@/lib/rick-cyber/alerting";
export {
  INCIDENT_PLAYBOOKS,
  getIncidentPlaybook,
  listIncidentPlaybooks,
} from "@/lib/rick-cyber/incident-playbooks";
export {
  BACKUP_POLICY,
  runBackupRestoreDrill,
} from "@/lib/rick-cyber/backup-restore";
export {
  issueCapabilityGrant,
  consumeCapabilityGrant,
  clearCapabilityGrantsForTests,
} from "@/lib/rick-cyber/capability-grants";
export { runLocalSecurityPenTests } from "@/lib/rick-cyber/pen-tests";
export {
  collectSecurityRegressionInvariants,
  securityRegressionInvariantsPass,
} from "@/lib/rick-cyber/security-regression";
export { WINDOWS_PARITY_GAPS } from "@/lib/rick-cyber/windows-parity";
export {
  getFirewallInstallPlan,
  MICHAEL_FIREWALL_ACTIONS,
} from "@/lib/rick-cyber/firewall-install-plan";
export {
  computeSecurity95Readiness,
  SECURITY_SCORE_WEIGHTS,
} from "@/lib/rick-cyber/security95-readiness";
export type { Security95Readiness } from "@/lib/rick-cyber/security95-readiness";
export {
  getBraveProviderStatus,
  evaluateBraveActivationGate,
  loadBraveProviderHealth,
  recordBraveAuditEvent,
  noteBraveRequestOutcome,
  mapBraveFailureType,
} from "@/lib/rick-cyber/brave-activation";
export type {
  BraveProviderState,
  BraveProviderHealth,
  BraveFailureType,
  BraveStatusSnapshot,
  BraveAuditEventKind,
} from "@/lib/rick-cyber/brave-activation";
export {
  assertSecurityPolicyLoadable,
  writeCorruptPolicyMarkerForTests,
  writeAllowAllPolicyMarkerForTests,
  clearPolicyMarkerForTests,
} from "@/lib/rick-cyber/policy-failclosed";
