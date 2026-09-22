/**
 * Release manifest parse + structural validation (fail closed).
 */
"use strict";

const { CHANNELS } = require("./constants");

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

function isSha256Hex(v) {
  return typeof v === "string" && /^[a-f0-9]{64}$/i.test(v);
}

/**
 * Canonical bytes signed by the release publisher (excludes signature.value).
 * Stable key order for deterministic hashing/signing.
 */
function canonicalManifestPayload(manifest) {
  const body = {
    schemaVersion: manifest.schemaVersion,
    appId: manifest.appId,
    productName: manifest.productName,
    channel: manifest.channel,
    version: manifest.version,
    releaseId: manifest.releaseId,
    publishedAt: manifest.publishedAt,
    artifact: {
      fileName: manifest.artifact.fileName,
      sha256: String(manifest.artifact.sha256).toLowerCase(),
      size: manifest.artifact.size,
      url: manifest.artifact.url,
    },
    signature: {
      alg: manifest.signature.alg,
      publicKeyId: manifest.signature.publicKeyId,
    },
    approval: {
      required: Boolean(manifest.approval?.required),
      ownerApproved: Boolean(manifest.approval?.ownerApproved),
    },
  };
  return Buffer.from(JSON.stringify(body), "utf8");
}

/**
 * @returns {{ ok: true, manifest: object } | { ok: false, code: string, message: string }}
 */
function parseReleaseManifest(raw) {
  let obj;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { ok: false, code: "MANIFEST_MALFORMED", message: "Manifest is not valid JSON" };
    }
  } else if (raw && typeof raw === "object") {
    obj = raw;
  } else {
    return { ok: false, code: "MANIFEST_MALFORMED", message: "Manifest missing" };
  }

  if (obj.schemaVersion !== 1) {
    return {
      ok: false,
      code: "MANIFEST_SCHEMA",
      message: "Unsupported schemaVersion (expected 1)",
    };
  }
  if (!isNonEmptyString(obj.appId)) {
    return { ok: false, code: "MANIFEST_APP_ID", message: "appId required" };
  }
  if (!isNonEmptyString(obj.productName)) {
    return { ok: false, code: "MANIFEST_PRODUCT", message: "productName required" };
  }
  if (!isNonEmptyString(obj.channel) || !CHANNELS.includes(obj.channel)) {
    return {
      ok: false,
      code: "MANIFEST_CHANNEL",
      message: `channel must be one of: ${CHANNELS.join(", ")}`,
    };
  }
  if (!isNonEmptyString(obj.version) || !/^\d+\.\d+\.\d+$/.test(obj.version)) {
    return {
      ok: false,
      code: "MANIFEST_VERSION",
      message: "version must be semver MAJOR.MINOR.PATCH",
    };
  }
  if (!isNonEmptyString(obj.releaseId)) {
    return { ok: false, code: "MANIFEST_RELEASE_ID", message: "releaseId required" };
  }
  if (!isNonEmptyString(obj.publishedAt)) {
    return { ok: false, code: "MANIFEST_PUBLISHED_AT", message: "publishedAt required" };
  }
  const art = obj.artifact;
  if (!art || typeof art !== "object") {
    return { ok: false, code: "MANIFEST_ARTIFACT", message: "artifact required" };
  }
  if (!isNonEmptyString(art.fileName)) {
    return { ok: false, code: "MANIFEST_ARTIFACT_NAME", message: "artifact.fileName required" };
  }
  if (!isSha256Hex(art.sha256)) {
    return {
      ok: false,
      code: "MANIFEST_ARTIFACT_SHA256",
      message: "artifact.sha256 must be 64 hex chars",
    };
  }
  if (!Number.isInteger(art.size) || art.size <= 0) {
    return {
      ok: false,
      code: "MANIFEST_ARTIFACT_SIZE",
      message: "artifact.size must be positive integer",
    };
  }
  if (!isNonEmptyString(art.url)) {
    return { ok: false, code: "MANIFEST_ARTIFACT_URL", message: "artifact.url required" };
  }
  const sig = obj.signature;
  if (!sig || typeof sig !== "object") {
    return { ok: false, code: "MANIFEST_SIGNATURE_MISSING", message: "signature required" };
  }
  if (sig.alg !== "ed25519") {
    return {
      ok: false,
      code: "MANIFEST_SIGNATURE_ALG",
      message: "signature.alg must be ed25519",
    };
  }
  if (!isNonEmptyString(sig.publicKeyId)) {
    return {
      ok: false,
      code: "MANIFEST_SIGNATURE_KEY_ID",
      message: "signature.publicKeyId required",
    };
  }
  if (!isNonEmptyString(sig.value)) {
    return {
      ok: false,
      code: "MANIFEST_SIGNATURE_VALUE",
      message: "signature.value required (base64)",
    };
  }
  const approval = obj.approval;
  if (!approval || typeof approval !== "object") {
    return {
      ok: false,
      code: "MANIFEST_APPROVAL_MISSING",
      message: "approval metadata required",
    };
  }
  if (approval.required !== true) {
    return {
      ok: false,
      code: "MANIFEST_APPROVAL_REQUIRED",
      message: "approval.required must be true",
    };
  }
  if (approval.ownerApproved !== true) {
    return {
      ok: false,
      code: "MANIFEST_NOT_OWNER_APPROVED",
      message: "approval.ownerApproved must be true",
    };
  }

  return { ok: true, manifest: obj };
}

module.exports = {
  parseReleaseManifest,
  canonicalManifestPayload,
};
