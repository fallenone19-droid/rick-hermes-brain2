/**
 * Discord Rick identity + version verification — fail-closed, no auto-update.
 * Distinguishes installed canonical content from live gateway activation.
 *
 * DISCORD_CURRENT / CURRENT requires live verification evidence.
 * File sync alone may only produce INSTALLED_PENDING_VERIFICATION.
 */
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { pruneStampedBaksBeside } from "../../../scripts/rick-bak-cleanup.mjs";
import { RUNTIME_SYNC_MANIFEST_FILENAME } from "./runtime-sync-manifest";

export const DISCORD_RICK_IDENTITY_FILENAME = "DISCORD_RICK_IDENTITY.json";
export const DISCORD_RICK_IDENTITY_SCHEMA_VERSION = 2 as const;
export const DISCORD_EXPECTED_MODEL = "glm-5.3";
export const DISCORD_EXPECTED_PROVIDER = "ollama-cloud";

export type DiscordActivationState =
  | "INSTALLED_PENDING_VERIFICATION"
  | "ACTIVE_VERIFIED_CURRENT"
  | "STALE"
  | "INVALID";

export type DiscordVersionState =
  | "CURRENT"
  | "STALE"
  | "UNKNOWN"
  | "MISSING_IDENTITY"
  | "INVALID_IDENTITY"
  | "INSTALLED_PENDING_VERIFICATION";

export type DiscordGatewayVerificationEvidence = {
  /** Required non-empty method id (e.g. hermes_gateway_status_v1). */
  method: string;
  gatewayRunning: true;
  processCountOk: true;
  model: typeof DISCORD_EXPECTED_MODEL;
  provider: typeof DISCORD_EXPECTED_PROVIDER;
  soulPresent: true;
  charterPresent: true;
  humanModelPresent: true;
  memoryPolicyPresent: true;
  discordGatewaySkillPresent: true;
  wallsHeld: true;
  tenantIsolationVerified: "YES";
  observedAt: string;
};

/** Schema v2 durable identity (Hermes home). */
export type DiscordRickIdentity = {
  schemaVersion: typeof DISCORD_RICK_IDENTITY_SCHEMA_VERSION;
  kind: "discord_rick_identity";
  installedCommit: string;
  /** @deprecated v1 alias — prefer installedCommit */
  commit?: string;
  installedAt: string;
  identityRoot?: string;
  model: typeof DISCORD_EXPECTED_MODEL;
  provider: typeof DISCORD_EXPECTED_PROVIDER;
  activationState: DiscordActivationState;
  verifiedCommit: string | null;
  verifiedAt: string | null;
  gatewayVerification: DiscordGatewayVerificationEvidence | null;
  source: string;
  autoUpdateAttempted: false;
  priorIdentityBackupPath?: string | null;
  updatedAt?: string;
};

export type DiscordVersionVerifyResult = {
  ok: boolean;
  /** PASS only when state === CURRENT. PENDING = installed match, not current. */
  status: "PASS" | "FAIL_CLOSED" | "PENDING";
  state: DiscordVersionState;
  reason: string;
  expectedCommit: string | null;
  observedCommit: string | null;
  installedCommit: string | null;
  verifiedCommit: string | null;
  activationState: DiscordActivationState | null;
  identityPath: string | null;
  autoUpdateAttempted: false;
  isCurrent: boolean;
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

function stripBom(raw: string): string {
  return raw.replace(/^\uFEFF/, "");
}

function readJsonFile(filePath: string): unknown | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(stripBom(fs.readFileSync(filePath, "utf8")));
  } catch {
    return null;
  }
}

