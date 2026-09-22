/**
 * Deterministic safe auto-update tests (fixtures/mocks only — no live release service).
 */
"use strict";

const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const walls = require("../src/walls");
const {
  UPDATE_STATUS,
  PRODUCTION_SIGNING,
  parseReleaseManifest,
  canonicalManifestPayload,
  evaluateReleaseAgainstInstalled,
  verifyStagedArtifact,
  checkForApprovedUpdate,
  downloadAndVerifyUpdate,
  installVerifiedUpdate,
  downloadToStaging,
  assertUpdateDoesNotTouchPersistentData,
  prepareRollback,
  readVerificationStamp,
} = require("../src/safe-updater");
const { markRollbackCandidate, readUpdateState } = require("../src/safe-updater/rollback");

let testKeyPair;
let publicKeyPem;
let privateKeyPem;

function signManifest(manifest) {
  const payload = canonicalManifestPayload(manifest);
  const sig = crypto.sign(null, payload, crypto.createPrivateKey(privateKeyPem));
  return {
    ...manifest,
    signature: {
      ...manifest.signature,
      value: sig.toString("base64"),
    },
  };
}

function baseManifest(over = {}) {
  const artifactBody = Buffer.from(over.artifactBody || "rick-installer-bytes-v0.2.0");
  const sha256 = crypto.createHash("sha256").update(artifactBody).digest("hex");
  const manifest = {
    schemaVersion: 1,
    appId: walls.APP_ID,
    productName: walls.PRODUCT_NAME,
    channel: "stable",
    version: "0.2.0",
    releaseId: "rel_test_020",
    publishedAt: "2026-09-22T22:00:00.000Z",
    artifact: {
      fileName: "Rick-Control-Center-Setup-0.2.0.exe",
      sha256,
      size: artifactBody.length,
      url: "https://example.invalid/releases/Rick-Control-Center-Setup-0.2.0.exe",
    },
    signature: {
      alg: "ed25519",
      publicKeyId: "rick-desktop-release-test",
      value: "placeholder",
    },
    approval: {
      required: true,
      ownerApproved: true,
    },
    ...over,
  };
  if (over.artifact) {
    manifest.artifact = { ...manifest.artifact, ...over.artifact };
  }
  if (over.signature) {
    manifest.signature = { ...manifest.signature, ...over.signature };
  }
  if (over.approval) {
    manifest.approval = { ...manifest.approval, ...over.approval };
  }
  // recompute sha if body provided without explicit artifact sha
  if (over.artifactBody && !over.artifact?.sha256) {
    const body = Buffer.from(over.artifactBody);
    manifest.artifact.sha256 = crypto.createHash("sha256").update(body).digest("hex");
    manifest.artifact.size = body.length;
  }
  return { manifest: signManifest(manifest), artifactBody };
}

before(() => {
  testKeyPair = crypto.generateKeyPairSync("ed25519");
  publicKeyPem = testKeyPair.publicKey.export({ type: "spki", format: "pem" });
  privateKeyPem = testKeyPair.privateKey.export({ type: "pkcs8", format: "pem" });
});

describe("walls — safe update stage markers", () => {
  it("records foundation + production signing not configured", () => {
    assert.equal(walls.WINDOWS_APP_UPDATE_SYSTEM, "SAFE_AUTO_UPDATE_FOUNDATION");
    assert.equal(walls.PRODUCTION_SIGNING, "NOT_CONFIGURED");
    assert.equal(PRODUCTION_SIGNING, "NOT_CONFIGURED");
    assert.equal(walls.UPDATE_REQUIRES_GIT_PULL, false);
    assert.equal(walls.UPDATE_REQUIRES_POWERSHELL, false);
    assert.equal(walls.GIT_PULL_REQUIRED_FOR_NORMAL_APP_USE, false);
  });
});

