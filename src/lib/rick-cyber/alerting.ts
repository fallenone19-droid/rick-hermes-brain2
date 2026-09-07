/**
 * Security alert sinks + deduplication — Stage 4.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { SecurityEvent, SecurityEventSeverity } from "@/lib/rick-cyber/monitoring";

export interface SecurityAlertSink {
  name: string;
  send(event: SecurityEvent): Promise<void>;
}

export type AlertQueueItem = {
  id: string;
  firstSeen: string;
  lastSeen: string;
  count: number;
  severity: SecurityEventSeverity;
  kind: string;
  summary: string;
  fingerprint: string;
};

const QUEUE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-security-alert-queue.json",
);

const DEDUPE_WINDOW_MS = 60_000;
const MAX_QUEUE = 100;

type QueueStore = {
  version: 1;
  items: AlertQueueItem[];
  consoleLog: string[];
};

const recentFingerprints = new Map<string, number>();

function fingerprint(event: SecurityEvent): string {
  return `${event.kind}|${event.severity}|${event.summary.slice(0, 120)}`;
}

async function loadQueue(): Promise<QueueStore> {
  try {
    const raw = await fs.readFile(QUEUE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<QueueStore>;
    return {
      version: 1,
      items: Array.isArray(parsed.items) ? parsed.items : [],
      consoleLog: Array.isArray(parsed.consoleLog) ? parsed.consoleLog : [],
    };
  } catch {
    return { version: 1, items: [], consoleLog: [] };
  }
}

async function saveQueue(store: QueueStore): Promise<void> {
  await fs.mkdir(path.dirname(QUEUE_PATH), { recursive: true, mode: 0o700 });
  store.items = store.items.slice(0, MAX_QUEUE);
  store.consoleLog = store.consoleLog.slice(0, 200);
  await fs.writeFile(QUEUE_PATH, `${JSON.stringify(store, null, 2)}\n`, {
    mode: 0o600,
  });
}

export class ConsoleAlertSink implements SecurityAlertSink {
  name = "console";
  async send(event: SecurityEvent): Promise<void> {
    const line = `[RICK-SECURITY-ALERT] ${event.severity} ${event.kind}: ${event.summary}`;
    console.warn(line);
    const store = await loadQueue();
    store.consoleLog.unshift(line);
    await saveQueue(store);
  }
}

export class PersistentQueueAlertSink implements SecurityAlertSink {
  name = "persistent_queue";
  async send(event: SecurityEvent): Promise<void> {
    if (event.severity !== "HIGH" && event.severity !== "CRITICAL") return;
    const fp = fingerprint(event);
    const now = Date.now();
    const store = await loadQueue();
    const existing = store.items.find((i) => i.fingerprint === fp);
    if (existing) {
      existing.count += 1;
      existing.lastSeen = new Date().toISOString();
    } else {
      store.items.unshift({
        id: `aq_${now.toString(36)}`,
        firstSeen: new Date().toISOString(),
        lastSeen: new Date().toISOString(),
        count: 1,
        severity: event.severity,
        kind: event.kind,
        summary: event.summary,
        fingerprint: fp,
      });
    }
    await saveQueue(store);
  }
}

/** Future adapters — stubs only (no external services). */
export class FutureEmailAlertSink implements SecurityAlertSink {
  name = "email_future";
  async send(_event: SecurityEvent): Promise<void> {
    /* not configured */
  }
}

export class FutureSlackAlertSink implements SecurityAlertSink {
  name = "slack_future";
  async send(_event: SecurityEvent): Promise<void> {
    /* not configured */
  }
}

const defaultSinks: SecurityAlertSink[] = [
  new ConsoleAlertSink(),
  new PersistentQueueAlertSink(),
];

export function shouldAlert(event: SecurityEvent): boolean {
  if (event.severity === "HIGH" || event.severity === "CRITICAL") return true;
  const kinds = new Set([
    "UNEXPECTED_PUBLIC_BIND",
    "UNEXPECTED_SERVICE_EXPOSURE",
    "FIREWALL_DRIFT_DETECTED",
    "FIREWALL_NOT_ENFORCED",
    "PROVIDER_SECRET_SCOPE_VIOLATION",
    "SECRET_IN_LOG_ATTEMPT",
    "SANDBOX_ESCAPE_ATTEMPT",
    "HIGH_RISK_RUNTIME_PRIVILEGE",
    "SECURITY_POLICY_UNAVAILABLE",
  ]);
  return kinds.has(event.kind);
}

/**
 * Dedupe within window — returns false if suppressed as duplicate storm.
 */
export function dedupeAllow(event: SecurityEvent): {
  allow: boolean;
  aggregated: boolean;
} {
  const fp = fingerprint(event);
  const now = Date.now();
  const prev = recentFingerprints.get(fp);
  if (prev && now - prev < DEDUPE_WINDOW_MS) {
    // Still update persistent queue count via sink, but mark aggregated
    return { allow: true, aggregated: true };
  }
  recentFingerprints.set(fp, now);
  // GC
  for (const [k, t] of recentFingerprints) {
    if (now - t > DEDUPE_WINDOW_MS * 2) recentFingerprints.delete(k);
  }
  return { allow: true, aggregated: false };
}

export async function dispatchSecurityAlert(
  event: SecurityEvent,
  sinks: SecurityAlertSink[] = defaultSinks,
): Promise<{ sent: number; aggregated: boolean; suppressed: boolean }> {
  if (!shouldAlert(event)) {
    return { sent: 0, aggregated: false, suppressed: true };
  }
  const d = dedupeAllow(event);
  // Always update persistent queue; console only on first in window to avoid storms
  let sent = 0;
  for (const sink of sinks) {
    if (d.aggregated && sink.name === "console") continue;
    await sink.send(event);
    sent += 1;
  }
  return { sent, aggregated: d.aggregated, suppressed: false };
}

export async function listAlertQueue(): Promise<AlertQueueItem[]> {
  return (await loadQueue()).items;
}

export async function clearAlertQueueForTests(): Promise<void> {
  recentFingerprints.clear();
  await saveQueue({ version: 1, items: [], consoleLog: [] });
}

export function resetAlertDedupeForTests(): void {
  recentFingerprints.clear();
}
