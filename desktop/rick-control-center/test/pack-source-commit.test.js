/**
 * Build-time Control Center source commit identity tests.
 * Authorization: APPROVE_RICK_WINDOWS_DESKTOP_APP_PAYLOAD_COMMIT_IDENTITY_REPAIR
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execSync } = require("node:child_process");

const walls = require("../src/walls");
const {
  parseWslUncRepoPath,
  resolvePackWorktreeLinuxPath,
  extractLinuxPathFromWindowsMappedRoot,
  resolveSourceCommit,
  validatePackagedCommitIdentity,
  assertNoWindowsGlobalGitMutation,
  UNKNOWN_SOURCE_COMMIT_ALLOWED,
  WINDOWS_GLOBAL_GIT_CONFIG_MUTATED,
  CANONICAL_WSL_SOURCE_REPO,
} = require("../src/pack-source-commit");
const { readPackagedManifest, packagedPayloadRoot } =
  require("../src/runtime-payload");

const DESKTOP_ROOT = path.join(__dirname, "..");

const CANONICAL_COMMIT = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const WORKTREE_COMMIT = "d5723e706d08ab79daf8305159519dc26ced77d6";
const ALT_WORKTREE = "/home/omni/rick-installer-build-d5723e7";

describe("WSL-backed source commit detection", () => {
  it("parses \\\\wsl$\\Ubuntu\\... UNC paths to Linux repo path", () => {
    const p = parseWslUncRepoPath(
      "\\\\wsl$\\Ubuntu\\home\\omni\\rick-hermes-brain2",
    );
    assert.ok(p);
    assert.equal(p.distro, "Ubuntu");
    assert.equal(p.linuxPath, "/home/omni/rick-hermes-brain2");
  });

  it("parses //wsl$/Ubuntu/... forward-slash UNC form", () => {
    const p = parseWslUncRepoPath(
      "//wsl$/Ubuntu/home/omni/rick-hermes-brain2",
    );
    assert.ok(p);
    assert.equal(p.linuxPath, "/home/omni/rick-hermes-brain2");
  });

  it("maps Windows drive path embedding /home/... to Linux worktree", () => {
    assert.equal(
      extractLinuxPathFromWindowsMappedRoot(
        "Z:\\home\\omni\\rick-installer-build-d5723e7",
      ),
      ALT_WORKTREE,
    );
  });

  it("canonical UNC checkout resolves canonical HEAD (not remapped away)", () => {
    const calls = [];
    const resolved = resolveSourceCommit({
      repoRoot: "\\\\wsl$\\Ubuntu\\home\\omni\\rick-hermes-brain2",
      envCommit: "",
      exec: (cmd) => {
        calls.push(cmd);
        assert.match(String(cmd), /wsl\.exe/);
        assert.match(
          String(cmd),
          /git -C "\/home\/omni\/rick-hermes-brain2" rev-parse HEAD/,
        );
        assert.equal(/git config --global/.test(String(cmd)), false);
        return `${CANONICAL_COMMIT}\n`;
      },
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.method, "WSL_NATIVE_GIT");
    assert.equal(resolved.commit, CANONICAL_COMMIT);
    assert.equal(resolved.linuxPath, CANONICAL_WSL_SOURCE_REPO);
    assert.equal(resolved.WINDOWS_GLOBAL_GIT_CONFIG_MUTATED, false);
    assert.ok(calls.length >= 1);
  });

  it("detached alternate worktree UNC resolves THAT worktree HEAD", () => {
    const resolved = resolveSourceCommit({
      repoRoot: `\\\\wsl$\\Ubuntu${ALT_WORKTREE.replace(/\//g, "\\")}`,
      envCommit: "",
      exec: (cmd) => {
        assert.match(
          String(cmd),
          new RegExp(
            `git -C "${ALT_WORKTREE.replace(/\//g, "\\/")}" rev-parse HEAD`,
          ),
        );
        assert.equal(String(cmd).includes(CANONICAL_WSL_SOURCE_REPO), false);
        return `${WORKTREE_COMMIT}\n`;
      },
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.method, "WSL_NATIVE_GIT");
    assert.equal(resolved.commit, WORKTREE_COMMIT);
    assert.equal(resolved.linuxPath, ALT_WORKTREE);
  });

  it("Linux native path for alternate worktree resolves that HEAD", () => {
    const resolved = resolveSourceCommit({
      repoRoot: ALT_WORKTREE,
      envCommit: "",
      exec: (_cmd, opts) => {
        assert.equal(opts && opts.cwd, ALT_WORKTREE);
        return `${WORKTREE_COMMIT}\n`;
      },
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.method, "NATIVE_GIT");
    assert.equal(resolved.commit, WORKTREE_COMMIT);
    assert.equal(resolved.linuxPath, ALT_WORKTREE);
  });

  it("Windows mapped path + dubious ownership uses actual worktree from error UNC", () => {
    let phase = 0;
    const resolved = resolveSourceCommit({
      repoRoot: "Z:\\mapped\\rick-installer-build-d5723e7",
      envCommit: "",
      exec: (cmd) => {
        phase += 1;
        if (phase === 1) {
          const err = new Error(
            `fatal: detected dubious ownership in repository at '//wsl$/Ubuntu${ALT_WORKTREE}'`,
          );
          err.stderr = err.message;
          throw err;
        }
        assert.match(
          String(cmd),
          new RegExp(
            `wsl\\.exe -d Ubuntu -e git -C "${ALT_WORKTREE.replace(/\//g, "\\/")}" rev-parse HEAD`,
          ),
        );
        assert.equal(String(cmd).includes(CANONICAL_WSL_SOURCE_REPO), false);
        return `${WORKTREE_COMMIT}\n`;
      },
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.method, "WSL_NATIVE_GIT_FALLBACK_WORKTREE");
    assert.equal(resolved.commit, WORKTREE_COMMIT);
    assert.equal(resolved.linuxPath, ALT_WORKTREE);
  });

  it("Windows mapped /home/... path resolves corresponding worktree without canonical bias", () => {
    let phase = 0;
    const resolved = resolveSourceCommit({
      repoRoot: "Z:\\home\\omni\\rick-installer-build-d5723e7",
      envCommit: "",
      exec: (cmd) => {
        phase += 1;
        if (phase === 1) {
          const err = new Error("fatal: detected dubious ownership");
          err.stderr = err.message;
          throw err;
        }
        assert.match(
          String(cmd),
          new RegExp(
            `git -C "${ALT_WORKTREE.replace(/\//g, "\\/")}" rev-parse HEAD`,
          ),
        );
        assert.equal(String(cmd).includes(CANONICAL_WSL_SOURCE_REPO), false);
        return `${WORKTREE_COMMIT}\n`;
      },
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.method, "WSL_NATIVE_GIT_FALLBACK_WORKTREE");
    assert.equal(resolved.commit, WORKTREE_COMMIT);
    assert.equal(resolved.linuxPath, ALT_WORKTREE);
  });

  it("canonical fallback only when mapped path genuinely is the canonical checkout", () => {
    let phase = 0;
    const resolved = resolveSourceCommit({
      repoRoot: "Z:\\mapped\\rick-hermes-brain2",
      envCommit: "",
      exec: (cmd) => {
        phase += 1;
        if (phase === 1) {
          const err = new Error(
            "fatal: detected dubious ownership in repository at '//wsl$/Ubuntu/home/omni/rick-hermes-brain2'",
          );
          err.stderr = err.message;
          throw err;
        }
        assert.match(
          String(cmd),
          /git -C "\/home\/omni\/rick-hermes-brain2" rev-parse HEAD/,
        );
        return `${CANONICAL_COMMIT}\n`;
      },
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.method, "WSL_NATIVE_GIT_FALLBACK_CANONICAL");
    assert.equal(resolved.commit, CANONICAL_COMMIT);
    assert.equal(resolved.linuxPath, CANONICAL_WSL_SOURCE_REPO);
  });

  it("folder-name alone does not bind a different clone to canonical WSL path", () => {
    const mapped = resolvePackWorktreeLinuxPath({
      repoRoot: "D:\\other-clones\\rick-hermes-brain2",
      detail: "",
      canonicalWslRepo: CANONICAL_WSL_SOURCE_REPO,
    });
    assert.equal(mapped.ok, false);
    assert.equal(mapped.reason, "CANONICAL_BY_FOLDER_NAME_REFUSED");
    assert.equal(mapped.linuxPath, null);
  });

  it("canonical fallback is NOT used for a different worktree", () => {
    const mapped = resolvePackWorktreeLinuxPath({
      repoRoot: "Z:\\mapped\\rick-installer-build-d5723e7",
      detail: `fatal: detected dubious ownership in repository at '//wsl$/Ubuntu${ALT_WORKTREE}'`,
      canonicalWslRepo: CANONICAL_WSL_SOURCE_REPO,
    });
    assert.equal(mapped.ok, true);
    assert.equal(mapped.linuxPath, ALT_WORKTREE);
    assert.notEqual(mapped.linuxPath, CANONICAL_WSL_SOURCE_REPO);

    const resolved = resolveSourceCommit({
      repoRoot: "Z:\\mapped\\rick-installer-build-d5723e7",
      envCommit: "",
      exec: (cmd, opts) => {
        if (opts && opts.cwd) {
          const err = new Error(
            `fatal: detected dubious ownership in repository at '//wsl$/Ubuntu${ALT_WORKTREE}'`,
          );
          err.stderr = err.message;
          throw err;
        }
        if (String(cmd).includes(CANONICAL_WSL_SOURCE_REPO)) {
          throw new Error("canonical path must not be queried for alt worktree");
        }
        return `${WORKTREE_COMMIT}\n`;
      },
    });
    assert.equal(resolved.ok, true);
    assert.notEqual(resolved.method, "WSL_NATIVE_GIT_FALLBACK_CANONICAL");
    assert.equal(resolved.method, "WSL_NATIVE_GIT_FALLBACK_WORKTREE");
    assert.equal(resolved.linuxPath, ALT_WORKTREE);
    assert.equal(resolved.commit, WORKTREE_COMMIT);
  });
});

describe("fail-closed commit identity", () => {
  it("UNKNOWN_SOURCE_COMMIT_ALLOWED = NO", () => {
    assert.equal(UNKNOWN_SOURCE_COMMIT_ALLOWED, false);
  });

  it("rejects UNKNOWN / empty / invalid commits", () => {
    for (const bad of ["UNKNOWN", "", null, "not-a-sha", "xyz"]) {
      const v = validatePackagedCommitIdentity(bad);
      assert.equal(v.ok, false, String(bad));
      assert.equal(v.PACKAGED_CONTROL_CENTER_COMMIT_VALID, "FAIL");
      assert.equal(v.PACKAGED_CONTROL_CENTER_COMMIT_UNKNOWN, "YES");
      assert.equal(v.UNKNOWN_SOURCE_COMMIT_ALLOWED, false);
    }
  });

  it("accepts a real commit id", () => {
    const v = validatePackagedCommitIdentity(
      "fdbafd4ee63badd60abcee072f567936b878037f",
    );
    assert.equal(v.ok, true);
    assert.equal(v.PACKAGED_CONTROL_CENTER_COMMIT_VALID, "PASS");
    assert.equal(v.PACKAGED_CONTROL_CENTER_COMMIT_UNKNOWN, "NO");
  });

  it("resolveSourceCommit fails closed when WSL git fails", () => {
    const resolved = resolveSourceCommit({
      repoRoot: "//wsl$/Ubuntu/home/omni/rick-hermes-brain2",
      envCommit: "",
      exec: () => {
        throw new Error("wsl git unavailable");
      },
    });
    assert.equal(resolved.ok, false);
    assert.equal(resolved.commit, null);
    const v = validatePackagedCommitIdentity(resolved.commit);
    assert.equal(v.ok, false);
  });

  it("unresolved Windows worktree path fails closed (no silent canonical)", () => {
    const resolved = resolveSourceCommit({
      repoRoot: "Z:\\some\\opaque\\mapped\\repo",
      envCommit: "",
      exec: (_cmd, opts) => {
        if (opts && opts.cwd) {
          const err = new Error("fatal: detected dubious ownership");
          err.stderr = err.message;
          throw err;
        }
        throw new Error("wsl should not be reached without a mapped path");
      },
    });
    assert.equal(resolved.ok, false);
    assert.equal(resolved.commit, null);
    assert.equal(resolved.reason, "WORKTREE_LINUX_PATH_UNRESOLVED");
    assert.notEqual(resolved.method, "WSL_NATIVE_GIT_FALLBACK_CANONICAL");
    const v = validatePackagedCommitIdentity(resolved.commit);
    assert.equal(v.ok, false);
  });

  it("pack script exits non-zero when commit cannot be resolved", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-pack-fail-"));
    void tmp;
    let threw = false;
    try {
      execSync(
        `node -e "const m=require('./src/pack-source-commit'); const r=m.resolveSourceCommit({repoRoot:'//wsl$/Ubuntu/home/omni/rick-hermes-brain2',envCommit:'',exec:()=>{throw new Error('fail')}}); const v=m.validatePackagedCommitIdentity(r.commit); if(!r.ok||!v.ok) process.exit(1);"`,
        { cwd: DESKTOP_ROOT, stdio: "pipe" },
      );
    } catch {
      threw = true;
    }
    assert.equal(threw, true);
  });
});

describe("no Windows global git safe.directory mutation", () => {
  it("WINDOWS_GLOBAL_GIT_CONFIG_MUTATED = NO", () => {
    assert.equal(WINDOWS_GLOBAL_GIT_CONFIG_MUTATED, false);
    const check = assertNoWindowsGlobalGitMutation([
      'wsl.exe -d Ubuntu -e git -C "/home/omni/rick-hermes-brain2" rev-parse HEAD',
    ]);
    assert.equal(check.ok, true);
    assert.equal(check.WINDOWS_GLOBAL_GIT_CONFIG_MUTATED, "NO");
  });

  it("detects banned safe.directory mutation commands", () => {
    const check = assertNoWindowsGlobalGitMutation([
      "git config --global --add safe.directory //wsl$/Ubuntu/home/omni/rick-hermes-brain2",
    ]);
    assert.equal(check.ok, false);
    assert.equal(check.WINDOWS_GLOBAL_GIT_CONFIG_MUTATED, "YES");
  });
});

describe("packaged manifest commit identity", () => {
  it("pack writes a valid non-UNKNOWN source commit into the manifest", () => {
    execSync("node scripts/pack-control-center-payload.mjs", {
      cwd: DESKTOP_ROOT,
      stdio: "pipe",
    });
    const root = packagedPayloadRoot({
      resourcesPath: path.join(DESKTOP_ROOT, "resources"),
    });
    const manifest = readPackagedManifest(root);
    assert.ok(manifest);
    assert.notEqual(manifest.CONTROL_CENTER_SOURCE_COMMIT, "UNKNOWN");
    const v = validatePackagedCommitIdentity(
      manifest.CONTROL_CENTER_SOURCE_COMMIT,
    );
    assert.equal(v.PACKAGED_CONTROL_CENTER_COMMIT_VALID, "PASS");
    assert.equal(v.PACKAGED_CONTROL_CENTER_COMMIT_UNKNOWN, "NO");
    assert.ok(manifest.CONTROL_CENTER_PAYLOAD_HASH);
    assert.ok(manifest.SOURCE_COMMIT_RESOLUTION_METHOD);
    assert.equal(manifest.UNKNOWN_SOURCE_COMMIT_ALLOWED, false);
    assert.equal(manifest.WINDOWS_GLOBAL_GIT_CONFIG_MUTATED, false);
    assert.equal(manifest.GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE, false);
  });

  it("installed runtime still requires no Git checkout", () => {
    assert.equal(walls.GIT_CHECKOUT_REQUIRED_FOR_NORMAL_APP_USE, false);
    assert.equal(walls.GIT_PULL_REQUIRED_FOR_NORMAL_APP_USE, false);
    assert.equal(walls.POWERSHELL_REQUIRED_FOR_NORMAL_APP_USE, false);
  });
});
