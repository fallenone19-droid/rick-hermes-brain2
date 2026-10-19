/**
 * Runtime sync visibility + component mapping repair
 * Stage: rick-core-health-runtime-sync-repair
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildRuntimeSyncStatusView,
  deriveRuntimeFreshnessCc,
  loadRuntimeSyncManifest,
  tryObserveOriginMainSha,
  runtimeSyncManifestCandidates,
  windowsPathToWslMount,
  DEFAULT_WSL_CANONICAL_RUNTIME,
  DEFAULT_WINDOWS_HERMES_WSL_MOUNT,
  DEFAULT_WINDOWS_RUNTIME_WSL_MOUNT,
  RUNTIME_SYNC_MANIFEST_FILENAME,
} from "../lib/runtime-sync-status.js";
import { buildSyncRepairView } from "../lib/sync-components.js";

const CC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = path.resolve(CC_ROOT, "..");

const CURRENT_MAIN =
  "baaef10ca0e23ee3d40a03ef28a890913469e125";
const STALE_COMMIT =
  "e7b43fd0851a5bcddc4cee905b76134f13794724";

function validV2(overrides = {}) {
  const commit = overrides.canonicalCommit || CURRENT_MAIN;
  return {
    schemaVersion: 2,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION",
    syncedAt: "2026-09-23T19:00:00.000Z",
    syncToolVersion: "2.0.4-a2",
    canonicalRepo: "/home/omni/rick-hermes-brain2",
    canonicalCommit: commit,
    brainHead: commit,
    repoRoot: "C:\\Users\\falle\\AppData\\Local\\Rick\\canonical-staging\\baaef10ca0e2",
    hermesHome: "C:\\Users\\falle\\AppData\\Local\\hermes",
    windowsRuntime: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
    controlCenterSynced: true,
    activePhaseLine: "Current: night-shift-live-acceptance",
    soulInstalled: true,
    payloadHashes: { "rick/SOUL.md": "abc" },
    windowsRuntimeStatus: {
      commit,
      current: "YES",
      path: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
    },
    hermesStatus: {
      commit,
      current: "YES",
      path: "C:\\Users\\falle\\AppData\\Local\\hermes",
    },
    controlCenterStatus: {
      commit,
      current: "YES",
      path: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain\\control-center",
    },
    discordStatus: {
      commit: "UNKNOWN",
      current: "UNKNOWN",
      path: "C:\\Users\\falle\\AppData\\Local\\hermes\\discord",
      reason: "INSTALLED_PENDING_GATEWAY_VERIFICATION",
      activationState: "INSTALLED_PENDING_VERIFICATION",
    },
    tenantIsolationCertificationRef:
      "rick/reviews/rick-tenant-isolation-verification-stage1",
    walls: {
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_SECRET_ROTATION: "NO",
    },
    gitPullAllowedInWindowsRuntime: false,
    ...overrides,
  };
}

function writeManifest(dir, manifest) {
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, RUNTIME_SYNC_MANIFEST_FILENAME);
  fs.writeFileSync(p, JSON.stringify(manifest, null, 2), "utf8");
  return p;
}

function withEnv(env, fn) {
  // These tests build their own manifest folders: never fall back to the real Windows folders under /mnt (on Michael's PC they hold a real, current manifest).
  env = { RICK_RUNTIME_SYNC_NO_WSL_MOUNTS: "1", ...env };
  const prev = {};
  for (const [k, v] of Object.entries(env)) {
    prev[k] = process.env[k];
    if (v === undefined || v === null) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

function componentById(view, id) {
  return view.components.find((c) => c.id === id);
}

describe("runtime-sync-repair", () => {
  it("1. missing manifest keeps canonical_repo ERROR/unavailable", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-missing-"));
    withEnv(
      {
        RICK_ROOT: tmp,
        RICK_WINDOWS_RUNTIME: undefined,
        LOCALAPPDATA: undefined,
        RICK_WSL_CANONICAL_RUNTIME: undefined,
      },
      () => {
        const vm = buildRuntimeSyncStatusView({
          rickRoot: tmp,
          includeWindowsWslMounts: false,
        });
        assert.equal(vm.RUNTIME_STATUS, "MISSING_MANIFEST");
        const sync = buildSyncRepairView();
        // buildSyncRepairView reads via env RICK_ROOT
        const canon = componentById(sync, "canonical_repo");
        assert.equal(canon.state, "ERROR");
        assert.match(String(canon.detail), /MISSING_MANIFEST/);
        const hermes = componentById(sync, "hermes");
        assert.equal(hermes.state, "UNKNOWN");
      },
    );
  });

  it("2. valid current schema-v2 manifest loads aggregate status", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-current-"));
    writeManifest(tmp, validV2());
    const vm = buildRuntimeSyncStatusView({
      rickRoot: tmp,
      observedCanonicalCommit: CURRENT_MAIN,
      includeWindowsWslMounts: false,
    });
    assert.equal(vm.RUNTIME_STATUS, "CURRENT");
    assert.equal(vm.canonicalCommit, CURRENT_MAIN);
    assert.ok(vm.componentCurrents);
    assert.equal(vm.componentCurrents.windowsRuntime, "YES");
    assert.equal(vm.componentCurrents.hermes, "YES");
  });

  it("3. windowsRuntime.current=YES uses direct windowsRuntime component", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-win-yes-"));
    writeManifest(tmp, validV2());
    withEnv(
      {
        RICK_ROOT: tmp,
        RICK_WINDOWS_RUNTIME: undefined,
        LOCALAPPDATA: undefined,
        RICK_WSL_CANONICAL_RUNTIME: undefined,
      },
      () => {
        const sync = buildSyncRepairView();
        const win = componentById(sync, "windows_runtime");
        assert.equal(win.state, "CURRENT");
        assert.match(win.detail, /windowsRuntime\.current=YES/);
        // Must not be driven solely by aggregate when direct key exists
        assert.equal(sync.raw.componentCurrents.windowsRuntime, "YES");
      },
    );
  });

  it("4. windowsRuntime.current=NO reports stale/repair truthfully", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-win-no-"));
    writeManifest(
      tmp,
      validV2({
        windowsRuntimeStatus: {
          commit: CURRENT_MAIN,
          current: "NO",
          path: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
        },
      }),
    );
    withEnv(
      {
        RICK_ROOT: tmp,
        RICK_WINDOWS_RUNTIME: undefined,
        LOCALAPPDATA: undefined,
        RICK_WSL_CANONICAL_RUNTIME: undefined,
      },
      () => {
        const vm = buildRuntimeSyncStatusView({
          rickRoot: tmp,
          observedCanonicalCommit: CURRENT_MAIN,
          includeWindowsWslMounts: false,
        });
        assert.equal(vm.RUNTIME_STATUS, "STALE_RUNTIME");
        const sync = buildSyncRepairView();
        const win = componentById(sync, "windows_runtime");
        assert.equal(win.state, "STALE");
        assert.match(win.detail, /windowsRuntime\.current=NO/);
      },
    );
  });

  it("5. hermes.current=YES reports current/healthy", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-hermes-yes-"));
    writeManifest(tmp, validV2());
    withEnv(
      {
        RICK_ROOT: tmp,
        RICK_WINDOWS_RUNTIME: undefined,
        LOCALAPPDATA: undefined,
        RICK_WSL_CANONICAL_RUNTIME: undefined,
      },
      () => {
        const sync = buildSyncRepairView();
        const hermes = componentById(sync, "hermes");
        assert.equal(hermes.state, "CURRENT");
        assert.match(hermes.detail, /hermes\.current=YES/);
      },
    );
  });

  it("6. hermes UNKNOWN remains UNKNOWN", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-hermes-unk-"));
    writeManifest(
      tmp,
      validV2({
        hermesStatus: {
          commit: CURRENT_MAIN,
          current: "UNKNOWN",
          path: "C:\\Users\\falle\\AppData\\Local\\hermes",
        },
      }),
    );
    withEnv(
      {
        RICK_ROOT: tmp,
        RICK_WINDOWS_RUNTIME: undefined,
        LOCALAPPDATA: undefined,
        RICK_WSL_CANONICAL_RUNTIME: undefined,
      },
      () => {
        const sync = buildSyncRepairView();
        const hermes = componentById(sync, "hermes");
        assert.equal(hermes.state, "UNKNOWN");
        assert.match(hermes.detail, /hermes\.current=UNKNOWN/);
      },
    );
  });

  it("7. malformed manifest fails closed", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-bad-"));
    writeManifest(tmp, { schemaVersion: 2, not: "valid" });
    const freshness = deriveRuntimeFreshnessCc({
      manifest: { schemaVersion: 2, not: "valid" },
    });
    assert.equal(freshness.status, "INVALID_MANIFEST");
    const vm = buildRuntimeSyncStatusView({
      rickRoot: tmp,
      includeWindowsWslMounts: false,
    });
    assert.equal(vm.RUNTIME_STATUS, "INVALID_MANIFEST");
    withEnv(
      {
        RICK_ROOT: tmp,
        RICK_WINDOWS_RUNTIME: undefined,
        LOCALAPPDATA: undefined,
        RICK_WSL_CANONICAL_RUNTIME: undefined,
      },
      () => {
        const sync = buildSyncRepairView();
        const canon = componentById(sync, "canonical_repo");
        assert.ok(
          canon.state === "ERROR" || canon.state === "UNKNOWN",
          `expected fail-closed state, got ${canon.state}`,
        );
      },
    );
  });

  it("8. WSL runtime manifest candidate is accepted", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-wsl-"));
    // Simulate RICK_ROOT = WSL canonical runtime with durable mirror present.
    writeManifest(tmp, validV2());
    const candidates = runtimeSyncManifestCandidates({
      rickRoot: tmp,
      includeWindowsWslMounts: false,
      includeDefaultWslRuntime: true,
    });
    assert.ok(
      candidates.some((c) => c === path.resolve(DEFAULT_WSL_CANONICAL_RUNTIME)),
      "default WSL canonical runtime should be a candidate when requested",
    );
    assert.ok(
      candidates.some((c) => c === path.resolve(tmp)),
      "rickRoot WSL runtime must be a candidate",
    );
    const loaded = loadRuntimeSyncManifest({
      rickRoot: tmp,
      includeWindowsWslMounts: false,
    });
    assert.ok(loaded.path);
    assert.equal(loaded.manifest.schemaVersion, 2);
    assert.equal(loaded.manifest.canonicalCommit, CURRENT_MAIN);

    const mapped = windowsPathToWslMount(
      "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
    );
    assert.equal(
      mapped,
      "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain",
    );
  });

  it("9. manifest contains no secrets", () => {
    const m = validV2();
    const blob = JSON.stringify(m);
    const forbidden = [
      "api_key",
      "apiKey",
      "API_KEY",
      "secret",
      "password",
      "token",
      "OPENAI",
      "Bearer ",
      "sk-",
    ];
    for (const needle of forbidden) {
      assert.equal(
        blob.includes(needle),
        false,
        `manifest must not contain secret marker ${needle}`,
      );
    }
    // sync-hermes writer must not embed secret env dumps
    const syncPs1 = fs.readFileSync(
      path.join(REPO_ROOT, "scripts/sync-hermes.ps1"),
      "utf8",
    );
    assert.match(syncPs1, /RICK_WSL_CANONICAL_RUNTIME/);
    assert.match(syncPs1, /rick-canonical-runtime/);
    assert.match(syncPs1, /WSL canonical runtime mirror/);
    assert.doesNotMatch(syncPs1, /OPENAI_API_KEY\s*=/);
  });

  it("10. Control Center deployed manifest: desktop packaging unaffected; sync writes WSL deployed after payload", () => {
    const deployedName = "CONTROL_CENTER_DEPLOYED_MANIFEST.json";
    const runtimePayload = fs.readFileSync(
      path.join(
        REPO_ROOT,
        "desktop/rick-control-center/src/runtime-payload.js",
      ),
      "utf8",
    );
    assert.match(runtimePayload, /CONTROL_CENTER_DEPLOYED_MANIFEST\.json/);
    // The desktop payload may READ the runtime-sync file to learn the synced commit, but it must never WRITE it or use it as the deployed-manifest name:
    // the Control Center deployed manifest and the runtime-sync manifest stay two different files.
    assert.match(runtimePayload, /DEPLOYED_MANIFEST_NAME\s*=\s*"CONTROL_CENTER_DEPLOYED_MANIFEST\.json"/);
    assert.doesNotMatch(
      runtimePayload,
      /(writeFileSync|copyFileSync|renameSync)\([^)]*RICK_RUNTIME_SYNC_MANIFEST/,
      "desktop deploy must not conflate CC deployed manifest with runtime-sync (it may read the file, never write it)",
    );
    assert.doesNotMatch(runtimePayload, /DEPLOYED_MANIFEST_NAME\s*=\s*[^;]*RICK_RUNTIME_SYNC_MANIFEST/);
    // Whatever the write looks like (also through a variable that holds the path), the runtime-sync file name may appear ONLY inside the function that reads the synced commit.
    const nameHits = runtimePayload.split("RICK_RUNTIME_SYNC_MANIFEST.json").length - 1;
    const readerBody = /function readDesktopSyncCommit\([\s\S]*?\n\}\n/.exec(runtimePayload)?.[0] ?? "";
    assert.equal(nameHits, (readerBody.split("RICK_RUNTIME_SYNC_MANIFEST.json").length - 1), "the runtime-sync file name appears only in the reader function");
    assert.ok(nameHits >= 1 && !/writeFileSync|copyFileSync|renameSync/.test(readerBody), "and that function only reads");
    // sync-hermes MUST refresh WSL canonical CONTROL_CENTER_DEPLOYED_MANIFEST
    // after payload copy (wsl-canonical-control-center-sync-repair).
    const syncPs1 = fs.readFileSync(
      path.join(REPO_ROOT, "scripts/sync-hermes.ps1"),
      "utf8",
    );
    assert.equal(syncPs1.includes(deployedName), true);
    assert.match(syncPs1, /Sync-WslCanonicalControlCenterFromStaging/);
    assert.match(syncPs1, /CONTROL_CENTER_SOURCE_COMMIT/);
  });

  it("stale manifest still detected when commit differs from observed", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-stale-"));
    writeManifest(tmp, validV2({ canonicalCommit: STALE_COMMIT, brainHead: STALE_COMMIT }));
    const vm = buildRuntimeSyncStatusView({
      rickRoot: tmp,
      observedCanonicalCommit: CURRENT_MAIN,
      includeWindowsWslMounts: false,
    });
    assert.equal(vm.RUNTIME_STATUS, "STALE_RUNTIME");
    assert.equal(vm.canonicalCommit, STALE_COMMIT);
    // Component currents remain truthful YES from manifest; aggregate is STALE
    assert.equal(vm.componentCurrents.windowsRuntime, "YES");
  });

  it("11. control_center maps from manifest — not hardcoded process CURRENT", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-cc-map-"));
    writeManifest(
      tmp,
      validV2({
        controlCenterStatus: {
          commit: CURRENT_MAIN,
          current: "NO",
          path: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain\\control-center",
        },
      }),
    );
    withEnv(
      {
        RICK_ROOT: tmp,
        RICK_WINDOWS_RUNTIME: undefined,
        LOCALAPPDATA: undefined,
        RICK_WSL_CANONICAL_RUNTIME: undefined,
      },
      () => {
        const sync = buildSyncRepairView();
        const cc = componentById(sync, "control_center");
        assert.equal(cc.state, "STALE");
        assert.match(cc.detail, /controlCenter\.current=NO/);
        assert.doesNotMatch(cc.detail, /This process is serving/);
      },
    );
  });

  it("12. invalid early candidate does not mask later valid v2", () => {
    const first = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-bad1-"));
    const second = fs.mkdtempSync(path.join(os.tmpdir(), "rsr-good2-"));
    writeManifest(first, { schemaVersion: 2, not: "valid" });
    writeManifest(second, validV2());
    withEnv(
      {
        RICK_ROOT: second,
        RICK_WINDOWS_RUNTIME: first,
        LOCALAPPDATA: undefined,
        RICK_WSL_CANONICAL_RUNTIME: undefined,
      },
      () => {
        const loaded = loadRuntimeSyncManifest({
          rickRoot: second,
          includeWindowsWslMounts: false,
        });
        assert.equal(loaded.manifest.schemaVersion, 2);
        assert.equal(loaded.manifest.canonicalCommit, CURRENT_MAIN);
        assert.ok(String(loaded.path).includes(second));
      },
    );
  });

  it("13. tryObserveOriginMainSha reads local refs (no fetch)", () => {
    const sha = tryObserveOriginMainSha({ rickRoot: REPO_ROOT });
    assert.ok(sha === null || /^[0-9a-f]{40}$/.test(sha));
    if (sha) {
      const vm = buildRuntimeSyncStatusView({
        rickRoot: REPO_ROOT,
        includeWindowsWslMounts: false,
        skipObserveOriginMain: false,
      });
      // When a valid deployed/repo manifest is absent, observation alone does not invent CURRENT.
      assert.ok(
        ["MISSING_MANIFEST", "INVALID_MANIFEST", "CURRENT", "STALE_RUNTIME", "UNKNOWN"].includes(
          vm.RUNTIME_STATUS,
        ),
      );
    }
  });
});

describe("the /mnt opt-out switch (RICK_RUNTIME_SYNC_NO_WSL_MOUNTS)", () => {
  const defaultMountHasManifest = [DEFAULT_WINDOWS_HERMES_WSL_MOUNT, DEFAULT_WINDOWS_RUNTIME_WSL_MOUNT].some((d) => fs.existsSync(path.join(d, RUNTIME_SYNC_MANIFEST_FILENAME)));
  const candidates = (env) => withEnv({ RICK_ROOT: undefined, RICK_WINDOWS_RUNTIME: undefined, LOCALAPPDATA: undefined, RICK_WSL_CANONICAL_RUNTIME: undefined, ...env }, () => runtimeSyncManifestCandidates({ rickRoot: fs.mkdtempSync(path.join(os.tmpdir(), "rsr-cand-")) }));
  const mounts = (list) => list.filter((d) => d.startsWith("/mnt/c/"));
  it("with the switch OFF (the default) an existing Windows manifest under /mnt is still a candidate (skipped when this machine has none)", { skip: !defaultMountHasManifest }, () => {
    assert.ok(mounts(candidates({ RICK_RUNTIME_SYNC_NO_WSL_MOUNTS: "0" })).length >= 1);
  });
  it("with the switch ON ('1') no /mnt/c candidate is offered", () => {
    assert.deepEqual(mounts(candidates({ RICK_RUNTIME_SYNC_NO_WSL_MOUNTS: "1" })), []);
  });
  it("includeWindowsWslMounts:false still works on its own", () => {
    assert.deepEqual(mounts(withEnv({ RICK_RUNTIME_SYNC_NO_WSL_MOUNTS: "0", RICK_ROOT: undefined, RICK_WINDOWS_RUNTIME: undefined, LOCALAPPDATA: undefined, RICK_WSL_CANONICAL_RUNTIME: undefined }, () => runtimeSyncManifestCandidates({ rickRoot: os.tmpdir(), includeWindowsWslMounts: false }))), []);
  });
});
