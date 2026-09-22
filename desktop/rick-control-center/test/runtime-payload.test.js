/**
 * Runtime payload packaging + safe WSL deploy tests.
 * Authorization: APPROVE_RICK_WINDOWS_DESKTOP_APP_RUNTIME_PAYLOAD_REPAIR
 */
const { describe, it, before } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execSync } = require("node:child_process");

const walls = require("../src/walls");
const {
  packagedPayloadRoot,
  readPackagedManifest,
  computePayloadHash,
  validateModernControlCenterPayload,
  validatePayloadExclusions,
  planRuntimeUpdate,
  planActiveBackendUpdateSafety,
  deployControlCenterPayload,
  buildWslDeployScript,
  DEPLOYED_MANIFEST_NAME,
  MANIFEST_NAME,
} = require("../src/runtime-payload");
const { buildDiagnostics } = require("../src/diagnostics");
const { transition, initialSupervisorState } = require("../src/backend-supervisor");

const DESKTOP_ROOT = path.join(__dirname, "..");

before(() => {
  // Ensure packaged payload exists for this commit (deterministic).
  execSync("node scripts/pack-control-center-payload.mjs", {
    cwd: DESKTOP_ROOT,
    stdio: "pipe",
  });
});

describe("packaged Control Center payload", () => {
  it("packages modern Control Center with manifest + hash", () => {
    const root = packagedPayloadRoot({
      resourcesPath: path.join(DESKTOP_ROOT, "resources"),
    });
    assert.equal(fs.existsSync(path.join(root, "server.js")), true);
    const manifest = readPackagedManifest(root);
    assert.ok(manifest);
    assert.ok(manifest.CONTROL_CENTER_PAYLOAD_HASH);
    assert.ok(manifest.CONTROL_CENTER_SOURCE_COMMIT);
    assert.notEqual(manifest.CONTROL_CENTER_SOURCE_COMMIT, "UNKNOWN");
    assert.match(manifest.CONTROL_CENTER_SOURCE_COMMIT, /^[0-9a-f]{7,40}$/i);
    assert.equal(manifest.DESKTOP_APP_VERSION, walls.APP_VERSION);
    assert.equal(manifest.GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE, false);
    const hash = computePayloadHash(root);
    assert.equal(hash, manifest.CONTROL_CENTER_PAYLOAD_HASH);
  });

  it("excludes data, secrets, tests, node_modules", () => {
    const root = packagedPayloadRoot({
      resourcesPath: path.join(DESKTOP_ROOT, "resources"),
    });
    const ex = validatePayloadExclusions(root);
    assert.equal(ex.ok, true, JSON.stringify(ex.bad));
  });

  it("MODERN_CONTROL_CENTER_PAYLOAD = PASS", () => {
    const root = packagedPayloadRoot({
      resourcesPath: path.join(DESKTOP_ROOT, "resources"),
    });
    const modern = validateModernControlCenterPayload(root);
    assert.equal(modern.MODERN_CONTROL_CENTER_PAYLOAD, "PASS");
    assert.equal(modern.ok, true);
    const ids = modern.markers.filter((m) => m.present).map((m) => m.id);
    for (const id of [
      "chat",
      "tasks",
      "income",
      "money_goals",
      "reports",
      "approvals",
      "projects",
      "activity",
      "system",
      "sync",
      "multi_ai",
    ]) {
      assert.ok(ids.includes(id), `missing marker ${id}`);
    }
  });

  it("does not require Git checkout / PowerShell for normal use", () => {
    assert.equal(walls.GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE, false);
    assert.equal(walls.GIT_PULL_REQUIRED_FOR_NORMAL_APP_USE, false);
    assert.equal(walls.POWERSHELL_REQUIRED_FOR_NORMAL_APP_USE, false);
  });
});

