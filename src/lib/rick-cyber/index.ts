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
} from "@/lib/rick-cyber/monitoring";
export type {
  SecurityEvent,
  SecurityEventKind,
  IsolationReview,
} from "@/lib/rick-cyber/monitoring";
