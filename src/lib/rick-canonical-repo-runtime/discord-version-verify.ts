/**
 * Discord Rick commit/version verification — fail-closed, no auto-update.
 * Slice A of CANONICAL_REPO_RUNTIME_INTEGRATION.
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

export const DISCORD_RICK_IDENTITY_FILENAME = "DISCORD_RICK_IDENTITY.json";

export type DiscordRickIdentity = {
  schemaVersion: 1;
  kind: "discord_rick_identity";
  commit: string;
  updatedAt?: string;
  source?: string;
};

export type DiscordVersionVerifyResult = {
  ok: boolean;
  status: "PASS" | "FAIL_CLOSED";
  reason: string;
  expectedCommit: string | null;
  observedCommit: string | null;
  identityPath: string | null;
  autoUpdateAttempted: false;
};

function normalizeCommit(sha: string | null | undefined): string | null {
  if (!sha || typeof sha !== "string") return null;
  const t = sha.trim().toLowerCase();
  if (!/^[0-9a-f]{7,40}$/.test(t)) return null;
  return t;
}

export function commitsMatch(a: string, b: string): boolean {
  const x = normalizeCommit(a);
  const y = normalizeCommit(b);
  if (!x || !y) return false;
  const n = Math.min(x.length, y.length, 40);
  if (n < 7) return false;
  return x.slice(0, n) === y.slice(0, n) || y.startsWith(x) || x.startsWith(y);
}

export function resolveExpectedDiscordCommit(opts?: {
  cwd?: string;
  expectedCommit?: string;
}): string | null {
  const fromOpt = normalizeCommit(opts?.expectedCommit);
  if (fromOpt) return fromOpt;
  const fromEnv = normalizeCommit(process.env.RICK_DISCORD_EXPECTED_COMMIT);
  if (fromEnv) return fromEnv;
  const cwd = opts?.cwd ?? process.cwd();
  try {
    const head = execSync("git rev-parse HEAD", {
      cwd,
      encoding: "utf8",
    }).trim();
    return normalizeCommit(head);
  } catch {
    return null;
  }
}

export function discordRickIdentityPath(
  root: string,
  filename = DISCORD_RICK_IDENTITY_FILENAME,
): string {
  return path.join(root, filename);
}

export function readDiscordRickIdentity(
  identityPath: string,
): DiscordRickIdentity | null {
  if (!fs.existsSync(identityPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(identityPath, "utf8")) as Record<
      string,
      unknown
    >;
    if (raw?.schemaVersion !== 1 || raw?.kind !== "discord_rick_identity") {
      return null;
    }
    const commit = normalizeCommit(
      typeof raw.commit === "string" ? raw.commit : null,
    );
    if (!commit) return null;
    return {
      schemaVersion: 1,
      kind: "discord_rick_identity",
      commit,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
      source: typeof raw.source === "string" ? raw.source : undefined,
    };
  } catch {
    return null;
  }
}

export function writeDiscordRickIdentity(
  identityPath: string,
  commit: string,
  meta?: { source?: string },
): DiscordRickIdentity {
  const normalized = normalizeCommit(commit);
  if (!normalized) throw new Error("REFUSE: invalid discord identity commit");
  const identity: DiscordRickIdentity = {
    schemaVersion: 1,
    kind: "discord_rick_identity",
    commit: normalized,
    updatedAt: new Date().toISOString(),
    source: meta?.source ?? "manual",
  };
  fs.mkdirSync(path.dirname(identityPath), { recursive: true });
  fs.writeFileSync(identityPath, JSON.stringify(identity, null, 2) + "\n", "utf8");
  return identity;
}

/**
 * Fail-closed verify: missing identity, invalid identity, or commit mismatch → FAIL_CLOSED.
 * Never performs Discord update/sync.
 */
export function verifyDiscordRickVersion(opts?: {
  cwd?: string;
  expectedCommit?: string;
  /** Directory containing DISCORD_RICK_IDENTITY.json (Hermes home or runtime). */
  identityRoot?: string;
  identityPath?: string;
}): DiscordVersionVerifyResult {
  const expectedCommit = resolveExpectedDiscordCommit(opts);
  const identityPath =
    opts?.identityPath ??
    (opts?.identityRoot
      ? discordRickIdentityPath(opts.identityRoot)
      : null);

  const base = {
    autoUpdateAttempted: false as const,
    expectedCommit,
    identityPath,
  };

  if (!expectedCommit) {
    return {
      ...base,
      ok: false,
      status: "FAIL_CLOSED",
      reason: "EXPECTED_COMMIT_UNRESOLVED",
      observedCommit: null,
    };
  }
  if (!identityPath) {
    return {
      ...base,
      ok: false,
      status: "FAIL_CLOSED",
      reason: "IDENTITY_PATH_MISSING",
      observedCommit: null,
    };
  }
  const identity = readDiscordRickIdentity(identityPath);
  if (!identity) {
    return {
      ...base,
      ok: false,
      status: "FAIL_CLOSED",
      reason: "IDENTITY_ABSENT_OR_INVALID",
      observedCommit: null,
    };
  }
  const observedCommit = identity.commit;
  if (!commitsMatch(expectedCommit, observedCommit)) {
    return {
      ...base,
      ok: false,
      status: "FAIL_CLOSED",
      reason: "COMMIT_MISMATCH",
      observedCommit,
    };
  }
  return {
    ...base,
    ok: true,
    status: "PASS",
    reason: "COMMIT_MATCH",
    observedCommit,
  };
}
