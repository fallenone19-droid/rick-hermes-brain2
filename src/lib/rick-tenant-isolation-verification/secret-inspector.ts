/**
 * Credential / secret inspection — METADATA ONLY.
 * Never reads, logs, hashes, fingerprints, or serializes secret values.
 */
import fs from "node:fs";
import path from "node:path";
import type { SecretMetadata, SharedComponentClass } from "./types";
import { buildEvidence } from "./evidence";

/** Env var NAMES that may indicate credential configuration — never read values. */
export const SECRET_ENV_NAME_MARKERS = [
  "OPENAI_API_KEY",
  "CURSOR_API_KEY",
  "CURSOR_AUTH_TOKEN",
  "ANTHROPIC_API_KEY",
  "BRAVE_API_KEY",
] as const;

/**
 * Metadata-only secret architecture classification.
 * Uses process.env key presence via Object.prototype.hasOwnProperty / `in` —
 * does NOT read or return values.
 */
export function inspectSecretArchitectureMetadata(
  env: NodeJS.ProcessEnv = process.env,
): {
  metadata: SecretMetadata[];
  reportSafe: Record<string, unknown>;
  evidenceSummary: string;
} {
  const metadata: SecretMetadata[] = [];
  const presentNames: string[] = [];

  for (const name of SECRET_ENV_NAME_MARKERS) {
    // Presence check without materializing the value into our structures.
    const present = Object.prototype.hasOwnProperty.call(env, name) && env[name] !== undefined && env[name] !== "";
    if (present) presentNames.push(name);
    metadata.push({
      present,
      configured: present,
      architectureClass: "SHARED_UNSCOPED" as SharedComponentClass,
      providerOrType: name.replace(/_API_KEY$|_AUTH_TOKEN$/i, ""),
      sourceClass: "process.env.name_presence",
      secretValueIncluded: false,
    });
  }

  // Path existence for secret dirs — never read file contents.
  const secretDir = path.join(process.cwd(), ".hermes", "secrets");
  let secretDirExists = false;
  try {
    secretDirExists = fs.existsSync(secretDir);
  } catch {
    secretDirExists = false;
  }

  const reportSafe = {
    envMarkerNamesChecked: [...SECRET_ENV_NAME_MARKERS],
    envMarkersPresentCount: presentNames.length,
    // Deliberately omit which markers are present in some contexts? Spec allows
    // present/absent and provider/type when non-secret — names are non-secret.
    envMarkersPresent: presentNames,
    secretDirExists,
    secretValueIncluded: false as const,
    architectureClass: "SHARED_UNSCOPED" as const,
    note: "METADATA_ONLY — no token/key values/prefixes/hashes/lengths",
  };

  return {
    metadata,
    reportSafe,
    evidenceSummary: `secret metadata: markersPresent=${presentNames.length} secretDirExists=${secretDirExists}`,
  };
}

/**
 * If a caller would need to read a secret value to classify — refuse.
 */
export function refuseUnsafeSecretValueInspection(): {
  status: "EXTERNAL_VERIFICATION_REQUIRED";
  secretValueIncluded: false;
} {
  return {
    status: "EXTERNAL_VERIFICATION_REQUIRED",
    secretValueIncluded: false,
  };
}

export function secretReportContainsMaterial(report: unknown): boolean {
  const s = JSON.stringify(report ?? {});
  // Obvious secret material patterns — fail if present.
  if (/(sk-[A-Za-z0-9]{10,}|ghp_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._\-]+)/.test(s)) {
    return true;
  }
  // Long hex blobs that look like hashed secrets in report fields named suspiciously
  if (/"secret(Value|Hash|Fingerprint|Prefix)"\s*:/.test(s)) return true;
  return false;
}

export function buildSecretInspectionEvidence() {
  const { evidenceSummary, reportSafe } = inspectSecretArchitectureMetadata();
  return buildEvidence({
    dimension: "SECRET_CREDENTIAL",
    source: "METADATA_ONLY",
    summary: evidenceSummary,
    details: reportSafe,
  });
}
