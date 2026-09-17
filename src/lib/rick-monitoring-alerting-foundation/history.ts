/**
 * Durable event/alert history — in-memory + optional file-backed (fixtures/temp).
 * Production durable path: .hermes/development/monitoring/ (no secrets).
 */
import fs from "node:fs";
import path from "node:path";
import type { AlertRecord, MonitoringEvent } from "./types";
import { DEFAULT_HISTORY_BOUND } from "./types";
import { scrubSecrets } from "./evidence";

export type HistoryStore = {
  events: MonitoringEvent[];
  alerts: AlertRecord[];
  bound: number;
  filePath?: string;
};

export function createInMemoryHistory(
  bound = DEFAULT_HISTORY_BOUND,
): HistoryStore {
  return { events: [], alerts: [], bound };
}

export function createFileBackedHistory(opts: {
  filePath: string;
  bound?: number;
}): HistoryStore {
  const store: HistoryStore = {
    events: [],
    alerts: [],
    bound: opts.bound ?? DEFAULT_HISTORY_BOUND,
    filePath: opts.filePath,
  };
  if (fs.existsSync(opts.filePath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(opts.filePath, "utf8")) as {
        events?: MonitoringEvent[];
        alerts?: AlertRecord[];
      };
      store.events = Array.isArray(raw.events) ? raw.events : [];
      store.alerts = Array.isArray(raw.alerts) ? raw.alerts : [];
    } catch {
      /* start empty */
    }
  }
  return store;
}

/** Canonical durable directory for production history (no secrets). */
export function productionMonitoringHistoryDir(
  cwd = process.cwd(),
): string {
  return path.join(cwd, ".hermes", "development", "monitoring");
}

function persist(store: HistoryStore): void {
  if (!store.filePath) return;
  const dir = path.dirname(store.filePath);
  fs.mkdirSync(dir, { recursive: true });
  const payload = {
    version: 1,
    events: store.events,
    alerts: store.alerts,
  };
  const text = scrubSecrets(JSON.stringify(payload, null, 2));
  fs.writeFileSync(store.filePath, `${text}\n`, "utf8");
}

export function appendEvent(
  store: HistoryStore,
  event: MonitoringEvent,
): void {
  store.events.unshift(event);
  if (store.events.length > store.bound) {
    store.events = store.events.slice(0, store.bound);
  }
  persist(store);
}

export function appendAlertSnapshot(
  store: HistoryStore,
  alert: AlertRecord,
): void {
  const idx = store.alerts.findIndex((a) => a.alertId === alert.alertId);
  if (idx >= 0) store.alerts[idx] = { ...alert };
  else store.alerts.unshift({ ...alert });
  if (store.alerts.length > store.bound) {
    store.alerts = store.alerts.slice(0, store.bound);
  }
  persist(store);
}

export function historyIsBounded(store: HistoryStore): boolean {
  return (
    store.events.length <= store.bound && store.alerts.length <= store.bound
  );
}

export function historyContainsSecrets(store: HistoryStore): boolean {
  const blob = JSON.stringify(store);
  return /(sk-[a-zA-Z0-9]{10,}|api[_-]?key\s*[:=]\s*['\"]?\w{8,})/i.test(blob);
}
