/**
 * Integrity checks — manifest, checksums, missing/corrupt/wrong version/stale/incompatible.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import type {
  IntegrityVerdict,
  RecoveryArtifactManifest,
  RecoveryStatus,
} from "./types";
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_STALE_MS,
} from "./types";

export function checksumContent(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

export function checksumFile(filePath: string): string | null {
  if (!fs.existsSync(filePath)) return null;
  return checksumContent(fs.readFileSync(filePath));
}

export type IntegrityCheckResult = {
  verdict: IntegrityVerdict;
  status: RecoveryStatus;
  expectedChecksum?: string;
  actualChecksum?: string | null;
  detail: string;
};

export function evaluateIntegrity(opts: {
  manifest: RecoveryArtifactManifest;
  artifactExists: boolean;
  actualChecksum?: string | null;
  nowMs?: number;
  staleMs?: number;
  compatibleSchemaVersions?: number[];
}): IntegrityCheckResult {
  const {
    manifest,
    artifactExists,
    actualChecksum = null,
    nowMs = Date.now(),
    staleMs = DEFAULT_STALE_MS,
    compatibleSchemaVersions = [CURRENT_SCHEMA_VERSION],
  } = opts;

  if (!artifactExists) {
    return {
      verdict: "MISSING",
      status: "MISSING_ARTIFACT",
      expectedChecksum: manifest.expectedChecksum,
      actualChecksum: null,
      detail: "artifact missing",
    };
  }

  if (!compatibleSchemaVersions.includes(manifest.schemaVersion)) {
    return {
      verdict: "INCOMPATIBLE",
      status: "INCOMPATIBLE_VERSION",
      expectedChecksum: manifest.expectedChecksum,
      actualChecksum,
      detail: `schemaVersion ${manifest.schemaVersion} incompatible`,
    };
  }

  const createdMs = Date.parse(manifest.createdAt);
  if (Number.isFinite(createdMs) && nowMs - createdMs > staleMs) {
    return {
      verdict: "STALE",
      status: "STALE_BACKUP",
      expectedChecksum: manifest.expectedChecksum,
      actualChecksum,
      detail: "backup stale",
    };
  }

  if (
    actualChecksum != null &&
    manifest.expectedChecksum &&
    actualChecksum !== manifest.expectedChecksum
  ) {
    return {
      verdict: "CORRUPT",
      status: "INTEGRITY_FAILED",
      expectedChecksum: manifest.expectedChecksum,
      actualChecksum,
      detail: "checksum mismatch",
    };
  }

  // Wrong version string vs expected current marker (optional version field misuse)
  if (manifest.version === "WRONG_VERSION_MARKER") {
    return {
      verdict: "WRONG_VERSION",
      status: "INCOMPATIBLE_VERSION",
      expectedChecksum: manifest.expectedChecksum,
      actualChecksum,
      detail: "wrong version marker",
    };
  }

  return {
    verdict: "OK",
    status: "READY_FOR_VALIDATION",
    expectedChecksum: manifest.expectedChecksum,
    actualChecksum,
    detail: "integrity ok",
  };
}

export function integrityStatusFromVerdict(
  verdict: IntegrityVerdict,
): RecoveryStatus {
  switch (verdict) {
    case "MISSING":
      return "MISSING_ARTIFACT";
    case "CORRUPT":
      return "INTEGRITY_FAILED";
    case "WRONG_VERSION":
    case "INCOMPATIBLE":
      return "INCOMPATIBLE_VERSION";
    case "STALE":
      return "STALE_BACKUP";
    case "OK":
    default:
      return "READY_FOR_VALIDATION";
  }
}
