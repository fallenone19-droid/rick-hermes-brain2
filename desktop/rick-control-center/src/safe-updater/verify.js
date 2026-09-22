/**
 * Fail-closed release verification: identity, channel, version, SHA256, signature.
 * Production signing credentials are NOT invented — see PRODUCTION_SIGNING.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const walls = require("../walls");
const { parseReleaseManifest, canonicalManifestPayload } = require("./manifest");
const { PRODUCTION_SIGNING, SIGNATURE_ALG } = require("./constants");

function parseSemver(v) {
  const m = String(v).match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) };
}

/** @returns {-1|0|1|null} */
function compareSemver(a, b) {
  const A = parseSemver(a);
  const B = parseSemver(b);
  if (!A || !B) return null;
  if (A.major !== B.major) return A.major < B.major ? -1 : 1;
  if (A.minor !== B.minor) return A.minor < B.minor ? -1 : 1;
  if (A.patch !== B.patch) return A.patch < B.patch ? -1 : 1;
  return 0;
}

function sha256File(filePath) {
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(filePath));
  return h.digest("hex");
}

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * Resolve the public verification key for a key id.
 * Production path: resources/release-keys/<publicKeyId>.pem
 * Tests may pass publicKeyPem / publicKeys map explicitly.
 */
function resolvePublicKeyPem(opts) {
  if (opts.publicKeyPem) return { ok: true, pem: opts.publicKeyPem, source: "inject" };
  if (opts.publicKeys && opts.publicKeys[opts.publicKeyId]) {
    return {
      ok: true,
      pem: opts.publicKeys[opts.publicKeyId],
      source: "inject-map",
    };
  }
  const keysRoot =
    opts.keysRoot ||
    path.join(
      opts.resourcesPath || path.join(__dirname, "..", "..", "resources"),
      "release-keys",
    );
  const statusPath = path.join(keysRoot, "PRODUCTION_SIGNING.status");
  let status = PRODUCTION_SIGNING;
  if (fs.existsSync(statusPath)) {
    status = fs.readFileSync(statusPath, "utf8").trim() || PRODUCTION_SIGNING;
  }
  if (status === "NOT_CONFIGURED" && !opts.allowTestKeys) {
    return {
      ok: false,
      code: "PRODUCTION_SIGNING_NOT_CONFIGURED",
      message:
        "Production release signing is NOT_CONFIGURED. Refusing updates (fail closed).",
      productionSigning: status,
    };
  }
  const keyPath = path.join(keysRoot, `${opts.publicKeyId}.pem`);
  if (!fs.existsSync(keyPath)) {
    return {
      ok: false,
      code: "PUBLIC_KEY_MISSING",
      message: `Public verification key missing for ${opts.publicKeyId}`,
      productionSigning: status,
    };
  }
  return {
    ok: true,
    pem: fs.readFileSync(keyPath, "utf8"),
    source: keyPath,
    productionSigning: status,
  };
}

