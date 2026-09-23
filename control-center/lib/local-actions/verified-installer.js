/**
 * Verified installer artifact registry — only the approved build action writes.
 * Copy action may only read from this registry (no arbitrary file copy).
 */

import fs from "node:fs";
import path from "node:path";
import { dataDir } from "../env.js";

export const VERIFIED_INSTALLER_FILENAME = "verified-installer-registry.json";

function registryPath(opts = {}) {
  if (opts.registryFile) return opts.registryFile;
  return path.join(dataDir(), VERIFIED_INSTALLER_FILENAME);
}

/**
 * @returns {{
 *   installerPath: string,
 *   sha256: string,
 *   sourceCommit: string,
 *   payloadHash: string|null,
 *   packagedValid: "PASS",
 *   builtAt: string,
 * } | null}
 */
export function readVerifiedInstaller(opts = {}) {
  const file = registryPath(opts);
  if (!fs.existsSync(file)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    if (
      !raw ||
      raw.packagedValid !== "PASS" ||
      typeof raw.installerPath !== "string" ||
      typeof raw.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/i.test(raw.sha256)
    ) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
}

/**
 * @param {object} record
 */
export function writeVerifiedInstaller(record, opts = {}) {
  if (!record || record.packagedValid !== "PASS") {
    throw new Error("REFUSED: only PASS packaged installers may be registered");
  }
  if (!record.installerPath || !record.sha256) {
    throw new Error("REFUSED: installerPath and sha256 required");
  }
  const file = registryPath(opts);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const out = {
    installerPath: String(record.installerPath),
    sha256: String(record.sha256).toLowerCase(),
    sourceCommit: String(record.sourceCommit || ""),
    payloadHash: record.payloadHash ? String(record.payloadHash) : null,
    packagedValid: "PASS",
    builtAt: record.builtAt || new Date().toISOString(),
    evidenceId: record.evidenceId || null,
  };
  fs.writeFileSync(file, JSON.stringify(out, null, 2), "utf8");
  return out;
}

export function clearVerifiedInstallerForTests(opts = {}) {
  const file = registryPath(opts);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}
