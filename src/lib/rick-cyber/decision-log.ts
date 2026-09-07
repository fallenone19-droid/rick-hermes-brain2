/**
 * Durable network decision audit log (no secrets).
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { NetworkDecisionRecord } from "@/lib/rick-cyber/types";
import { redactSecretsInText, scrubKnownEnvSecrets } from "@/lib/rick-cyber/redact";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-network-decisions.json",
);

type Store = { version: 1; records: NetworkDecisionRecord[]; counters: Record<string, number> };

const memoryCounters: Record<string, number> = {
  NETWORK_POLICY_DENIED: 0,
  SECRET_SCOPE_VIOLATION: 0,
  RATE_LIMIT_TRIGGERED: 0,
  PRIVATE_NETWORK_BLOCKED: 0,
};

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      version: 1,
      records: Array.isArray(parsed.records) ? parsed.records : [],
      counters: { ...memoryCounters, ...(parsed.counters ?? {}) },
    };
  } catch {
    return { version: 1, records: [], counters: { ...memoryCounters } };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

export function bumpSecurityCounter(
  kind:
    | "NETWORK_POLICY_DENIED"
    | "SECRET_SCOPE_VIOLATION"
    | "RATE_LIMIT_TRIGGERED"
    | "PRIVATE_NETWORK_BLOCKED",
): void {
  memoryCounters[kind] = (memoryCounters[kind] ?? 0) + 1;
}

export function getSecurityCounters(): Record<string, number> {
  return { ...memoryCounters };
}

export async function appendNetworkDecision(
  partial: Omit<NetworkDecisionRecord, "id" | "timestamp">,
): Promise<NetworkDecisionRecord> {
  const record: NetworkDecisionRecord = {
    id: `nd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...partial,
    reason: scrubKnownEnvSecrets(redactSecretsInText(partial.reason)),
    detail: partial.detail
      ? scrubKnownEnvSecrets(redactSecretsInText(partial.detail))
      : undefined,
  };

  if (record.decision === "DENY") {
    bumpSecurityCounter("NETWORK_POLICY_DENIED");
    if (/private|rebind|169\.254|loopback|127\.0\.0\.1/i.test(record.reason)) {
      bumpSecurityCounter("PRIVATE_NETWORK_BLOCKED");
    }
    if (/SECRET_SCOPE/i.test(record.reason)) {
      bumpSecurityCounter("SECRET_SCOPE_VIOLATION");
    }
  }

  const store = await load();
  store.records = [record, ...store.records].slice(0, 500);
  store.counters = { ...store.counters, ...memoryCounters };
  await save(store);
  return record;
}

export async function listNetworkDecisions(): Promise<NetworkDecisionRecord[]> {
  return (await load()).records;
}

export async function clearNetworkDecisionsForTests(): Promise<void> {
  await save({ version: 1, records: [], counters: { ...memoryCounters } });
  for (const k of Object.keys(memoryCounters)) memoryCounters[k] = 0;
}
