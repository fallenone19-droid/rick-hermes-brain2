/**
 * Durable recovery history — in-memory + optional file-backed (fixtures/temp).
 * Production durable path: .hermes/development/recovery/ (no secrets).
 */
import fs from "node:fs";
import path from "node:path";
import type { RecoveryReceipt, RecoveryRecord } from "./types";
import { DEFAULT_HISTORY_BOUND } from "./types";
import { scrubSecrets } from "./report";

export type RecoveryHistoryStore = {
  records: RecoveryRecord[];
  receipts: RecoveryReceipt[];
  bound: number;
  filePath?: string;
};

export function createInMemoryHistory(
  bound = DEFAULT_HISTORY_BOUND,
): RecoveryHistoryStore {
  return { records: [], receipts: [], bound };
}

export function createFileBackedHistory(opts: {
  filePath: string;
  bound?: number;
}): RecoveryHistoryStore {
  const store: RecoveryHistoryStore = {
    records: [],
    receipts: [],
    bound: opts.bound ?? DEFAULT_HISTORY_BOUND,
    filePath: opts.filePath,
  };
  if (fs.existsSync(opts.filePath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(opts.filePath, "utf8")) as {
        records?: RecoveryRecord[];
        receipts?: RecoveryReceipt[];
      };
      store.records = Array.isArray(raw.records) ? raw.records : [];
      store.receipts = Array.isArray(raw.receipts) ? raw.receipts : [];
    } catch {
      /* start empty */
    }
  }
  return store;
}

/** Canonical durable directory for production history (no secrets). */
export function productionRecoveryHistoryDir(cwd = process.cwd()): string {
  return path.join(cwd, ".hermes", "development", "recovery");
}

function persist(store: RecoveryHistoryStore): void {
  if (!store.filePath) return;
  const dir = path.dirname(store.filePath);
  fs.mkdirSync(dir, { recursive: true });
  const payload = {
    version: 1,
    records: store.records,
    receipts: store.receipts,
  };
  const text = scrubSecrets(JSON.stringify(payload, null, 2));
  fs.writeFileSync(store.filePath, `${text}\n`, "utf8");
}

export function appendRecord(
  store: RecoveryHistoryStore,
  record: RecoveryRecord,
): void {
  store.records.unshift(record);
  if (store.records.length > store.bound) {
    store.records = store.records.slice(0, store.bound);
  }
  persist(store);
}

export function appendReceipt(
  store: RecoveryHistoryStore,
  receipt: RecoveryReceipt,
): void {
  const idx = store.receipts.findIndex((r) => r.receiptId === receipt.receiptId);
  if (idx >= 0) store.receipts[idx] = { ...receipt };
  else store.receipts.unshift({ ...receipt });
  if (store.receipts.length > store.bound) {
    store.receipts = store.receipts.slice(0, store.bound);
  }
  persist(store);
}

export function historyIsBounded(store: RecoveryHistoryStore): boolean {
  return (
    store.records.length <= store.bound &&
    store.receipts.length <= store.bound
  );
}

export function historyContainsSecrets(store: RecoveryHistoryStore): boolean {
  const blob = JSON.stringify(store);
  return /(sk-[a-zA-Z0-9]{10,}|api[_-]?key\s*[:=]\s*['\"]?\w{8,})/i.test(blob);
}
