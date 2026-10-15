/**
 * Security event monitoring — Stage 2 foundation + Stage 3 severity/retention.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { getSecurityCounters } from "@/lib/rick-cyber/decision-log";
import type { ExposureScanReport } from "@/lib/rick-cyber/ports";
import type { HostEnvironmentReport } from "@/lib/rick-cyber/host-env";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import {
  loadEnforcementState,
  detectSecurityDrift,
} from "@/lib/rick-cyber/firewall-enforce";
import { inspectServiceOwnership } from "@/lib/rick-cyber/service-ownership";
import { loadLockdownState } from "@/lib/rick-cyber/lockdown";

const EVENTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-security-events.json",
);

/** Bounded retention — do not allow unlimited growth. */
export const SECURITY_EVENT_RETENTION_MAX = 200;

export type SecurityEventSeverity = "INFO" | "WARNING" | "HIGH" | "CRITICAL";

export type SecurityEventKind =
  | "HOST_ENV_DETECTED"
  | "PORT_SCAN"
  | "UNEXPECTED_PUBLIC_BIND"
  | "UNEXPECTED_SERVICE_EXPOSURE"
  | "FIREWALL_PLAN"
  | "FIREWALL_VERIFY"
  | "FIREWALL_DRIFT_DETECTED"
  | "EXPOSURE_DRIFT_DETECTED"
  | "FIREWALL_NOT_ENFORCED"
  | "FIREWALL_LOCKOUT_RISK"
  | "HIGH_RISK_RUNTIME_PRIVILEGE"
  | "PROVIDER_SECRET_SCOPE_VIOLATION"
  | "PROVIDER_ACTIVATION_DENIED"
  | "PROVIDER_ACTIVATION_ALLOWED"
  | "SECURITY_POLICY_UNAVAILABLE"
  | "SECURITY_HEALTH_CHECK"
  | "LOCKDOWN_STATE"
  | "ISOLATION_REVIEW"
  | "SENSITIVE_FILE_PERMISSIONS"
  | "SECRET_IN_LOG_ATTEMPT"
  | "PROMPT_INJECTION_SIGNAL"
  | "SANDBOX_ESCAPE_ATTEMPT"
  | "SECURITY_POLICY_CHANGE"
  | "BACKUP_RESTORE_DRILL"
  | "CLOUD_FIREWALL_ATTESTATION";

export type SecurityEvent = {
  id: string;
  timestamp: string;
  kind: SecurityEventKind;
  severity: SecurityEventSeverity;
  summary: string;
  detail?: string;
  host?: string;
};

type Store = { version: 2; events: SecurityEvent[] };

function sanitizeLogText(input: string, max = 400): string {
  // Strip control chars / newlines that could forge structured log lines
  const cleaned = input
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
    .replace(/[\r\n]+/g, " ")
    .trim();
  return redactSecretsInText(cleaned).slice(0, max);
}

