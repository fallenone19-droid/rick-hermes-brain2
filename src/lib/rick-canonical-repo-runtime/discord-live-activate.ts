/**
 * Discord live activation promotion helpers (testable mirror of Windows PS tool).
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR
 *
 * Does NOT invoke Hermes or Discord. Used by smoke tests + contract docs.
 * Windows runtime uses scripts/rick-discord-live-activate.ps1.
 */
import fs from "node:fs";
import path from "node:path";
import { pruneStampedBaksBeside } from "../../../scripts/rick-bak-cleanup.mjs";
import {
  DISCORD_EXPECTED_MODEL,
  DISCORD_EXPECTED_PROVIDER,
  DISCORD_RICK_IDENTITY_SCHEMA_VERSION,
  promoteDiscordRickIdentityCurrent,
  readDiscordRickIdentity,
  writeDiscordRickIdentityAtomic,
  type DiscordGatewayVerificationEvidence,
  type DiscordRickIdentity,
  buildDiscordManifestStatus,
} from "./discord-version-verify";
import {
  RUNTIME_SYNC_MANIFEST_FILENAME,
  type RuntimeSyncManifestV2,
} from "./runtime-sync-manifest";

export const DISCORD_LIVE_ACTIVATION_EVIDENCE_SCHEMA =
  "discord_live_activation_evidence_v1" as const;
export const DISCORD_LIVE_ACTIVATION_TOOL = "rick-discord-live-activate.ps1";
export const EXPECTED_GATEWAY_INSTANCE_COUNT = 1;

export type DiscordLiveActivationEvidenceV1 = DiscordGatewayVerificationEvidence & {
  schemaVersion: 1;
  kind: typeof DISCORD_LIVE_ACTIVATION_EVIDENCE_SCHEMA;
  expectedCommit: string;
  installedCommit: string;
  gatewayRestartSucceeded: true;
  gatewayInstanceCount: number;
  duplicateGatewayDetected: false;
  businessOperationsGate: "CLOSED";
  liveAuthorityDecisionD: "NOT_AUTHORIZED";
  multiAgentSystemCompletionStarted: "NO";
  secretFree: true;
};

export type PrecheckFailureReason =
  | "MISSING_MANIFEST"
  | "MALFORMED_MANIFEST"
  | "MISSING_IDENTITY"
  | "MALFORMED_IDENTITY"
  | "COMMIT_MISMATCH"
  | "IDENTITY_NOT_PENDING"
  | "MODEL_MISMATCH"
  | "PROVIDER_MISMATCH"
  | "MISSING_REQUIRED_RICK_FILE"
  | "TENANT_ISOLATION_NOT_VERIFIED"
  | "BOG_NOT_CLOSED"
  | "DECISION_D_UNEXPECTED"
  | "MULTI_AGENT_UNEXPECTED"
  | "GATEWAY_RESTART_FAILURE"
  | "GATEWAY_HEALTH_FAILURE"
  | "DUPLICATE_GATEWAY_DETECTED"
  | "AMBIGUOUS_GATEWAY_STATE"
  | "EVIDENCE_MISSING"
  | "MALFORMED_EVIDENCE"
  | "EVIDENCE_COMMIT_MISMATCH"
  | "BLIND_PROMOTION_REJECTED"
  | "MANIFEST_UPDATE_FAILURE"
  | "PARTIAL_PROMOTION_DETECTED";

function readJson(p: string): unknown | null {
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath: string, obj: unknown): string | null {
  const stamp = new Date().toISOString().replace(/[:.]/g, "");
  const tmp = `${filePath}.tmp.${process.pid}.${stamp}`;
  let bak: string | null = null;
  if (fs.existsSync(filePath)) {
    bak = `${filePath}.bak.${stamp}`;
    fs.copyFileSync(filePath, bak);
  }
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, filePath);
  try {
    pruneStampedBaksBeside(filePath, { keep: 2, protect: bak });
  } catch {
    /* pile trim is best-effort; the backup just written stays */
  }
  return bak;
}