describe("runtime update planning", () => {
  it("CURRENT_RUNTIME_NOOP when hashes match", () => {
    const packaged = {
      CONTROL_CENTER_PAYLOAD_HASH: "abc",
      CONTROL_CENTER_SOURCE_COMMIT: "111",
    };
    const plan = planRuntimeUpdate({
      packagedManifest: packaged,
      deployedManifest: { ...packaged },
    });
    assert.equal(plan.action, "NOOP");
    assert.equal(plan.updateNeeded, false);
  });

  it("STALE_RUNTIME_AUTO_UPDATE when hashes differ", () => {
    const plan = planRuntimeUpdate({
      packagedManifest: {
        CONTROL_CENTER_PAYLOAD_HASH: "new",
        CONTROL_CENTER_SOURCE_COMMIT: "222",
      },
      deployedManifest: {
        CONTROL_CENTER_PAYLOAD_HASH: "old",
        CONTROL_CENTER_SOURCE_COMMIT: "111",
      },
    });
    assert.equal(plan.action, "UPDATE");
    assert.equal(plan.updateNeeded, true);
  });

  it("ACTIVE_BACKEND_UPDATE_SAFETY blocks unknown listeners", () => {
    const blocked = planActiveBackendUpdateSafety({
      updateNeeded: true,
      listening: true,
      health: { healthy: false, code: "UNRELATED_OR_MALFORMED" },
    });
    assert.equal(blocked.action, "BLOCK_UPDATE");
    assert.equal(blocked.mayOverwriteCode, false);
    assert.equal(blocked.ACTIVE_BACKEND_UPDATE_SAFETY, "PASS");
  });

  it("ACTIVE_BACKEND_UPDATE_SAFETY allows stop of Rick-owned backend", () => {
    const ok = planActiveBackendUpdateSafety({
      updateNeeded: true,
      listening: true,
      health: {
        healthy: true,
        payload: { service: "rick-control-center", ok: true },
      },
    });
    assert.equal(ok.action, "STOP_RICK_OWNED_THEN_DEPLOY");
    assert.equal(ok.mayStopBackend, true);
    assert.equal(walls.DATABASE_LOCK_DESTRUCTIVE_RECOVERY, false);
  });
});

describe("failure-safe filesystem deploy", () => {
  it("preserves data + secrets on stale upgrade (RUNTIME_STATE_PRESERVATION_TEST)", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-cc-deploy-"));
    const runtimeRoot = path.join(tmp, "rick-canonical-runtime");
    const liveRoot = path.join(runtimeRoot, "control-center");
    const payloadRoot = packagedPayloadRoot({
      resourcesPath: path.join(DESKTOP_ROOT, "resources"),
    });

    // Seed stale live runtime with state
    fs.mkdirSync(path.join(liveRoot, "data"), { recursive: true });
    fs.writeFileSync(path.join(liveRoot, "server.js"), "// STALE OLD SERVER\n");
    fs.writeFileSync(path.join(liveRoot, "data", "app.db"), "SQLITE_BYTES_V1");
    fs.writeFileSync(path.join(liveRoot, "data", "app.db-wal"), "WAL_V1");
    fs.writeFileSync(path.join(liveRoot, "data", "app.db-shm"), "SHM_V1");
    fs.writeFileSync(path.join(liveRoot, ".env"), "SECRET_TOKEN=do-not-clobber\n");
    fs.mkdirSync(path.join(liveRoot, "logs"), { recursive: true });
    fs.writeFileSync(path.join(liveRoot, "logs", "app.log"), "log-line\n");
    fs.writeFileSync(
      path.join(liveRoot, DEPLOYED_MANIFEST_NAME),
      JSON.stringify({
        CONTROL_CENTER_PAYLOAD_HASH: "oldhash",
        CONTROL_CENTER_SOURCE_COMMIT: "deadbeef",
      }),
    );

    const result = deployControlCenterPayload({
      payloadRoot,
      liveRoot,
      runtimeRoot,
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(result.action, "UPDATED");
    assert.equal(result.DATABASE_PRESERVED_DURING_RUNTIME_UPDATE, true);
    assert.equal(result.SECRETS_PRESERVED_DURING_RUNTIME_UPDATE, true);
    assert.equal(result.RUNTIME_PARTIAL_DEPLOYMENT_ALLOWED, false);

    const server = fs.readFileSync(path.join(liveRoot, "server.js"), "utf8");
    assert.equal(server.includes("STALE OLD SERVER"), false);
    assert.match(server, /rick-control-center|createServer|listen/i);
    assert.equal(
      fs.readFileSync(path.join(liveRoot, "data", "app.db"), "utf8"),
      "SQLITE_BYTES_V1",
    );
    assert.equal(
      fs.readFileSync(path.join(liveRoot, "data", "app.db-wal"), "utf8"),
      "WAL_V1",
    );
    assert.equal(
      fs.readFileSync(path.join(liveRoot, ".env"), "utf8"),
      "SECRET_TOKEN=do-not-clobber\n",
    );
    assert.equal(
      fs.readFileSync(path.join(liveRoot, "logs", "app.log"), "utf8"),
      "log-line\n",
    );
    const modern = validateModernControlCenterPayload(liveRoot);
    assert.equal(modern.ok, true);
    const deployed = JSON.parse(
      fs.readFileSync(path.join(liveRoot, DEPLOYED_MANIFEST_NAME), "utf8"),
    );
    assert.equal(
      deployed.CONTROL_CENTER_PAYLOAD_HASH,
      readPackagedManifest(payloadRoot).CONTROL_CENTER_PAYLOAD_HASH,
    );
  });

  it("CURRENT_RUNTIME_NOOP_TEST does not rewrite matching payload", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-cc-noop-"));
    const runtimeRoot = path.join(tmp, "rick-canonical-runtime");
    const liveRoot = path.join(runtimeRoot, "control-center");
    const payloadRoot = packagedPayloadRoot({
      resourcesPath: path.join(DESKTOP_ROOT, "resources"),
    });

    // First deploy
    const first = deployControlCenterPayload({
      payloadRoot,
      liveRoot,
      runtimeRoot,
    });
    assert.equal(first.ok, true);
    const marker = path.join(liveRoot, "data", "user-marker.txt");
    fs.mkdirSync(path.join(liveRoot, "data"), { recursive: true });
    fs.writeFileSync(marker, "keep-me");
    const beforeMtime = fs.statSync(path.join(liveRoot, "server.js")).mtimeMs;

    const second = deployControlCenterPayload({
      payloadRoot,
      liveRoot,
      runtimeRoot,
    });
    assert.equal(second.ok, true);
    assert.equal(second.action, "NOOP");
    assert.equal(second.CURRENT_RUNTIME_NOOP, true);
    assert.equal(fs.readFileSync(marker, "utf8"), "keep-me");
    assert.equal(fs.statSync(path.join(liveRoot, "server.js")).mtimeMs, beforeMtime);
  });

  it("failed update does not leave partial live tree", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-cc-fail-"));
    const runtimeRoot = path.join(tmp, "rick-canonical-runtime");
    const liveRoot = path.join(runtimeRoot, "control-center");
    fs.mkdirSync(liveRoot, { recursive: true });
    fs.writeFileSync(path.join(liveRoot, "server.js"), "// previous\n");
    fs.writeFileSync(path.join(liveRoot, "data-marker"), "x");

    const badPayload = path.join(tmp, "bad-payload");
    fs.mkdirSync(badPayload, { recursive: true });
    // Missing modern markers / incomplete
    fs.writeFileSync(path.join(badPayload, "server.js"), "x");
    fs.writeFileSync(
      path.join(badPayload, MANIFEST_NAME),
      JSON.stringify({
        DESKTOP_APP_VERSION: "0.1.0",
        CONTROL_CENTER_SOURCE_COMMIT: "bad",
        CONTROL_CENTER_PAYLOAD_HASH: "badhash",
      }),
    );

    const result = deployControlCenterPayload({
      payloadRoot: badPayload,
      liveRoot,
      runtimeRoot,
    });
    assert.equal(result.ok, false);
    assert.equal(result.RUNTIME_PARTIAL_DEPLOYMENT_ALLOWED, false);
    // Previous live still present
    assert.equal(
      fs.readFileSync(path.join(liveRoot, "server.js"), "utf8"),
      "// previous\n",
    );
  });
});