describe("safe-updater — no update / valid newer / identity gates", () => {
  it("reports UP TO DATE when versions match", async () => {
    const { manifest } = baseManifest({ version: "0.1.0", releaseId: "rel_same" });
    const r = await checkForApprovedUpdate({
      manifest,
      currentVersion: "0.1.0",
      publicKeyPem,
    });
    assert.equal(r.ok, true);
    assert.equal(r.newer, false);
    assert.equal(r.status, UPDATE_STATUS.UP_TO_DATE);
  });

  it("accepts a valid newer signed release as UPDATE AVAILABLE", async () => {
    const { manifest } = baseManifest();
    const r = await checkForApprovedUpdate({
      manifest,
      currentVersion: "0.1.0",
      publicKeyPem,
    });
    assert.equal(r.ok, true);
    assert.equal(r.newer, true);
    assert.equal(r.status, UPDATE_STATUS.UPDATE_AVAILABLE);
    assert.equal(r.manifest.version, "0.2.0");
  });

  it("rejects malformed manifest JSON", () => {
    const p = parseReleaseManifest("{not-json");
    assert.equal(p.ok, false);
    assert.equal(p.code, "MANIFEST_MALFORMED");
  });

  it("rejects wrong application identity", async () => {
    const { manifest } = baseManifest({ appId: "com.evil.other" });
    const r = await checkForApprovedUpdate({
      manifest,
      currentVersion: "0.1.0",
      publicKeyPem,
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, "WRONG_APPLICATION_IDENTITY");
    assert.equal(r.status, UPDATE_STATUS.UPDATE_FAILED);
  });

  it("rejects wrong channel", async () => {
    const { manifest } = baseManifest({ channel: "beta" });
    const r = await checkForApprovedUpdate({
      manifest,
      currentVersion: "0.1.0",
      channel: "stable",
      publicKeyPem,
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, "WRONG_CHANNEL");
  });

  it("rejects downgrade versions", () => {
    const { manifest } = baseManifest({ version: "0.0.9" });
    const r = evaluateReleaseAgainstInstalled({
      manifest,
      currentVersion: "0.1.0",
      publicKeyPem,
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, "DOWNGRADE_REFUSED");
  });
});

describe("safe-updater — SHA256 + signature fail-closed", () => {
  it("rejects invalid signature", async () => {
    const { manifest } = baseManifest();
    manifest.signature.value = Buffer.alloc(64, 7).toString("base64");
    const r = await checkForApprovedUpdate({
      manifest,
      currentVersion: "0.1.0",
      publicKeyPem,
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, "SIGNATURE_INVALID");
  });

  it("rejects missing signature value at parse", () => {
    const raw = {
      schemaVersion: 1,
      appId: walls.APP_ID,
      productName: walls.PRODUCT_NAME,
      channel: "stable",
      version: "0.2.0",
      releaseId: "rel_x",
      publishedAt: "2026-09-22T00:00:00.000Z",
      artifact: {
        fileName: "x.exe",
        sha256: "a".repeat(64),
        size: 1,
        url: "https://example.invalid/x.exe",
      },
      signature: { alg: "ed25519", publicKeyId: "k", value: "" },
      approval: { required: true, ownerApproved: true },
    };
    const p = parseReleaseManifest(raw);
    assert.equal(p.ok, false);
    assert.equal(p.code, "MANIFEST_SIGNATURE_VALUE");
  });

  it("SHA256 mismatch fails verify; staged file removed path", async () => {
    const body = Buffer.from("correct-bytes");
    const { manifest } = baseManifest({ artifactBody: body });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-upd-sha-"));
    const userData = path.join(tmp, "userdata");
    // Same length, different content → size ok, sha fails
    const badBody = Buffer.from("tampered-XXXX");
    assert.equal(badBody.length, body.length);
    const staged = await downloadAndVerifyUpdate({
      manifest,
      currentVersion: "0.1.0",
      publicKeyPem,
      userDataPath: userData,
      fetchImpl: async () => badBody,
    });
    assert.equal(staged.ok, false);
    assert.equal(staged.code, "SHA256_MISMATCH");
    assert.equal(staged.executed, false);
    assert.equal(staged.verified, false);
    assert.equal(staged.status, UPDATE_STATUS.UPDATE_FAILED);
  });

  it("PRODUCTION_SIGNING NOT_CONFIGURED fails closed without injected keys", async () => {
    const { manifest } = baseManifest();
    const r = await checkForApprovedUpdate({
      manifest,
      currentVersion: "0.1.0",
      // no publicKeyPem
    });
    assert.equal(r.ok, true);
    assert.equal(r.newer, false);
    assert.equal(r.status, UPDATE_STATUS.SIGNING_NOT_CONFIGURED);
    assert.equal(r.code, "PRODUCTION_SIGNING_NOT_CONFIGURED");
  });
});

describe("safe-updater — download interrupt + never execute before verify", () => {
  it("interrupted download leaves .partial and does not execute", async () => {
    const body = Buffer.from("0123456789abcdef0123456789abcdef");
    const { manifest } = baseManifest({ artifactBody: body });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-upd-int-"));
    const stagingDir = path.join(tmp, "staging");
    const dl = await downloadToStaging({
      stagingDir,
      fileName: manifest.artifact.fileName,
      url: manifest.artifact.url,
      fetchImpl: async () => body,
      signalAbortAfterBytes: 8,
    });
    assert.equal(dl.ok, false);
    assert.equal(dl.code, "DOWNLOAD_INTERRUPTED");
    assert.equal(dl.executed, false);
    assert.ok(fs.existsSync(dl.partialPath));
    assert.ok(dl.partialPath.endsWith(".partial"));
    assert.equal(fs.existsSync(path.join(stagingDir, manifest.artifact.fileName)), false);
  });

  it("install refuses artifact without verification stamp", async () => {
    const body = Buffer.from("installer-bytes");
    const { manifest } = baseManifest({ artifactBody: body });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-upd-nov-"));
    const artifactPath = path.join(tmp, manifest.artifact.fileName);
    fs.writeFileSync(artifactPath, body);
    let executed = false;
    const r = await installVerifiedUpdate({
      artifactPath,
      manifest,
      updateRoot: path.join(tmp, "upd"),
      installFn: async () => {
        executed = true;
        return { ok: true, executed: true };
      },
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, "NOT_VERIFIED");
    assert.equal(executed, false);
    assert.equal(r.executed, false);
  });
});

describe("safe-updater — persistent data + rollback", () => {
  it("refuses update plans that touch preserved data paths", () => {
    const bad = assertUpdateDoesNotTouchPersistentData([
      "app/Rick.exe",
      "data/control-center.db",
    ]);
    assert.equal(bad.ok, false);
    assert.equal(bad.code, "PERSISTENT_DATA_TOUCH_REFUSED");
    const good = assertUpdateDoesNotTouchPersistentData([
      "app/Rick Control Center.exe",
      "resources/app.asar",
    ]);
    assert.equal(good.ok, true);
  });

  it("preserves persistent entries across verified install mock", async () => {
    const body = Buffer.from("good-installer");
    const { manifest } = baseManifest({ artifactBody: body });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-upd-pres-"));
    const userData = path.join(tmp, "userdata");
    const liveRoot = path.join(tmp, "cc-live");
    fs.mkdirSync(path.join(liveRoot, "data"), { recursive: true });
    fs.writeFileSync(path.join(liveRoot, "data", "app.db"), "sqlite-bytes");
    fs.writeFileSync(path.join(liveRoot, ".env"), "SECRET=keep");
    fs.mkdirSync(path.join(liveRoot, "logs"), { recursive: true });
    fs.writeFileSync(path.join(liveRoot, "logs", "app.log"), "log");

    const staged = await downloadAndVerifyUpdate({
      manifest,
      currentVersion: "0.1.0",
      publicKeyPem,
      userDataPath: userData,
      fetchImpl: async () => body,
    });
    assert.equal(staged.ok, true);
    assert.equal(staged.verified, true);
    assert.equal(staged.executed, false);
    assert.ok(readVerificationStamp(staged.filePath));

    const installed = await installVerifiedUpdate({
      artifactPath: staged.filePath,
      manifest,
      updateRoot: staged.updateRoot,
      persistentDataRoot: liveRoot,
      previousVersion: "0.1.0",
      installFn: async () => ({ ok: true, executed: true }),
      postUpdateHealthFn: async () => ({ ok: true }),
    });
    assert.equal(installed.ok, true);
    assert.equal(installed.persistentDataPreserved, true);
    assert.ok(installed.preservedAfter.includes("data"));
    assert.ok(installed.preservedAfter.includes(".env"));
    assert.ok(installed.preservedAfter.includes("logs"));
    assert.equal(fs.readFileSync(path.join(liveRoot, ".env"), "utf8"), "SECRET=keep");
    assert.equal(
      fs.readFileSync(path.join(liveRoot, "data", "app.db"), "utf8"),
      "sqlite-bytes",
    );
  });

  it("failed install exposes ROLLBACK AVAILABLE when prior good artifact exists", async () => {
    const body = Buffer.from("next-installer");
    const { manifest } = baseManifest({ artifactBody: body });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-upd-rb-"));
    const userData = path.join(tmp, "userdata");
    const updateRoot = path.join(userData, "safe-updates");
    const prior = path.join(tmp, "prior-good.exe");
    fs.writeFileSync(prior, Buffer.from("prior-good"));
    const priorSha = crypto.createHash("sha256").update("prior-good").digest("hex");
    markRollbackCandidate({
      updateRoot,
      version: "0.1.0",
      artifactPath: prior,
      sha256: priorSha,
    });

    const staged = await downloadAndVerifyUpdate({
      manifest,
      currentVersion: "0.1.0",
      publicKeyPem,
      userDataPath: userData,
      fetchImpl: async () => body,
    });
    assert.equal(staged.ok, true);

    const failed = await installVerifiedUpdate({
      artifactPath: staged.filePath,
      manifest,
      updateRoot,
      installFn: async () => ({
        ok: false,
        code: "NSIS_FAIL",
        message: "simulated install failure",
        executed: true,
      }),
    });
    assert.equal(failed.ok, false);
    assert.equal(failed.rollbackAvailable, true);
    assert.equal(failed.status, UPDATE_STATUS.ROLLBACK_AVAILABLE);

    const rb = prepareRollback({ updateRoot });
    assert.equal(rb.ok, true);
    assert.equal(rb.artifactPath, prior);
    assert.equal(rb.sha256, priorSha);
    const state = readUpdateState(updateRoot);
    assert.equal(state.lastStatus, "UPDATE_FAILED");
  });
});

describe("safe-updater — staged artifact verify helper", () => {
  it("verifyStagedArtifact accepts matching file", () => {
    const body = Buffer.from("abc");
    const { manifest } = baseManifest({ artifactBody: body });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-upd-vf-"));
    const fp = path.join(tmp, manifest.artifact.fileName);
    fs.writeFileSync(fp, body);
    const v = verifyStagedArtifact({ manifest, filePath: fp });
    assert.equal(v.ok, true);
    assert.equal(v.code, "ARTIFACT_VERIFIED");
  });
});