export function isValidLiveActivationEvidence(
  raw: unknown,
): raw is DiscordLiveActivationEvidenceV1 {
  if (!raw || typeof raw !== "object") return false;
  const e = raw as Record<string, unknown>;
  if (e.schemaVersion !== 1) return false;
  if (e.kind !== DISCORD_LIVE_ACTIVATION_EVIDENCE_SCHEMA) return false;
  if (e.method !== "hermes_gateway_status_v1") return false;
  if (e.gatewayRunning !== true || e.processCountOk !== true) return false;
  if (e.gatewayRestartSucceeded !== true) return false;
  if (e.duplicateGatewayDetected !== false) return false;
  if (e.gatewayInstanceCount !== EXPECTED_GATEWAY_INSTANCE_COUNT) return false;
  if (e.model !== DISCORD_EXPECTED_MODEL) return false;
  if (e.provider !== DISCORD_EXPECTED_PROVIDER) return false;
  for (const k of [
    "soulPresent",
    "charterPresent",
    "humanModelPresent",
    "memoryPolicyPresent",
    "discordGatewaySkillPresent",
    "wallsHeld",
  ] as const) {
    if (e[k] !== true) return false;
  }
  if (e.tenantIsolationVerified !== "YES") return false;
  if (e.businessOperationsGate !== "CLOSED") return false;
  if (e.liveAuthorityDecisionD !== "NOT_AUTHORIZED") return false;
  if (e.multiAgentSystemCompletionStarted !== "NO") return false;
  if (typeof e.observedAt !== "string" || !e.observedAt) return false;
  if (typeof e.expectedCommit !== "string" || typeof e.installedCommit !== "string")
    return false;
  if (e.secretFree !== true) return false;
  // secret markers must not appear
  const blob = JSON.stringify(e);
  if (/DISCORD_BOT_TOKEN|API_KEY|Bearer\s+\w{8,}/i.test(blob)) return false;
  return true;
}

export type LiveActivationPrecheckInput = {
  hermesHome: string;
  expectedCommit: string;
  requiredFiles?: string[];
};

export function precheckLiveActivationFixtures(
  input: LiveActivationPrecheckInput,
): { ok: true } | { ok: false; reason: PrecheckFailureReason; detail?: string } {
  const manifestPath = path.join(input.hermesHome, RUNTIME_SYNC_MANIFEST_FILENAME);
  if (!fs.existsSync(manifestPath)) return { ok: false, reason: "MISSING_MANIFEST" };
  const manifest = readJson(manifestPath) as Record<string, unknown> | null;
  if (!manifest || manifest.schemaVersion !== 2)
    return { ok: false, reason: "MALFORMED_MANIFEST" };

  const idPath = path.join(input.hermesHome, "DISCORD_RICK_IDENTITY.json");
  if (!fs.existsSync(idPath)) return { ok: false, reason: "MISSING_IDENTITY" };
  const rawId = readJson(idPath) as Record<string, unknown> | null;
  if (!rawId || rawId.kind !== "discord_rick_identity") {
    return { ok: false, reason: "MALFORMED_IDENTITY" };
  }
  if (rawId.model !== DISCORD_EXPECTED_MODEL)
    return { ok: false, reason: "MODEL_MISMATCH" };
  if (rawId.provider !== DISCORD_EXPECTED_PROVIDER)
    return { ok: false, reason: "PROVIDER_MISMATCH" };
  if (rawId.activationState !== "INSTALLED_PENDING_VERIFICATION")
    return { ok: false, reason: "IDENTITY_NOT_PENDING" };

  const identity = readDiscordRickIdentity(idPath);
  if (!identity) return { ok: false, reason: "MALFORMED_IDENTITY" };
  if (
    identity.installedCommit.toLowerCase().slice(0, 7) !==
    input.expectedCommit.toLowerCase().slice(0, 7)
  ) {
    return { ok: false, reason: "COMMIT_MISMATCH" };
  }

  const files =
    input.requiredFiles ??
    [
      "SOUL.md",
      "CHARTER.md",
      "HUMAN-MODEL.md",
      "MEMORY-POLICY.md",
      path.join("skills", "discord-gateway", "SKILL.md"),
    ];
  for (const rel of files) {
    if (!fs.existsSync(path.join(input.hermesHome, rel))) {
      return { ok: false, reason: "MISSING_REQUIRED_RICK_FILE", detail: rel };
    }
  }

  const cert = manifest.tenantIsolationCertification as
    | Record<string, unknown>
    | undefined;
  if (
    !cert ||
    cert.tenantIsolationVerified !== "YES" ||
    cert.acceptStatus !== "APPROVED" ||
    cert.finalAcceptance !== "ISSUED"
  ) {
    return { ok: false, reason: "TENANT_ISOLATION_NOT_VERIFIED" };
  }
  const walls = (cert.walls || manifest.walls) as Record<string, unknown> | undefined;
  if (!walls) return { ok: false, reason: "BOG_NOT_CLOSED" };
  if (walls.BUSINESS_OPERATIONS_GATE !== "CLOSED")
    return { ok: false, reason: "BOG_NOT_CLOSED" };
  if (walls.LIVE_AUTHORITY_DECISION_D !== "NOT_AUTHORIZED")
    return { ok: false, reason: "DECISION_D_UNEXPECTED" };
  if (walls.MULTI_AGENT_SYSTEM_COMPLETION_STARTED !== "NO")
    return { ok: false, reason: "MULTI_AGENT_UNEXPECTED" };

  return { ok: true };
}

