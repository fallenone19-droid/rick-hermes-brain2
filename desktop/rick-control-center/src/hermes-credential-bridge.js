/**
 * Secure Hermes → Control Center credential bridge (Electron main process only).
 *
 * Source of truth: %LOCALAPPDATA%\hermes\.env → OLLAMA_API_KEY
 * Inheritance: Windows child-process env + WSLENV (never bash -lc / argv / logs).
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const CREDENTIAL_VAR = "OLLAMA_API_KEY";
/** Win32 → WSL only; plain secret value (no path translation). */
const WSLENV_ENTRY = `${CREDENTIAL_VAR}/u`;

/**
 * @param {{ hermesEnvPath?: string, localAppData?: string|null }} [opts]
 * @returns {string|null}
 */
function resolveHermesEnvPath(opts = {}) {
  if (opts.hermesEnvPath) return path.resolve(opts.hermesEnvPath);
  const localAppData =
    opts.localAppData !== undefined
      ? opts.localAppData
      : process.env.LOCALAPPDATA || null;
  if (!localAppData || !String(localAppData).trim()) return null;
  return path.join(String(localAppData), "hermes", ".env");
}

/**
 * Parse ONLY OLLAMA_API_KEY from .env text. Never returns other keys.
 * @param {string} text
 * @returns {{ state: "PRESENT"|"MISSING", key: string|null }}
 */
function parseOllamaApiKeyFromEnvText(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const keyName = trimmed.slice(0, eq).trim();
    if (keyName !== CREDENTIAL_VAR) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    if (!value) {
      return { state: "MISSING", key: null };
    }
    return { state: "PRESENT", key: value };
  }
  return { state: "MISSING", key: null };
}

/**
 * Read Hermes .env for OLLAMA_API_KEY. Fail-closed; never throws for missing file.
 * @param {{ hermesEnvPath?: string, localAppData?: string|null }} [opts]
 * @returns {{ state: "PRESENT"|"MISSING"|"FILE_MISSING"|"UNREADABLE", key: string|null, hermesEnvPath: string|null }}
 */
function readHermesOllamaCredential(opts = {}) {
  const hermesEnvPath = resolveHermesEnvPath(opts);
  if (!hermesEnvPath) {
    return { state: "FILE_MISSING", key: null, hermesEnvPath: null };
  }
  try {
    if (!fs.existsSync(hermesEnvPath)) {
      return { state: "FILE_MISSING", key: null, hermesEnvPath };
    }
    const text = fs.readFileSync(hermesEnvPath, "utf8");
    const parsed = parseOllamaApiKeyFromEnvText(text);
    return { state: parsed.state, key: parsed.key, hermesEnvPath };
  } catch {
    return { state: "UNREADABLE", key: null, hermesEnvPath };
  }
}

/**
 * Diagnostics-safe metadata — never includes the secret.
 * @param {{ state: string, hermesEnvPath?: string|null }} result
 */
function credentialBridgeDiagnostics(result) {
  return {
    hermesCredentialState: result.state,
    hermesEnvPath: result.hermesEnvPath || null,
    sourceOfTruth: "%LOCALAPPDATA%\\hermes\\.env",
    credentialVar: CREDENTIAL_VAR,
    wslEnvEntryWhenPresent: WSLENV_ENTRY,
  };
}

/**
 * Preserve existing WSLENV entries; append OLLAMA_API_KEY/u if missing.
 * @param {string|undefined|null} existingWslEnv
 * @param {string} [entry]
 */
function mergeWslEnv(existingWslEnv, entry = WSLENV_ENTRY) {
  const parts = String(existingWslEnv || "")
    .split(":")
    .map((s) => s.trim())
    .filter(Boolean);
  const already = parts.some(
    (p) => p === CREDENTIAL_VAR || p.startsWith(`${CREDENTIAL_VAR}/`),
  );
  if (!already) parts.push(entry);
  return parts.join(":");
}

/** True when every prior WSLENV entry remains after merge. */
function wslEnvEntriesPreserved(priorWslEnv, mergedWslEnv) {
  const priorParts = String(priorWslEnv || "")
    .split(":")
    .map((s) => s.trim())
    .filter(Boolean);
  const mergedParts = new Set(
    String(mergedWslEnv || "")
      .split(":")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  return priorParts.every((p) => mergedParts.has(p));
}

/**
 * Build spawn `env` for wsl.exe so Linux Node inherits OLLAMA_API_KEY via WSLENV.
 * Secret is placed only in the env object — never in argv / bash -lc text.
 *
 * @param {{
 *   baseEnv?: NodeJS.ProcessEnv,
 *   credential?: ReturnType<typeof readHermesOllamaCredential>,
 *   hermesEnvPath?: string,
 *   localAppData?: string|null,
 * }} [opts]
 */
function buildWslBackendChildEnv(opts = {}) {
  const base = { ...(opts.baseEnv || process.env) };
  const priorWslEnv = base.WSLENV;
  const cred =
    opts.credential ||
    readHermesOllamaCredential({
      hermesEnvPath: opts.hermesEnvPath,
      localAppData: opts.localAppData,
    });
  const diagnostics = credentialBridgeDiagnostics(cred);

  if (cred.state === "PRESENT" && cred.key) {
    const env = { ...base };
    env[CREDENTIAL_VAR] = cred.key;
    env.WSLENV = mergeWslEnv(priorWslEnv, WSLENV_ENTRY);
    return {
      env,
      credentialState: "PRESENT",
      ollamaInherited: true,
      wslEnvPreserved: wslEnvEntriesPreserved(priorWslEnv, env.WSLENV),
      priorWslEnv: priorWslEnv || "",
      mergedWslEnv: env.WSLENV,
      diagnostics: diagnostics,
    };
  }

  // Fail-closed: do not inject OLLAMA_API_KEY; leave WSLENV unchanged.
  const env = { ...base };
  return {
    env,
    credentialState: cred.state,
    ollamaInherited: false,
    wslEnvPreserved: true,
    priorWslEnv: priorWslEnv || "",
    mergedWslEnv: priorWslEnv || "",
    diagnostics,
  };
}

/**
 * Assert a string (command / log / diagnostic) does not contain the secret.
 * Used by tests and launch self-checks. Never logs the secret.
 */
function commandTextContainsSecret(commandText, secret) {
  if (!secret) return false;
  return String(commandText ?? "").includes(String(secret));
}

module.exports = {
  CREDENTIAL_VAR,
  WSLENV_ENTRY,
  resolveHermesEnvPath,
  parseOllamaApiKeyFromEnvText,
  readHermesOllamaCredential,
  credentialBridgeDiagnostics,
  mergeWslEnv,
  wslEnvEntriesPreserved,
  buildWslBackendChildEnv,
  commandTextContainsSecret,
};
