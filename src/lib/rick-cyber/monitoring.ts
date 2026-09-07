/**
 * Stage 2 monitoring / isolation hooks (lightweight — no SIEM).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { getSecurityCounters } from "@/lib/rick-cyber/decision-log";
import type { ExposureScanReport } from "@/lib/rick-cyber/ports";
import type { HostEnvironmentReport } from "@/lib/rick-cyber/host-env";

const EVENTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-security-events.json",
);

export type SecurityEventKind =
  | "HOST_ENV_DETECTED"
  | "PORT_SCAN"
  | "UNEXPECTED_PUBLIC_BIND"
  | "FIREWALL_PLAN"
  | "FIREWALL_VERIFY"
  | "ISOLATION_REVIEW";

export type SecurityEvent = {
  id: string;
  timestamp: string;
  kind: SecurityEventKind;
  summary: string;
  detail?: string;
};

type Store = { version: 1; events: SecurityEvent[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(EVENTS_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return { version: 1, events: Array.isArray(parsed.events) ? parsed.events : [] };
  } catch {
    return { version: 1, events: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.writeFile(EVENTS_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export async function recordSecurityEvent(
  kind: SecurityEventKind,
  summary: string,
  detail?: string,
): Promise<SecurityEvent> {
  const ev: SecurityEvent = {
    id: `se_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    timestamp: new Date().toISOString(),
    kind,
    summary: summary.slice(0, 400),
    detail: detail?.slice(0, 800),
  };
  const store = await load();
  store.events = [ev, ...store.events].slice(0, 300);
  await save(store);
  return ev;
}

export async function listSecurityEvents(): Promise<SecurityEvent[]> {
  return (await load()).events;
}

export async function clearSecurityEventsForTests(): Promise<void> {
  await save({ version: 1, events: [] });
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
    model: "same-user / same-host process authority",
    components: [
      {
        name: "Rick Next.js web app",
        isolation: "Node process under current user",
        risk: "Compromise of app = user-level filesystem access",
      },
      {
        name: "Agent / tool loop",
        isolation: "In-process with web server",
        risk: "No separate worker sandbox yet",
      },
      {
        name: "Ollama",
        isolation: "Separate process (when local)",
        risk: "If bound publicly, model API exposed",
      },
      {
        name: "Future code runner",
        isolation: "NOT BUILT — sandbox hooks default network DENY",
        risk: "Must not inherit unrestricted network/shell",
      },
    ],
    summary:
      "Rick Stage 2 does not claim strong process isolation. Defense is localhost bind + app network policy + OS firewall plans + autonomy gate.",
  };
}

export async function securityStatusSnapshot(opts: {
  host: HostEnvironmentReport;
  exposure: ExposureScanReport;
}): Promise<string> {
  const counters = getSecurityCounters();
  const iso = reviewProcessIsolation();
  await recordSecurityEvent(
    "ISOLATION_REVIEW",
    iso.summary,
    iso.model,
  );
  return [
    "=== Rick security status (Stage 2) ===",
    `host=${opts.host.runtimeKind} platform=${opts.host.platform} os=${opts.host.osRelease ?? "?"}`,
    `listeners=${opts.exposure.sockets.length} findings=${opts.exposure.findings.length}`,
    `counters=${JSON.stringify(counters)}`,
    `isolation=${iso.model}`,
    "Remote access default: DISABLED",
    "LAN scan: NOT SUPPORTED",
  ].join("\n");
}