describe("WSL deploy script + supervisor", () => {
  it("buildWslDeployScript rejects path traversal", () => {
    assert.throws(() =>
      buildWslDeployScript({ packagedUnixPath: "/tmp/../etc/passwd" }),
    );
  });

  it("supervisor includes DEPLOYING_PAYLOAD transitions", () => {
    let s = initialSupervisorState();
    s = transition(s, { type: "ACQUIRE_SINGLE_INSTANCE" });
    s = transition(s, { type: "WSL_OK" });
    s = transition(s, { type: "RUNTIME_OK" });
    s = transition(s, { type: "NODE_READY" });
    assert.equal(s.state, "DEPLOYING_PAYLOAD");
    s = transition(s, {
      type: "PAYLOAD_UPDATED",
      action: "UPDATED",
      packagedCommit: "abc",
      deployedCommit: "abc",
      payloadHash: "hash",
    });
    assert.equal(s.state, "STARTING_BACKEND");
    assert.equal(s.payloadHash, "hash");
  });

  it("diagnostics expose non-secret payload fields", () => {
    const d = buildDiagnostics({
      packagedControlCenterCommit: "abc123",
      deployedControlCenterCommit: "abc123",
      controlCenterPayloadHash: "deadbeef",
      runtimeUpdateStatus: "NOOP",
      backendState: "READY",
    });
    assert.equal(d.packagedControlCenterCommit, "abc123");
    assert.equal(d.deployedControlCenterCommit, "abc123");
    assert.equal(d.controlCenterPayloadHash, "deadbeef");
    assert.equal(d.gitCheckoutRequiredForNormalAppUse, false);
    assert.equal("SECRET_TOKEN" in d, false);
  });
});