function verifyEd25519Signature(payloadBuf, signatureB64, publicKeyPem) {
  try {
    const key = crypto.createPublicKey(publicKeyPem);
    const sig = Buffer.from(signatureB64, "base64");
    const ok = crypto.verify(null, payloadBuf, key, sig);
    return ok
      ? { ok: true }
      : { ok: false, code: "SIGNATURE_INVALID", message: "ed25519 signature mismatch" };
  } catch (e) {
    return {
      ok: false,
      code: "SIGNATURE_VERIFY_ERROR",
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * Full fail-closed gate for an approved release relative to the installed app.
 */
function evaluateReleaseAgainstInstalled(opts = {}) {
  const installed = {
    appId: opts.appId || walls.APP_ID,
    productName: opts.productName || walls.PRODUCT_NAME,
    version: opts.currentVersion || walls.APP_VERSION,
    channel: opts.channel || "stable",
  };

  const parsed = parseReleaseManifest(opts.manifestRaw ?? opts.manifest);
  if (!parsed.ok) return parsed;
  const m = parsed.manifest;

  if (m.appId !== installed.appId) {
    return {
      ok: false,
      code: "WRONG_APPLICATION_IDENTITY",
      message: `Manifest appId ${m.appId} != installed ${installed.appId}`,
    };
  }
  if (m.productName !== installed.productName) {
    return {
      ok: false,
      code: "WRONG_PRODUCT_NAME",
      message: `Manifest productName mismatch`,
    };
  }
  if (m.channel !== installed.channel) {
    return {
      ok: false,
      code: "WRONG_CHANNEL",
      message: `Manifest channel ${m.channel} != ${installed.channel}`,
    };
  }

  const cmp = compareSemver(m.version, installed.version);
  if (cmp === null) {
    return { ok: false, code: "VERSION_PARSE", message: "Cannot compare versions" };
  }
  if (cmp === 0) {
    return {
      ok: true,
      newer: false,
      code: "UP_TO_DATE",
      manifest: m,
      message: "Installed version matches release",
    };
  }
  if (cmp < 0) {
    return {
      ok: false,
      code: "DOWNGRADE_REFUSED",
      message: "Refusing downgrade (fail closed)",
      manifest: m,
    };
  }

  const key = resolvePublicKeyPem({
    publicKeyId: m.signature.publicKeyId,
    publicKeyPem: opts.publicKeyPem,
    publicKeys: opts.publicKeys,
    keysRoot: opts.keysRoot,
    resourcesPath: opts.resourcesPath,
    allowTestKeys: opts.allowTestKeys === true,
  });
  if (!key.ok) return key;

  if (m.signature.alg !== SIGNATURE_ALG) {
    return { ok: false, code: "SIGNATURE_ALG", message: "Unsupported signature alg" };
  }

  const payload = canonicalManifestPayload(m);
  const sig = verifyEd25519Signature(payload, m.signature.value, key.pem);
  if (!sig.ok) return sig;

  return {
    ok: true,
    newer: true,
    code: "UPDATE_AVAILABLE",
    manifest: m,
    productionSigning: key.productionSigning || opts.productionSigning,
    message: `Newer approved release ${m.version}`,
  };
}

/**
 * Verify a staged artifact file against the already-accepted manifest.
 * Must pass before any install/execute.
 */
function verifyStagedArtifact(opts = {}) {
  const m = opts.manifest;
  const filePath = opts.filePath;
  if (!m || !filePath) {
    return { ok: false, code: "VERIFY_ARGS", message: "manifest and filePath required" };
  }
  if (!fs.existsSync(filePath)) {
    return { ok: false, code: "ARTIFACT_MISSING", message: "Staged artifact missing" };
  }
  const st = fs.statSync(filePath);
  if (!st.isFile()) {
    return { ok: false, code: "ARTIFACT_NOT_FILE", message: "Staged path is not a file" };
  }
  if (st.size !== m.artifact.size) {
    return {
      ok: false,
      code: "ARTIFACT_SIZE_MISMATCH",
      message: `size ${st.size} != expected ${m.artifact.size}`,
    };
  }
  const digest = sha256File(filePath);
  if (digest.toLowerCase() !== String(m.artifact.sha256).toLowerCase()) {
    return {
      ok: false,
      code: "SHA256_MISMATCH",
      message: "Downloaded artifact SHA256 does not match manifest",
      actual: digest,
      expected: m.artifact.sha256,
    };
  }
  const base = path.basename(filePath);
  if (base !== m.artifact.fileName && !opts.ignoreFileName) {
    // Allow staging name != final if caller sets verified path separately;
    // default: basename should match.
    return {
      ok: false,
      code: "ARTIFACT_NAME_MISMATCH",
      message: `file name ${base} != ${m.artifact.fileName}`,
    };
  }
  return {
    ok: true,
    code: "ARTIFACT_VERIFIED",
    sha256: digest,
    size: st.size,
    verifiedAt: new Date().toISOString(),
  };
}

module.exports = {
  compareSemver,
  sha256File,
  sha256Buffer,
  resolvePublicKeyPem,
  verifyEd25519Signature,
  evaluateReleaseAgainstInstalled,
  verifyStagedArtifact,
  PRODUCTION_SIGNING,
};