function defaultSeverity(kind: SecurityEventKind): SecurityEventSeverity {
  switch (kind) {
    case "UNEXPECTED_PUBLIC_BIND":
    case "UNEXPECTED_SERVICE_EXPOSURE":
    case "PROVIDER_SECRET_SCOPE_VIOLATION":
    case "SECURITY_POLICY_UNAVAILABLE":
    case "SECRET_IN_LOG_ATTEMPT":
      return "CRITICAL";
    case "FIREWALL_DRIFT_DETECTED":
    case "EXPOSURE_DRIFT_DETECTED":
    case "FIREWALL_NOT_ENFORCED":
    case "FIREWALL_LOCKOUT_RISK":
    case "HIGH_RISK_RUNTIME_PRIVILEGE":
    case "PROVIDER_ACTIVATION_DENIED":
    case "SENSITIVE_FILE_PERMISSIONS":
    case "SANDBOX_ESCAPE_ATTEMPT":
    case "SECURITY_POLICY_CHANGE":
    case "PROMPT_INJECTION_SIGNAL":
      return "HIGH";
    case "LOCKDOWN_STATE":
    case "SECURITY_HEALTH_CHECK":
    case "BACKUP_RESTORE_DRILL":
    case "CLOUD_FIREWALL_ATTESTATION":
      return "WARNING";
    default:
      return "INFO";
  }
}

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(EVENTS_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store> & {
      events?: Array<Partial<SecurityEvent>>;
    };
    const events = Array.isArray(parsed.events)
      ? parsed.events.map((e) => ({
          id: String(e.id ?? "unknown"),
          timestamp: String(e.timestamp ?? new Date().toISOString()),
          kind: (e.kind ?? "HOST_ENV_DETECTED") as SecurityEventKind,
          severity: (e.severity ??
            defaultSeverity(
              (e.kind ?? "HOST_ENV_DETECTED") as SecurityEventKind,
            )) as SecurityEventSeverity,
          summary: sanitizeLogText(String(e.summary ?? ""), 400),
          detail: e.detail ? sanitizeLogText(String(e.detail), 800) : undefined,
          host: e.host ? sanitizeLogText(String(e.host), 120) : undefined,
        }))
      : [];
    return { version: 2, events };
  } catch {
    return { version: 2, events: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.writeFile(EVENTS_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  try {
    await fs.chmod(EVENTS_PATH, 0o600);
  } catch {
    /* ignore */
  }
}

export async function recordSecurityEvent(
  kind: SecurityEventKind,
  summary: string,
  detail?: string,
  severity?: SecurityEventSeverity,
): Promise<SecurityEvent> {
  const redactedSummary = sanitizeLogText(summary, 400);
  const redactedDetail = detail ? sanitizeLogText(detail, 800) : undefined;

  // Flag if raw secret patterns survived into payload before redaction
  const rawProbe = `${summary}\n${detail ?? ""}`;
  const hadSecretish =
    /\bsk-[A-Za-z0-9]{10,}\b/.test(rawProbe) ||
    /BRAVE_SEARCH_API_KEY\s*[=:]\s*\S+/i.test(rawProbe) ||
    /Bearer\s+[A-Za-z0-9._\-+=\/]{12,}/i.test(rawProbe);

  const ev: SecurityEvent = {
    id: `se_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    timestamp: new Date().toISOString(),
    kind,
    severity: severity ?? defaultSeverity(kind),
    summary: redactedSummary,
    detail: redactedDetail,
    host: process.env.HOSTNAME ?? undefined,
  };

  const store = await load();
  store.events = [ev, ...store.events].slice(0, SECURITY_EVENT_RETENTION_MAX);

  if (hadSecretish && kind !== "SECRET_IN_LOG_ATTEMPT") {
    store.events.unshift({
      id: `se_${Date.now().toString(36)}_sec`,
      timestamp: new Date().toISOString(),
      kind: "SECRET_IN_LOG_ATTEMPT",
      severity: "CRITICAL",
      summary: "Raw secret-like material attempted in security log payload — redacted",
      host: ev.host,
    });
    store.events = store.events.slice(0, SECURITY_EVENT_RETENTION_MAX);
  }

  await save(store);

  try {
    const { dispatchSecurityAlert } = await import("@/lib/rick-cyber/alerting");
    await dispatchSecurityAlert(ev);
    if (hadSecretish && kind !== "SECRET_IN_LOG_ATTEMPT") {
      const secretEv = store.events[0];
      if (secretEv?.kind === "SECRET_IN_LOG_ATTEMPT") {
        await dispatchSecurityAlert(secretEv);
      }
    }
  } catch {
    /* alerting non-fatal */
  }

  return ev;
}

export async function listSecurityEvents(): Promise<SecurityEvent[]> {
  return (await load()).events;
}

export async function clearSecurityEventsForTests(): Promise<void> {
  await save({ version: 2, events: [] });
}

export type IsolationReview = {
  reviewedAt: string;
  model: string;
  components: Array<{ name: string; isolation: string; risk: string }>;
  summary: string;
};

export function reviewProcessIsolation(): IsolationReview {
  return {
    reviewedAt: new Date().toISOString(),
    model: "PARTIAL_ISOLATION — unshare netns workers + main-process autonomy gate",
    components: [
      {
        name: "Rick UI",
        isolation: "Node/Next process under current user",
        risk: "Compromise of app = user-level filesystem access",
      },
      {
        name: "Rick agent / tool loop",
        isolation: "In-process with web server",
        risk: "Must remain the only consequential authority",
      },
      {
        name: "Future code/media worker",
        isolation: "runInWorkerSandbox — network DENY via unshare; env filter; path guard; timeout",
        risk: "PARTIAL_ISOLATION — not Docker/container-grade FS jail",
      },
      {
        name: "Ollama",
        isolation: "Separate process (when local)",
        risk: "If bound publicly, model API exposed",
      },
    ],
    summary:
      "Stage 4 workers use PARTIAL_ISOLATION (real network namespace deny + logical FS). Full STRONG_ISOLATION requires Docker/bwrap/Windows Sandbox on production hosts.",
  };
}

export async function securityStatusSnapshot(opts: {
  host: HostEnvironmentReport;
  exposure: ExposureScanReport;
}): Promise<string> {
  const counters = getSecurityCounters();
  const iso = reviewProcessIsolation();
  const enf = await loadEnforcementState();
  const drift = await detectSecurityDrift(opts.exposure);
  const ownership = inspectServiceOwnership();
  const lockdown = loadLockdownState();

  await recordSecurityEvent("ISOLATION_REVIEW", iso.summary, iso.model);

  const rickSock = opts.exposure.sockets.find((s) => s.port === 3847);
  const ollamaSock = opts.exposure.sockets.find((s) => s.port === 11434);
  const rickExposure = !rickSock
    ? "UNKNOWN"
    : rickSock.localAddress === "0.0.0.0" || rickSock.localAddress === "::"
      ? "REMOTE"
      : "LOCAL_ONLY";
  const ollamaExposure = !ollamaSock
    ? "UNKNOWN"
    : ollamaSock.localAddress === "0.0.0.0" || ollamaSock.localAddress === "::"
      ? "REMOTE"
      : "LOCAL_ONLY";

  const criticalFindings = opts.exposure.findings.filter(
    (f) => f.severity === "critical",
  ).length;

  return [
    "=== Rick security status (Stage 3) ===",
    `host=${opts.host.runtimeKind} platform=${opts.host.platform} os=${opts.host.osRelease ?? "?"}`,
    `Firewall: ${enf.state}`,
    `Rick UI exposure: ${rickExposure}`,
    `Ollama exposure: ${ollamaExposure}`,
    `Runtime privilege: ${ownership.isRoot ? "ROOT" : "USER"}`,
    `Critical findings: ${criticalFindings}`,
    `listeners=${opts.exposure.sockets.length} findings=${opts.exposure.findings.length}`,
    `drift=${drift.drifted ? drift.code ?? "YES" : "none"}`,
    `incident_lockdown=${lockdown.level}`,
    `counters=${JSON.stringify(counters)}`,
    `isolation=${iso.model}`,
    "Remote access default: DISABLED",
    "LAN scan: NOT SUPPORTED",
    opts.host.runtimeKind === "cloud_linux"
      ? "Cloud perimeter: EXTERNAL_OPS_VERIFICATION_REQUIRED"
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}