export function evaluateGatewayInstanceCount(count: number): {
  ok: boolean;
  reason?: PrecheckFailureReason;
} {
  if (count > EXPECTED_GATEWAY_INSTANCE_COUNT)
    return { ok: false, reason: "DUPLICATE_GATEWAY_DETECTED" };
  if (count !== EXPECTED_GATEWAY_INSTANCE_COUNT)
    return { ok: false, reason: "AMBIGUOUS_GATEWAY_STATE" };
  return { ok: true };
}

/**
 * Evidence-backed identity promote + dual manifest refresh with rollback.
 */
export function applyLiveActivationPromotion(opts: {
  hermesHome: string;
  windowsRuntime?: string;
  evidence: unknown;
  markerPath?: string;
}):
  | {
      ok: true;
      identity: DiscordRickIdentity;
      manifestDiscordCurrent: "YES";
    }
  | { ok: false; reason: PrecheckFailureReason; detail?: string } {
  const markerPath =
    opts.markerPath ??
    path.join(opts.hermesHome, "rick-activation", "DISCORD_LIVE_ACTIVATION_MARKER.json");

  if (fs.existsSync(markerPath)) {
    const mk = readJson(markerPath) as {
      state?: string;
      phase?: string;
      expectedCommit?: string;
    } | null;
    if (mk?.state === "PARTIAL_PROMOTION") {
      const id = readDiscordRickIdentity(path.join(opts.hermesHome, "DISCORD_RICK_IDENTITY.json"));
      const pendingClean =
        id?.activationState === "INSTALLED_PENDING_VERIFICATION" &&
        !id.verifiedCommit;
      const phase = mk.phase || "";
      const markerCommit = (mk.expectedCommit || "").toLowerCase();
      const installed = (id?.installedCommit || "").toLowerCase();
      const staleCommit = Boolean(markerCommit && installed && markerCommit !== installed);
      if (pendingClean && (phase === "BEGIN" || staleCommit)) {
        fs.unlinkSync(markerPath);
      } else {
        return { ok: false, reason: "PARTIAL_PROMOTION_DETECTED" };
      }
    }
  }

  if (!isValidLiveActivationEvidence(opts.evidence)) {
    // distinguish missing vs malformed vs blind
    if (!opts.evidence) return { ok: false, reason: "EVIDENCE_MISSING" };
    if (typeof opts.evidence === "object") {
      const e = opts.evidence as Record<string, unknown>;
      if (e.blindCurrent === true || e.assertCurrent === true) {
        return { ok: false, reason: "BLIND_PROMOTION_REJECTED" };
      }
      if (
        typeof e.expectedCommit === "string" &&
        typeof e.installedCommit === "string" &&
        e.expectedCommit.toLowerCase().slice(0, 7) !==
          e.installedCommit.toLowerCase().slice(0, 7)
      ) {
        return { ok: false, reason: "EVIDENCE_COMMIT_MISMATCH" };
      }
    }
    return { ok: false, reason: "MALFORMED_EVIDENCE" };
  }

  const evidence = opts.evidence;
  const idPath = path.join(opts.hermesHome, "DISCORD_RICK_IDENTITY.json");
  const existing = readDiscordRickIdentity(idPath);
  if (!existing || existing.activationState !== "INSTALLED_PENDING_VERIFICATION") {
    return { ok: false, reason: "IDENTITY_NOT_PENDING" };
  }

  fs.mkdirSync(path.dirname(markerPath), { recursive: true });
  writeJsonAtomic(markerPath, {
    state: "PARTIAL_PROMOTION",
    phase: "BEGIN",
    expectedCommit: evidence.expectedCommit,
  });

  let identity: DiscordRickIdentity;
  try {
    const gw: DiscordGatewayVerificationEvidence = {
      method: evidence.method,
      gatewayRunning: true,
      processCountOk: true,
      model: DISCORD_EXPECTED_MODEL,
      provider: DISCORD_EXPECTED_PROVIDER,
      soulPresent: true,
      charterPresent: true,
      humanModelPresent: true,
      memoryPolicyPresent: true,
      discordGatewaySkillPresent: true,
      wallsHeld: true,
      tenantIsolationVerified: "YES",
      observedAt: evidence.observedAt,
    };
    identity = promoteDiscordRickIdentityCurrent(idPath, gw, {
      expectedCommit: evidence.expectedCommit,
    });
  } catch (e) {
    writeJsonAtomic(markerPath, {
      state: "PARTIAL_PROMOTION",
      phase: "IDENTITY_FAILED",
    });
    return {
      ok: false,
      reason: "MALFORMED_EVIDENCE",
      detail: e instanceof Error ? e.message : String(e),
    };
  }

  writeJsonAtomic(markerPath, {
    state: "PARTIAL_PROMOTION",
    phase: "IDENTITY_PROMOTED",
  });

  const manPath = path.join(opts.hermesHome, RUNTIME_SYNC_MANIFEST_FILENAME);
  const man = readJson(manPath) as RuntimeSyncManifestV2 | null;
  if (!man || man.schemaVersion !== 2) {
    // rollback identity by rewriting PENDING
    const pending: DiscordRickIdentity = {
      ...existing,
      schemaVersion: DISCORD_RICK_IDENTITY_SCHEMA_VERSION,
      activationState: "INSTALLED_PENDING_VERIFICATION",
      verifiedCommit: null,
      verifiedAt: null,
      gatewayVerification: null,
      source: "rollback_after_manifest_failure",
      autoUpdateAttempted: false,
    };
    writeDiscordRickIdentityAtomic(idPath, pending);
    writeJsonAtomic(markerPath, {
      state: "PARTIAL_PROMOTION",
      phase: "MANIFEST_FAILED_IDENTITY_ROLLED_BACK",
    });
    return { ok: false, reason: "MANIFEST_UPDATE_FAILURE" };
  }

  const discordStatus = buildDiscordManifestStatus({
    identityPath: idPath,
    installedCommit: identity.installedCommit,
    activationState: "ACTIVE_VERIFIED_CURRENT",
  });
  man.discordStatus = {
    ...discordStatus,
    current: "YES",
    reason: "ACTIVE_VERIFIED_CURRENT",
    activationState: "ACTIVE_VERIFIED_CURRENT",
  };
  man.syncedAt = evidence.observedAt;

  try {
    writeJsonAtomic(manPath, man);
    if (opts.windowsRuntime) {
      const deskMan = path.join(
        opts.windowsRuntime,
        RUNTIME_SYNC_MANIFEST_FILENAME,
      );
      fs.mkdirSync(opts.windowsRuntime, { recursive: true });
      writeJsonAtomic(deskMan, man);
    }
  } catch (e) {
    const pending: DiscordRickIdentity = {
      ...existing,
      schemaVersion: DISCORD_RICK_IDENTITY_SCHEMA_VERSION,
      activationState: "INSTALLED_PENDING_VERIFICATION",
      verifiedCommit: null,
      verifiedAt: null,
      gatewayVerification: null,
      source: "rollback_after_manifest_failure",
      autoUpdateAttempted: false,
    };
    writeDiscordRickIdentityAtomic(idPath, pending);
    writeJsonAtomic(markerPath, {
      state: "PARTIAL_PROMOTION",
      phase: "MANIFEST_FAILED_IDENTITY_ROLLED_BACK",
    });
    return {
      ok: false,
      reason: "MANIFEST_UPDATE_FAILURE",
      detail: e instanceof Error ? e.message : String(e),
    };
  }

  writeJsonAtomic(markerPath, {
    state: "COMPLETE",
    phase: "DONE",
    verifiedCommit: identity.verifiedCommit,
  });

  return {
    ok: true,
    identity,
    manifestDiscordCurrent: "YES",
  };
}