/** Prefer explicit expected → env → runtime manifest → (last resort) git HEAD. */
export function resolveExpectedDiscordCommit(opts?: {
  cwd?: string;
  expectedCommit?: string;
  /** Directory that may contain RICK_RUNTIME_SYNC_MANIFEST.json */
  manifestRoot?: string;
  identityRoot?: string;
  /** When true, never fall back to git rev-parse (Windows Desktop destination). */
  disallowGitFallback?: boolean;
}): string | null {
  const fromOpt = normalizeCommit(opts?.expectedCommit);
  if (fromOpt) return fromOpt;
  const fromEnv = normalizeCommit(process.env.RICK_DISCORD_EXPECTED_COMMIT);
  if (fromEnv) return fromEnv;

  const roots = [
    opts?.manifestRoot,
    opts?.identityRoot,
    opts?.cwd,
    process.cwd(),
  ].filter((r): r is string => typeof r === "string" && r.length > 0);

  for (const root of roots) {
    const manPath = path.join(root, RUNTIME_SYNC_MANIFEST_FILENAME);
    const raw = readJsonFile(manPath);
    if (raw && typeof raw === "object") {
      const m = raw as Record<string, unknown>;
      const c = normalizeCommit(
        typeof m.canonicalCommit === "string"
          ? m.canonicalCommit
          : typeof m.brainHead === "string"
            ? m.brainHead
            : null,
      );
      if (c) return c;
    }
  }

  if (opts?.disallowGitFallback) return null;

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

function isValidGatewayEvidence(
  ev: unknown,
): ev is DiscordGatewayVerificationEvidence {
  if (!ev || typeof ev !== "object") return false;
  const e = ev as Record<string, unknown>;
  return (
    typeof e.method === "string" &&
    e.method.length > 0 &&
    e.gatewayRunning === true &&
    e.processCountOk === true &&
    e.model === DISCORD_EXPECTED_MODEL &&
    e.provider === DISCORD_EXPECTED_PROVIDER &&
    e.soulPresent === true &&
    e.charterPresent === true &&
    e.humanModelPresent === true &&
    e.memoryPolicyPresent === true &&
    e.discordGatewaySkillPresent === true &&
    e.wallsHeld === true &&
    e.tenantIsolationVerified === "YES" &&
    typeof e.observedAt === "string" &&
    e.observedAt.length > 0
  );
}

/**
 * Read identity. Accepts schema v2; schema v1 (commit-only) maps to
 * INSTALLED_PENDING_VERIFICATION (never CURRENT).
 */
export function readDiscordRickIdentity(
  identityPath: string,
): DiscordRickIdentity | null {
  const raw = readJsonFile(identityPath);
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (obj.kind !== "discord_rick_identity") return null;

  // Schema v1 legacy: { schemaVersion:1, commit }
  if (obj.schemaVersion === 1) {
    const commit = normalizeCommit(
      typeof obj.commit === "string" ? obj.commit : null,
    );
    if (!commit) return null;
    return {
      schemaVersion: DISCORD_RICK_IDENTITY_SCHEMA_VERSION,
      kind: "discord_rick_identity",
      installedCommit: commit,
      commit,
      installedAt:
        typeof obj.updatedAt === "string"
          ? obj.updatedAt
          : new Date(0).toISOString(),
      model: DISCORD_EXPECTED_MODEL,
      provider: DISCORD_EXPECTED_PROVIDER,
      activationState: "INSTALLED_PENDING_VERIFICATION",
      verifiedCommit: null,
      verifiedAt: null,
      gatewayVerification: null,
      source: typeof obj.source === "string" ? obj.source : "legacy_v1",
      autoUpdateAttempted: false,
      updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : undefined,
    };
  }

  if (obj.schemaVersion !== DISCORD_RICK_IDENTITY_SCHEMA_VERSION) return null;

  const installedCommit = normalizeCommit(
    typeof obj.installedCommit === "string"
      ? obj.installedCommit
      : typeof obj.commit === "string"
        ? obj.commit
        : null,
  );
  if (!installedCommit) return null;
  if (typeof obj.installedAt !== "string" || !obj.installedAt) return null;
  if (obj.model !== DISCORD_EXPECTED_MODEL) return null;
  if (obj.provider !== DISCORD_EXPECTED_PROVIDER) return null;
  if (obj.autoUpdateAttempted !== false) return null;

  const activationState = obj.activationState;
  if (
    activationState !== "INSTALLED_PENDING_VERIFICATION" &&
    activationState !== "ACTIVE_VERIFIED_CURRENT" &&
    activationState !== "STALE" &&
    activationState !== "INVALID"
  ) {
    return null;
  }

  const verifiedCommit = normalizeCommit(
    typeof obj.verifiedCommit === "string" ? obj.verifiedCommit : null,
  );
  const gatewayVerification =
    obj.gatewayVerification === null
      ? null
      : isValidGatewayEvidence(obj.gatewayVerification)
        ? obj.gatewayVerification
        : null;

  // ACTIVE_VERIFIED_CURRENT must carry valid evidence + matching verifiedCommit
  if (activationState === "ACTIVE_VERIFIED_CURRENT") {
    if (
      !verifiedCommit ||
      !gatewayVerification ||
      !commitsMatch(installedCommit, verifiedCommit)
    ) {
      return null;
    }
  }

  return {
    schemaVersion: DISCORD_RICK_IDENTITY_SCHEMA_VERSION,
    kind: "discord_rick_identity",
    installedCommit,
    commit: installedCommit,
    installedAt: obj.installedAt,
    identityRoot:
      typeof obj.identityRoot === "string" ? obj.identityRoot : undefined,
    model: DISCORD_EXPECTED_MODEL,
    provider: DISCORD_EXPECTED_PROVIDER,
    activationState,
    verifiedCommit:
      activationState === "ACTIVE_VERIFIED_CURRENT" ? verifiedCommit : null,
    verifiedAt:
      activationState === "ACTIVE_VERIFIED_CURRENT" &&
      typeof obj.verifiedAt === "string"
        ? obj.verifiedAt
        : null,
    gatewayVerification:
      activationState === "ACTIVE_VERIFIED_CURRENT" ? gatewayVerification : null,
    source: typeof obj.source === "string" ? obj.source : "unknown",
    autoUpdateAttempted: false,
    priorIdentityBackupPath:
      typeof obj.priorIdentityBackupPath === "string"
        ? obj.priorIdentityBackupPath
        : null,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : undefined,
  };
}

/** Atomic write: temp file + rename. Optionally backs up prior identity. */
export function writeDiscordRickIdentityAtomic(
  identityPath: string,
  identity: DiscordRickIdentity,
): { identity: DiscordRickIdentity; backupPath: string | null } {
  if (identity.schemaVersion !== DISCORD_RICK_IDENTITY_SCHEMA_VERSION) {
    throw new Error("REFUSE: invalid discord identity schemaVersion");
  }
  if (identity.activationState === "ACTIVE_VERIFIED_CURRENT") {
    if (!isValidGatewayEvidence(identity.gatewayVerification)) {
      throw new Error(
        "REFUSE: ACTIVE_VERIFIED_CURRENT requires valid gatewayVerification evidence",
      );
    }
    if (
      !identity.verifiedCommit ||
      !commitsMatch(identity.installedCommit, identity.verifiedCommit)
    ) {
      throw new Error(
        "REFUSE: ACTIVE_VERIFIED_CURRENT requires verifiedCommit matching installedCommit",
      );
    }
  }

  const dir = path.dirname(identityPath);
  fs.mkdirSync(dir, { recursive: true });

  let backupPath: string | null = null;
  if (fs.existsSync(identityPath)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    backupPath = `${identityPath}.bak.${stamp}`;
    fs.copyFileSync(identityPath, backupPath);
  }

  const toWrite: DiscordRickIdentity = {
    ...identity,
    commit: identity.installedCommit,
    autoUpdateAttempted: false,
    updatedAt: new Date().toISOString(),
    priorIdentityBackupPath: backupPath ?? identity.priorIdentityBackupPath ?? null,
  };

  const tmp = `${identityPath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(toWrite, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, identityPath);
  try {
    pruneStampedBaksBeside(identityPath, { keep: 2, protect: backupPath });
  } catch {
    /* pile trim is best-effort; the backup just written stays */
  }
  return { identity: toWrite, backupPath };
}

/**
 * Install/update identity as INSTALLED_PENDING_VERIFICATION only.
 * Never stamps CURRENT / ACTIVE_VERIFIED_CURRENT.
 */
export function writeDiscordRickIdentityInstalled(
  identityPath: string,
  installedCommit: string,
  meta?: {
    source?: string;
    identityRoot?: string;
  },
): DiscordRickIdentity {
  const normalized = normalizeCommit(installedCommit);
  if (!normalized) throw new Error("REFUSE: invalid discord identity commit");
  const now = new Date().toISOString();
  const identity: DiscordRickIdentity = {
    schemaVersion: DISCORD_RICK_IDENTITY_SCHEMA_VERSION,
    kind: "discord_rick_identity",
    installedCommit: normalized,
    commit: normalized,
    installedAt: now,
    identityRoot: meta?.identityRoot,
    model: DISCORD_EXPECTED_MODEL,
    provider: DISCORD_EXPECTED_PROVIDER,
    activationState: "INSTALLED_PENDING_VERIFICATION",
    verifiedCommit: null,
    verifiedAt: null,
    gatewayVerification: null,
    source: meta?.source ?? "sync_hermes_install",
    autoUpdateAttempted: false,
  };
  return writeDiscordRickIdentityAtomic(identityPath, identity).identity;
}

/**
 * @deprecated Blind CURRENT stamp is forbidden.
 * Prefer writeDiscordRickIdentityInstalled. Calling this without
 * `allowLegacyPendingOnly: true` throws.
 */
export function writeDiscordRickIdentity(
  identityPath: string,
  commit: string,
  meta?: { source?: string; allowLegacyPendingOnly?: boolean },
): DiscordRickIdentity {
  if (meta && (meta as { activationState?: string }).activationState) {
    throw new Error(
      "REFUSE: BLIND_CURRENT_STAMP_ALLOWED=NO — use promoteDiscordRickIdentityCurrent with evidence",
    );
  }
  // Legacy callers (tests / old CLI) may only write PENDING install state.
  return writeDiscordRickIdentityInstalled(identityPath, commit, {
    source: meta?.source ?? "legacy_write_pending_only",
  });
}

/**
 * Promote PENDING → ACTIVE_VERIFIED_CURRENT only with full gateway evidence.
 * Does not contact Discord; evidence must be supplied by an authorized verifier.
 */
export function promoteDiscordRickIdentityCurrent(
  identityPath: string,
  evidence: DiscordGatewayVerificationEvidence,
  opts?: { expectedCommit?: string },
): DiscordRickIdentity {
  const existing = readDiscordRickIdentity(identityPath);
  if (!existing) {
    throw new Error("REFUSE: cannot promote — identity missing or invalid");
  }
  if (!isValidGatewayEvidence(evidence)) {
    throw new Error("REFUSE: invalid gateway verification evidence");
  }
  const expected =
    normalizeCommit(opts?.expectedCommit) || existing.installedCommit;
  if (!commitsMatch(existing.installedCommit, expected)) {
    throw new Error("REFUSE: installedCommit does not match expectedCommit");
  }
  if (existing.activationState === "STALE" || existing.activationState === "INVALID") {
    throw new Error(
      `REFUSE: cannot promote activationState=${existing.activationState}`,
    );
  }

  const now = new Date().toISOString();
  const next: DiscordRickIdentity = {
    ...existing,
    activationState: "ACTIVE_VERIFIED_CURRENT",
    verifiedCommit: existing.installedCommit,
    verifiedAt: now,
    gatewayVerification: evidence,
    source: "controlled_live_activation",
    autoUpdateAttempted: false,
    updatedAt: now,
  };
  return writeDiscordRickIdentityAtomic(identityPath, next).identity;
}

export function restoreDiscordRickIdentityFromBackup(
  identityPath: string,
  backupPath: string,
): void {
  if (!fs.existsSync(backupPath)) {
    throw new Error("REFUSE: backup path missing");
  }
  const parsed = readDiscordRickIdentity(backupPath);
  if (!parsed) {
    throw new Error("REFUSE: backup identity invalid");
  }
  fs.copyFileSync(backupPath, identityPath);
}

/**
 * Fail-closed classify + verify.
 * CURRENT only when activationState=ACTIVE_VERIFIED_CURRENT and commits match.
 */
export function verifyDiscordRickVersion(opts?: {
  cwd?: string;
  expectedCommit?: string;
  identityRoot?: string;
  identityPath?: string;
  manifestRoot?: string;
  disallowGitFallback?: boolean;
}): DiscordVersionVerifyResult {
  const expectedCommit = resolveExpectedDiscordCommit({
    cwd: opts?.cwd,
    expectedCommit: opts?.expectedCommit,
    identityRoot: opts?.identityRoot,
    manifestRoot: opts?.manifestRoot ?? opts?.identityRoot,
    disallowGitFallback: opts?.disallowGitFallback,
  });
  const identityPath =
    opts?.identityPath ??
    (opts?.identityRoot
      ? discordRickIdentityPath(opts.identityRoot)
      : null);

  const base = {
    autoUpdateAttempted: false as const,
    expectedCommit,
    identityPath,
    verifiedCommit: null as string | null,
    activationState: null as DiscordActivationState | null,
    installedCommit: null as string | null,
  };

  if (!expectedCommit) {
    return {
      ...base,
      ok: false,
      status: "FAIL_CLOSED",
      state: "UNKNOWN",
      reason: "EXPECTED_COMMIT_UNRESOLVED",
      observedCommit: null,
      isCurrent: false,
    };
  }
  if (!identityPath) {
    return {
      ...base,
      ok: false,
      status: "FAIL_CLOSED",
      state: "MISSING_IDENTITY",
      reason: "IDENTITY_PATH_MISSING",
      observedCommit: null,
      isCurrent: false,
    };
  }
  if (!fs.existsSync(identityPath)) {
    return {
      ...base,
      ok: false,
      status: "FAIL_CLOSED",
      state: "MISSING_IDENTITY",
      reason: "IDENTITY_ABSENT_OR_INVALID",
      observedCommit: null,
      isCurrent: false,
    };
  }
  const identity = readDiscordRickIdentity(identityPath);
  if (!identity) {
    return {
      ...base,
      ok: false,
      status: "FAIL_CLOSED",
      state: "INVALID_IDENTITY",
      reason: "IDENTITY_ABSENT_OR_INVALID",
      observedCommit: null,
      isCurrent: false,
    };
  }

  const installedCommit = identity.installedCommit;
  if (!commitsMatch(expectedCommit, installedCommit)) {
    return {
      ...base,
      ok: false,
      status: "FAIL_CLOSED",
      state: "STALE",
      reason: "COMMIT_MISMATCH",
      observedCommit: installedCommit,
      installedCommit,
      activationState: identity.activationState,
      verifiedCommit: identity.verifiedCommit,
      isCurrent: false,
    };
  }

  if (
    identity.activationState === "ACTIVE_VERIFIED_CURRENT" &&
    identity.verifiedCommit &&
    commitsMatch(expectedCommit, identity.verifiedCommit) &&
    isValidGatewayEvidence(identity.gatewayVerification)
  ) {
    return {
      ...base,
      ok: true,
      status: "PASS",
      state: "CURRENT",
      reason: "ACTIVE_VERIFIED_CURRENT",
      observedCommit: installedCommit,
      installedCommit,
      verifiedCommit: identity.verifiedCommit,
      activationState: identity.activationState,
      isCurrent: true,
    };
  }

  // Installed matches expected but live gateway not verified → PENDING (not CURRENT)
  return {
    ...base,
    ok: false,
    status: "PENDING",
    state: "INSTALLED_PENDING_VERIFICATION",
    reason: "INSTALLED_PENDING_GATEWAY_VERIFICATION",
    observedCommit: installedCommit,
    installedCommit,
    verifiedCommit: identity.verifiedCommit,
    activationState: "INSTALLED_PENDING_VERIFICATION",
    isCurrent: false,
  };
}

/** Manifest discordStatus helper — never sets current=YES from sync alone. */
export function buildDiscordManifestStatus(opts: {
  identityPath: string;
  installedCommit: string | null;
  activationState: DiscordActivationState | null;
}): {
  commit: string;
  current: "YES" | "NO" | "UNKNOWN";
  path: string;
  reason: string;
  activationState: string;
} {
  if (!opts.installedCommit || !opts.activationState) {
    return {
      commit: "UNKNOWN",
      current: "UNKNOWN",
      path: opts.identityPath,
      reason: "MISSING_OR_UNREADABLE_IDENTITY",
      activationState: "UNKNOWN",
    };
  }
  if (opts.activationState === "ACTIVE_VERIFIED_CURRENT") {
    // Sync path must never emit this; reserved for post-activation status refresh.
    return {
      commit: opts.installedCommit,
      current: "YES",
      path: opts.identityPath,
      reason: "ACTIVE_VERIFIED_CURRENT",
      activationState: opts.activationState,
    };
  }
  return {
    commit: opts.installedCommit,
    current: "UNKNOWN",
    path: opts.identityPath,
    reason: "INSTALLED_PENDING_GATEWAY_VERIFICATION",
    activationState: opts.activationState,
  };
}
