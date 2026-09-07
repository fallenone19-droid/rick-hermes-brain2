/**
 * Config integrity markers for security-sensitive configuration.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";

export type ConfigIntegrityEntry = {
  id: string;
  path: string;
  sha256: string | null;
  exists: boolean;
  updatedAt: string;
};

export type ConfigIntegrityStore = {
  version: 1;
  entries: ConfigIntegrityEntry[];
  recordedAt: string;
};

function storePath(): string {
  return join(process.cwd(), ".hermes", "memory", "rick-config-integrity.json");
}

function trackedPaths(): { id: string; path: string }[] {
  const mem = join(process.cwd(), ".hermes", "memory");
  return [
    { id: "network_policy", path: join(mem, "rick-network-policy.json") },
    { id: "firewall_expected", path: join(mem, "rick-firewall-expected.json") },
    { id: "firewall_enforcement", path: join(mem, "rick-firewall-enforcement.json") },
    { id: "lockdown", path: join(mem, "rick-security-lockdown.json") },
    { id: "approvals", path: join(mem, "rick-approvals.json") },
  ];
}

function hashFile(path: string): string | null {
  if (!existsSync(path)) return null;
  const buf = readFileSync(path);
  return createHash("sha256").update(buf).digest("hex");
}

export function snapshotConfigIntegrity(): ConfigIntegrityStore {
  const now = new Date().toISOString();
  const entries: ConfigIntegrityEntry[] = trackedPaths().map(({ id, path }) => ({
    id,
    path,
    sha256: hashFile(path),
    exists: existsSync(path),
    updatedAt: now,
  }));
  const store: ConfigIntegrityStore = { version: 1, entries, recordedAt: now };
  const p = storePath();
  mkdirSync(join(p, ".."), { recursive: true, mode: 0o700 });
  writeFileSync(p, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
  try {
    chmodSync(p, 0o600);
  } catch {
    /* ignore */
  }
  return store;
}

export function loadConfigIntegrity(): ConfigIntegrityStore | null {
  const p = storePath();
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8")) as ConfigIntegrityStore;
  } catch {
    return null;
  }
}

export type IntegrityDrift = {
  id: string;
  path: string;
  expectedSha: string | null;
  actualSha: string | null;
  drifted: boolean;
};

export function detectConfigIntegrityDrift(): {
  drifted: boolean;
  drifts: IntegrityDrift[];
} {
  const stored = loadConfigIntegrity();
  if (!stored) {
    return { drifted: false, drifts: [] };
  }
  const drifts: IntegrityDrift[] = [];
  for (const entry of stored.entries) {
    const actual = hashFile(entry.path);
    const drifted = actual !== entry.sha256;
    drifts.push({
      id: entry.id,
      path: entry.path,
      expectedSha: entry.sha256,
      actualSha: actual,
      drifted,
    });
  }
  return { drifted: drifts.some((d) => d.drifted), drifts };
}
