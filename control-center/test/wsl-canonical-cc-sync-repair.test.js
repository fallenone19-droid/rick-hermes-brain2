/**
 * WSL canonical Control Center sync repair — focused regressions.
 * Stage: wsl-canonical-control-center-sync-repair
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  deployWslCanonicalControlCenterFromStaging,
  verifyFinalCanonicalSync,
  analyzeSyncHermesWslCcCopy,
  samplePayloadHashes,
  hashesMatchWherePresent,
  CONTROL_CENTER_DEPLOYED_MANIFEST,
  RUNTIME_SYNC_MANIFEST,
  DEFAULT_WSL_CANONICAL_CONTROL_CENTER,
} from "../lib/wsl-canonical-cc-sync.js";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const OLD_COMMIT = "d3b90b7a5ea3a50fb41531bdc67fd6f80452d9c0";
const NEW_COMMIT = "0728d67cc59b2955aed63024d5abc3dcb1cf13b3";

function writeRuntimeManifest(root, commit) {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(
    path.join(root, RUNTIME_SYNC_MANIFEST),
    JSON.stringify(
      {
        schemaVersion: 2,
        canonicalCommit: commit,
        gitPullAllowedInWindowsRuntime: false,
      },
      null,
      2,
    ),
    "utf8",
  );
}

function seedOldCanonicalCc(liveCc, commit) {
  fs.mkdirSync(path.join(liveCc, "lib", "local-diagnostics"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(liveCc, "public"), { recursive: true });
  fs.mkdirSync(path.join(liveCc, "data"), { recursive: true });
  fs.writeFileSync(path.join(liveCc, "server.js"), "OLD_SERVER\n", "utf8");
  fs.writeFileSync(path.join(liveCc, "package.json"), '{"name":"old"}\n', "utf8");
  fs.writeFileSync(path.join(liveCc, "lib", "rick-chat.js"), "OLD_CHAT\n", "utf8");
  fs.writeFileSync(
    path.join(liveCc, "lib", "local-diagnostics", "chat.js"),
    "OLD_DIAG\n",
    "utf8",
  );
  // Intentionally missing llm-provenance-guard.js (PR #357 era)
  fs.writeFileSync(
    path.join(liveCc, "data", "marker.txt"),
    "RUNTIME_DATA_PRESERVE\n",
    "utf8",
  );
  fs.writeFileSync(path.join(liveCc, ".env"), "SECRET=keep-me\n", "utf8");
  fs.mkdirSync(path.join(liveCc, "node_modules", "left-pad"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(liveCc, "node_modules", "left-pad", "index.js"),
    "module.exports=1\n",
    "utf8",
  );
  fs.mkdirSync(path.join(liveCc, "logs"), { recursive: true });
  fs.writeFileSync(path.join(liveCc, "logs", "cc.log"), "old-log\n", "utf8");
  fs.writeFileSync(
    path.join(liveCc, CONTROL_CENTER_DEPLOYED_MANIFEST),
    JSON.stringify(
      {
        schemaVersion: 1,
        CONTROL_CENTER_SOURCE_COMMIT: commit,
        CONTROL_CENTER_PAYLOAD_HASH: "oldhash",
        deployedAt: "2026-09-23T00:00:00.000Z",
        preserved: [],
      },
      null,
      2,
    ),
    "utf8",
  );
}

function seedNewStagingCc(stagingCc) {
  fs.mkdirSync(path.join(stagingCc, "lib", "local-diagnostics"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(stagingCc, "migrations"), { recursive: true });
  fs.mkdirSync(path.join(stagingCc, "public"), { recursive: true });
  fs.writeFileSync(path.join(stagingCc, "server.js"), "NEW_SERVER_PR358\n", "utf8");
  fs.writeFileSync(
    path.join(stagingCc, "package.json"),
    '{"name":"rick-control-center"}\n',
    "utf8",
  );
  fs.writeFileSync(path.join(stagingCc, "README.md"), "cc\n", "utf8");
  fs.writeFileSync(
    path.join(stagingCc, "lib", "rick-chat.js"),
    "NEW_CHAT_PROVENANCE\n",
    "utf8",
  );
  fs.writeFileSync(
    path.join(stagingCc, "lib", "local-diagnostics", "chat.js"),
    "NEW_DIAG_HINT\n",
    "utf8",
  );
  fs.writeFileSync(
    path.join(stagingCc, "lib", "llm-provenance-guard.js"),
    "export function assertProvenance(){}\n",
    "utf8",
  );
  fs.writeFileSync(path.join(stagingCc, "public", "app.js"), "new\n", "utf8");
  // Should never be deployed from source
  fs.mkdirSync(path.join(stagingCc, "tests"), { recursive: true });
  fs.writeFileSync(path.join(stagingCc, "tests", "x.js"), "nope\n", "utf8");
  fs.mkdirSync(path.join(stagingCc, "node_modules", "evil"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(stagingCc, "node_modules", "evil", "x.js"),
    "evil\n",
    "utf8",
  );
}

describe("wsl-canonical-control-center-sync-repair", () => {
  it("0. sync-hermes implements WSL CC copy + fail-closed verify (static)", () => {
    const src = fs.readFileSync(
      path.join(REPO_ROOT, "scripts/sync-hermes.ps1"),
      "utf8",
    );
    const a = analyzeSyncHermesWslCcCopy(src);
    assert.equal(a.implemented, true);
    assert.equal(a.hasDeployedManifestWrite, true);
    assert.equal(a.hasFinalVerificationGate, true);
    assert.equal(a.refusesPassOnWslCcFailure, true);
    assert.equal(a.noWindowsRuntimeGitPull, true);
    assert.equal(a.findings.length, 0, a.findings.join(", "));
    assert.match(src, /Sync-WslCanonicalControlCenterFromStaging/);
    assert.match(src, /rick-canonical-runtime\/control-center/);
    assert.match(src, /CONTROL_CENTER_DEPLOYED_MANIFEST\.json/);
    assert.match(src, /WSL_CANONICAL_CC_COPY_FAILED/);
    assert.match(src, /WSL_CANONICAL_CC_VERIFY_FAILED/);
    assert.match(src, /FINAL_SYNC_VERIFICATION/);
    assert.match(src, /GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO/);
    assert.doesNotMatch(
      src,
      /(?:^|[\r\n;&|])\s*(?:&\s*)?git(?:\.exe)?(?:\s+-C\s+\S+)?\s+pull\b/im,
    );
    // Destination call sites
    assert.ok(src.includes(DEFAULT_WSL_CANONICAL_CONTROL_CENTER) || src.includes("$WslCanonicalControlCenter"));
  });

  it("1. regression: new file + changed files propagate; deployed manifest = NEW_COMMIT", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wsl-cc-sync-"));
    const stagingCc = path.join(tmp, "staging", "control-center");
    const liveCc = path.join(tmp, "rick-canonical-runtime", "control-center");
    seedOldCanonicalCc(liveCc, OLD_COMMIT);
    seedNewStagingCc(stagingCc);

    const beforeDeployed = JSON.parse(
      fs.readFileSync(path.join(liveCc, CONTROL_CENTER_DEPLOYED_MANIFEST), "utf8"),
    );
    assert.equal(beforeDeployed.CONTROL_CENTER_SOURCE_COMMIT, OLD_COMMIT);
    assert.equal(
      fs.existsSync(path.join(liveCc, "lib", "llm-provenance-guard.js")),
      false,
    );

    const result = deployWslCanonicalControlCenterFromStaging({
      sourceControlCenter: stagingCc,
      destinationControlCenter: liveCc,
      sourceCommit: NEW_COMMIT,
    });
    assert.equal(result.ok, true, result.ok ? "" : result.detail);
    assert.equal(result.sourceCommit, NEW_COMMIT);

    assert.equal(
      fs.existsSync(path.join(liveCc, "lib", "llm-provenance-guard.js")),
      true,
      "new file must exist in canonical runtime",
    );
    assert.equal(
      fs.readFileSync(path.join(liveCc, "lib", "rick-chat.js"), "utf8"),
      "NEW_CHAT_PROVENANCE\n",
    );
    assert.equal(
      fs.readFileSync(
        path.join(liveCc, "lib", "local-diagnostics", "chat.js"),
        "utf8",
      ),
      "NEW_DIAG_HINT\n",
    );

    const srcHashes = samplePayloadHashes(stagingCc);
    const dstHashes = samplePayloadHashes(liveCc);
    const hashCheck = hashesMatchWherePresent(srcHashes, dstHashes);
    assert.equal(hashCheck.ok, true, hashCheck.mismatches.join("; "));

    const deployed = JSON.parse(
      fs.readFileSync(path.join(liveCc, CONTROL_CENTER_DEPLOYED_MANIFEST), "utf8"),
    );
    assert.equal(deployed.CONTROL_CENTER_SOURCE_COMMIT, NEW_COMMIT);
    assert.equal(deployed.deploySource, "canonical_sync_staging");
    assert.equal(deployed.GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME, false);
    assert.ok(deployed.CONTROL_CENTER_PAYLOAD_HASH);
    assert.equal(fs.existsSync(path.join(liveCc, "tests")), false);
  });

  it("2. failure test: copy failure fails closed; deployed manifest not promoted", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wsl-cc-fail-"));
    const stagingCc = path.join(tmp, "staging", "control-center");
    const liveCc = path.join(tmp, "rick-canonical-runtime", "control-center");
    seedOldCanonicalCc(liveCc, OLD_COMMIT);
    seedNewStagingCc(stagingCc);

    const result = deployWslCanonicalControlCenterFromStaging({
      sourceControlCenter: stagingCc,
      destinationControlCenter: liveCc,
      sourceCommit: NEW_COMMIT,
      simulateCopyFailure: true,
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, "WSL_CANONICAL_CC_COPY_FAILED");

    const deployed = JSON.parse(
      fs.readFileSync(path.join(liveCc, CONTROL_CENTER_DEPLOYED_MANIFEST), "utf8"),
    );
    assert.equal(
      deployed.CONTROL_CENTER_SOURCE_COMMIT,
      OLD_COMMIT,
      "must not falsely promote deployed manifest",
    );
    assert.equal(
      fs.existsSync(path.join(liveCc, "lib", "llm-provenance-guard.js")),
      false,
    );
    assert.equal(
      fs.readFileSync(path.join(liveCc, "lib", "rick-chat.js"), "utf8"),
      "OLD_CHAT\n",
    );
  });

  it("3. preservation: data / .env / node_modules / logs survive sync", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wsl-cc-preserve-"));
    const stagingCc = path.join(tmp, "staging", "control-center");
    const liveCc = path.join(tmp, "rick-canonical-runtime", "control-center");
    seedOldCanonicalCc(liveCc, OLD_COMMIT);
    seedNewStagingCc(stagingCc);
    fs.writeFileSync(
      path.join(liveCc, ".env.production"),
      "PROD=1\n",
      "utf8",
    );

    const result = deployWslCanonicalControlCenterFromStaging({
      sourceControlCenter: stagingCc,
      destinationControlCenter: liveCc,
      sourceCommit: NEW_COMMIT,
    });
    assert.equal(result.ok, true, result.ok ? "" : result.detail);
    assert.ok(result.preserved.includes("data"));
    assert.ok(result.preserved.includes(".env"));
    assert.ok(result.preserved.includes("node_modules"));
    assert.ok(result.preserved.includes("logs"));
    assert.ok(result.preserved.includes(".env.production"));

    assert.equal(
      fs.readFileSync(path.join(liveCc, "data", "marker.txt"), "utf8"),
      "RUNTIME_DATA_PRESERVE\n",
    );
    assert.equal(
      fs.readFileSync(path.join(liveCc, ".env"), "utf8"),
      "SECRET=keep-me\n",
    );
    assert.equal(
      fs.readFileSync(
        path.join(liveCc, "node_modules", "left-pad", "index.js"),
        "utf8",
      ),
      "module.exports=1\n",
    );
    assert.equal(
      fs.readFileSync(path.join(liveCc, "logs", "cc.log"), "utf8"),
      "old-log\n",
    );
    assert.equal(
      fs.existsSync(path.join(liveCc, "node_modules", "evil")),
      false,
      "source node_modules must not overwrite runtime node_modules tree via deploy payload",
    );
  });

  it("4. final verify fail-closed: stale WSL CC cannot PASS", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wsl-cc-verify-"));
    const windows = path.join(tmp, "windows");
    const hermes = path.join(tmp, "hermes");
    const wslRuntime = path.join(tmp, "rick-canonical-runtime");
    const stagingCc = path.join(tmp, "staging", "control-center");
    const liveCc = path.join(wslRuntime, "control-center");

    seedNewStagingCc(stagingCc);
    seedOldCanonicalCc(liveCc, OLD_COMMIT);
    writeRuntimeManifest(windows, NEW_COMMIT);
    writeRuntimeManifest(hermes, NEW_COMMIT);
    writeRuntimeManifest(wslRuntime, NEW_COMMIT);

    // Manifests current, but WSL CC payload + deployed manifest still OLD
    const v = verifyFinalCanonicalSync({
      expectedCommit: NEW_COMMIT,
      windowsRuntimeRoot: windows,
      hermesHomeRoot: hermes,
      wslCanonicalRuntimeRoot: wslRuntime,
      sourceControlCenter: stagingCc,
    });
    assert.equal(v.ok, false);
    assert.ok(
      v.failures.some((f) => f.includes("WSL_DEPLOYED_CC_COMMIT_MISMATCH")),
    );
    assert.ok(v.failures.some((f) => f.includes("WSL_CC_SAMPLE_HASH")));
  });

  it("5. final verify PASS only when payload + all manifests match", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wsl-cc-pass-"));
    const windows = path.join(tmp, "windows");
    const hermes = path.join(tmp, "hermes");
    const wslRuntime = path.join(tmp, "rick-canonical-runtime");
    const stagingCc = path.join(tmp, "staging", "control-center");
    const liveCc = path.join(wslRuntime, "control-center");

    seedOldCanonicalCc(liveCc, OLD_COMMIT);
    seedNewStagingCc(stagingCc);
    const dep = deployWslCanonicalControlCenterFromStaging({
      sourceControlCenter: stagingCc,
      destinationControlCenter: liveCc,
      sourceCommit: NEW_COMMIT,
    });
    assert.equal(dep.ok, true);

    writeRuntimeManifest(windows, NEW_COMMIT);
    writeRuntimeManifest(hermes, NEW_COMMIT);
    writeRuntimeManifest(wslRuntime, NEW_COMMIT);

    const v = verifyFinalCanonicalSync({
      expectedCommit: NEW_COMMIT,
      windowsRuntimeRoot: windows,
      hermesHomeRoot: hermes,
      wslCanonicalRuntimeRoot: wslRuntime,
      sourceControlCenter: stagingCc,
      expectPreservedPaths: ["data/marker.txt", ".env"],
    });
    assert.equal(v.ok, true, v.failures.join("; "));
    assert.equal(v.wslDeployedCcCommit, NEW_COMMIT);
    assert.equal(v.sampleHashesOk, true);
    assert.equal(v.preservationOk, true);
  });

  it("6. Windows runtime remains destination-only; no git pull in sync scripts", () => {
    const sync = fs.readFileSync(
      path.join(REPO_ROOT, "scripts/sync-hermes.ps1"),
      "utf8",
    );
    const boot = fs.readFileSync(
      path.join(REPO_ROOT, "scripts/rick-canonical-sync.ps1"),
      "utf8",
    );
    assert.match(sync, /GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO/);
    assert.match(boot, /GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO/);
    // Prohibit actual git-pull invocations (instructional "do not git pull" text is OK)
    assert.doesNotMatch(
      sync,
      /(?:^|[\r\n;&|])\s*(?:&\s*)?git(?:\.exe)?(?:\s+-C\s+\S+)?\s+pull\b/im,
    );
    assert.doesNotMatch(
      boot,
      /(?:^|[\r\n;&|])\s*(?:&\s*)?git(?:\.exe)?(?:\s+-C\s+\S+)?\s+pull\b/im,
    );
    assert.match(sync, /gitPullAllowedInWindowsRuntime = \$false/);
    assert.match(sync, /destination only/i);
    assert.match(
      sync,
      /WSL_CANONICAL_CC_COPY_SOURCE|Sync-WslCanonicalControlCenterFromStaging/,
    );
  });

  it("7. PR #358 provenance files remain present in repo source", () => {
    const guard = path.join(
      REPO_ROOT,
      "control-center/lib/llm-provenance-guard.js",
    );
    const chat = path.join(REPO_ROOT, "control-center/lib/rick-chat.js");
    const diag = path.join(
      REPO_ROOT,
      "control-center/lib/local-diagnostics/chat.js",
    );
    assert.ok(fs.existsSync(guard));
    assert.ok(fs.existsSync(chat));
    assert.ok(fs.existsSync(diag));
    const guardSrc = fs.readFileSync(guard, "utf8");
    const chatSrc = fs.readFileSync(chat, "utf8");
    const diagSrc = fs.readFileSync(diag, "utf8");
    assert.match(guardSrc, /provenance/i);
    assert.match(chatSrc, /provenance|llm-provenance-guard/i);
    assert.match(diagSrc, /system hint|provenance|diagnostic/i);
  });

  it("8. retired 2026-12-22: a destination whose runtime root is a git checkout is refused (deploy with git pull instead)", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cc-sync-checkout-"));
    fs.mkdirSync(path.join(root, ".git"));
    fs.mkdirSync(path.join(root, "control-center"));
    assert.throws(
      () => deployWslCanonicalControlCenterFromStaging({ sourceControlCenter: root, destinationControlCenter: path.join(root, "control-center"), sourceCommit: "a".repeat(40) }),
      /RUNTIME_IS_GIT_CHECKOUT.*pull --ff-only origin main/,
    );
    fs.rmSync(root, { recursive: true, force: true });
  });
});
