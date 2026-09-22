/**
 * Build-time source commit identity for Control Center payload packaging.
 * Authorization: APPROVE_RICK_WINDOWS_DESKTOP_APP_PAYLOAD_COMMIT_IDENTITY_REPAIR
 *
 * Supports Windows Node packaging from a mapped WSL Git checkout without
 * mutating Windows Git safe.directory. Fail-closed: UNKNOWN is never allowed.
 *
 * Commit identity ALWAYS comes from the actual source worktree being packaged.
 * Canonical checkout path is used only when that worktree IS the canonical path.
 *
 * Installed runtime does NOT use this module — build-time only.
 */
"use strict";

const { execSync } = require("node:child_process");

const UNKNOWN_SOURCE_COMMIT_ALLOWED = false;
const WINDOWS_GLOBAL_GIT_CONFIG_MUTATED = false;

/** Canonical WSL development source checkout (not the installed runtime). */
const CANONICAL_WSL_SOURCE_REPO = "/home/omni/rick-hermes-brain2";
const DEFAULT_WSL_DISTRO = "Ubuntu";

const COMMIT_RE = /^[0-9a-f]{7,40}$/i;

function isValidCommitId(value) {
  return typeof value === "string" && COMMIT_RE.test(value.trim());
}

function normalizeCommitId(value) {
  if (!isValidCommitId(value)) return null;
  return value.trim().toLowerCase();
}

function normalizeLinuxPath(p) {
  return String(p || "")
    .replace(/\\/g, "/")
    .replace(/\/+$/, "");
}

function pathsEqualLinux(a, b) {
  return normalizeLinuxPath(a).toLowerCase() === normalizeLinuxPath(b).toLowerCase();
}

/**
 * Detect WSL UNC / mapped paths used when Windows Node runs against a WSL repo.
 * Examples:
 *   \\wsl$\Ubuntu\home\omni\rick-hermes-brain2  →  //wsl$/Ubuntu/home/omni/...
 *   \\wsl.localhost\Ubuntu\home\omni\rick-hermes-brain2
 */
function parseWslUncRepoPath(repoRoot) {
  const asFwd = String(repoRoot || "").replace(/\\/g, "/");
  // \\wsl$\Distro\...  →  //wsl$/Distro/...
  // \\wsl.localhost\Distro\... → //wsl.localhost/Distro/...
  const m = asFwd.match(/^\/\/(?:wsl\$|wsl\.localhost)\/([^/]+)\/(.+)$/i);
  if (!m) return null;
  const distro = m[1];
  const rest = m[2].replace(/\/+$/, "");
  const linuxPath = rest.startsWith("/") ? rest : `/${rest}`;
  return { distro, linuxPath, method: "WSL_UNC_MAPPED" };
}

/**
 * Extract a WSL UNC linux path embedded in git error text, e.g.
 *   fatal: detected dubious ownership in repository at '//wsl$/Ubuntu/home/omni/...'
 */
function parseWslUncFromText(text) {
  const asFwd = String(text || "").replace(/\\/g, "/");
  const m = asFwd.match(
    /\/\/(?:wsl\$|wsl\.localhost)\/([^/\s"'<>]+)\/([^\s"'<>]+)/i,
  );
  if (!m) return null;
  const distro = m[1];
  const rest = m[2].replace(/\/+$/, "");
  const linuxPath = rest.startsWith("/") ? rest : `/${rest}`;
  return { distro, linuxPath };
}

/**
 * Map a Windows drive-letter path that embeds a Linux home path, e.g.
 *   Z:\home\omni\rick-installer-build-d5723e7 → /home/omni/rick-installer-build-d5723e7
 */
function extractLinuxPathFromWindowsMappedRoot(repoRoot) {
  const asFwd = normalizeLinuxPath(repoRoot);
  const m = asFwd.match(/^[A-Za-z]:(\/home\/.+)$/);
  if (m) return m[1];
  const idx = asFwd.search(/\/home\//i);
  if (/^[A-Za-z]:/.test(asFwd) && idx >= 0) {
    return asFwd.slice(idx);
  }
  return null;
}

/**
 * Resolve the Linux worktree path that WSL git should use for this pack source.
 * Never substitutes the canonical checkout unless repoRoot/detail actually refer to it.
 */
function resolvePackWorktreeLinuxPath({
  repoRoot,
  detail,
  canonicalWslRepo = CANONICAL_WSL_SOURCE_REPO,
}) {
  if (repoRoot && isLikelyLinuxRepoPath(repoRoot)) {
    return {
      ok: true,
      linuxPath: normalizeLinuxPath(repoRoot),
      distro: null,
      source: "LINUX_REPO_ROOT",
    };
  }

  const uncRoot = parseWslUncRepoPath(repoRoot);
  if (uncRoot) {
    return {
      ok: true,
      linuxPath: normalizeLinuxPath(uncRoot.linuxPath),
      distro: uncRoot.distro,
      source: "UNC_REPO_ROOT",
    };
  }

  const fromMapped = extractLinuxPathFromWindowsMappedRoot(repoRoot);
  if (fromMapped) {
    return {
      ok: true,
      linuxPath: normalizeLinuxPath(fromMapped),
      distro: null,
      source: "WINDOWS_MAPPED_HOME_PATH",
    };
  }

  const fromDetail = parseWslUncFromText(detail);
  if (fromDetail) {
    return {
      ok: true,
      linuxPath: normalizeLinuxPath(fromDetail.linuxPath),
      distro: fromDetail.distro,
      source: "ERROR_DETAIL_UNC",
    };
  }

  // Last resort: Windows path whose final segment is the canonical repo folder name
  // and no other worktree path was discoverable — only then treat as canonical.
  const asFwd = normalizeLinuxPath(repoRoot);
  if (/\/rick-hermes-brain2$/i.test(asFwd)) {
    return {
      ok: true,
      linuxPath: normalizeLinuxPath(canonicalWslRepo),
      distro: null,
      source: "CANONICAL_BY_FOLDER_NAME",
    };
  }

  return {
    ok: false,
    linuxPath: null,
    distro: null,
    source: "UNRESOLVED",
    reason: "WORKTREE_LINUX_PATH_UNRESOLVED",
  };
}

function isLikelyLinuxRepoPath(repoRoot) {
  const p = String(repoRoot || "").replace(/\\/g, "/");
  return p.startsWith("/home/") || p.startsWith("/Users/") || p.startsWith("/opt/");
}

function defaultExec(command, opts = {}) {
  return execSync(command, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  });
}

function runWslGitRevParse({ distro, linuxPath, exec }) {
  if (!linuxPath || linuxPath.includes("..") || !linuxPath.startsWith("/")) {
    return { ok: false, reason: "INVALID_LINUX_PATH" };
  }
  if (!distro || /[^A-Za-z0-9._-]/.test(distro)) {
    return { ok: false, reason: "INVALID_WSL_DISTRO" };
  }
  try {
    // Build-time only. Do not invoke git config --global.
    const cmd = `wsl.exe -d ${distro} -e git -C "${linuxPath}" rev-parse HEAD`;
    const out = String(exec(cmd, { shell: true }))
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .pop();
    const commit = normalizeCommitId(out);
    if (!commit) {
      return { ok: false, reason: "INVALID_WSL_COMMIT", detail: out };
    }
    return { ok: true, commit };
  } catch (err) {
    return {
      ok: false,
      reason: "WSL_GIT_FAILED",
      detail: String(err && err.stderr ? err.stderr : err.message || err).slice(
        0,
        500,
      ),
    };
  }
}

function runNativeGitRevParse({ repoRoot, exec }) {
  try {
    const out = String(exec("git rev-parse HEAD", { cwd: repoRoot, shell: true }))
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .pop();
    const commit = normalizeCommitId(out);
    if (!commit) {
      return { ok: false, reason: "INVALID_NATIVE_COMMIT", detail: out };
    }
    return { ok: true, commit };
  } catch (err) {
    return {
      ok: false,
      reason: "NATIVE_GIT_FAILED",
      detail: String(err && err.stderr ? err.stderr : err.message || err).slice(
        0,
        500,
      ),
    };
  }
}

/**
 * Resolve git HEAD without mutating global Git config.
 * Prefer WSL-native git for UNC-mapped WSL checkouts.
 * Always target the actual packaging worktree — never a different checkout.
 */
function resolveSourceCommit(opts = {}) {
  const repoRoot = opts.repoRoot;
  const envCommit = opts.envCommit ?? process.env.RICK_PACKAGED_COMMIT;
  const exec = opts.exec || defaultExec;
  const wslDistro = opts.wslDistro || DEFAULT_WSL_DISTRO;
  const canonicalWslRepo = opts.canonicalWslRepo || CANONICAL_WSL_SOURCE_REPO;

  if (envCommit != null && String(envCommit).length > 0) {
    const normalized = normalizeCommitId(envCommit);
    if (!normalized) {
      return {
        ok: false,
        commit: null,
        method: "ENV_RICK_PACKAGED_COMMIT",
        reason: "INVALID_ENV_COMMIT",
        WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
      };
    }
    return {
      ok: true,
      commit: normalized,
      method: "ENV_RICK_PACKAGED_COMMIT",
      WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
    };
  }

  const unc = parseWslUncRepoPath(repoRoot);
  if (unc) {
    const linuxPath = normalizeLinuxPath(unc.linuxPath);
    const distro = unc.distro || wslDistro;
    const resolved = runWslGitRevParse({ distro, linuxPath, exec });
    if (resolved.ok) {
      return {
        ok: true,
        commit: resolved.commit,
        method: "WSL_NATIVE_GIT",
        linuxPath,
        distro,
        WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
      };
    }
    return {
      ok: false,
      commit: null,
      method: "WSL_NATIVE_GIT",
      reason: resolved.reason || "WSL_GIT_FAILED",
      detail: resolved.detail || null,
      linuxPath,
      WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
    };
  }

  if (repoRoot && isLikelyLinuxRepoPath(repoRoot)) {
    const resolved = runNativeGitRevParse({ repoRoot, exec });
    if (resolved.ok) {
      return {
        ok: true,
        commit: resolved.commit,
        method: "NATIVE_GIT",
        linuxPath: normalizeLinuxPath(repoRoot),
        WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
      };
    }
    return {
      ok: false,
      commit: null,
      method: "NATIVE_GIT",
      reason: resolved.reason,
      detail: resolved.detail || null,
      WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
    };
  }

  if (repoRoot) {
    const resolved = runNativeGitRevParse({ repoRoot, exec });
    if (resolved.ok) {
      return {
        ok: true,
        commit: resolved.commit,
        method: "NATIVE_GIT",
        WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
      };
    }
    const detail = resolved.detail || "";
    if (
      /dubious ownership|\/\/wsl\$|wsl\.localhost/i.test(detail) ||
      /wsl\$/i.test(String(repoRoot))
    ) {
      const mapped = resolvePackWorktreeLinuxPath({
        repoRoot,
        detail,
        canonicalWslRepo,
      });
      if (!mapped.ok || !mapped.linuxPath) {
        return {
          ok: false,
          commit: null,
          method: "WSL_NATIVE_GIT_FALLBACK_WORKTREE",
          reason: mapped.reason || "WORKTREE_LINUX_PATH_UNRESOLVED",
          detail,
          WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
        };
      }
      const linuxPath = mapped.linuxPath;
      const distro = mapped.distro || wslDistro;
      const isCanonical = pathsEqualLinux(linuxPath, canonicalWslRepo);
      const method = isCanonical
        ? "WSL_NATIVE_GIT_FALLBACK_CANONICAL"
        : "WSL_NATIVE_GIT_FALLBACK_WORKTREE";
      const wsl = runWslGitRevParse({
        distro,
        linuxPath,
        exec,
      });
      if (wsl.ok) {
        return {
          ok: true,
          commit: wsl.commit,
          method,
          linuxPath,
          distro,
          worktreeSource: mapped.source,
          WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
        };
      }
      return {
        ok: false,
        commit: null,
        method,
        reason: wsl.reason || "WSL_GIT_FAILED",
        detail: wsl.detail || detail,
        linuxPath,
        WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
      };
    }
    return {
      ok: false,
      commit: null,
      method: "NATIVE_GIT",
      reason: resolved.reason,
      detail,
      WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
    };
  }

  return {
    ok: false,
    commit: null,
    method: "NONE",
    reason: "REPO_ROOT_MISSING",
    WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: false,
  };
}

function validatePackagedCommitIdentity(commit) {
  if (!commit || commit === "UNKNOWN" || !isValidCommitId(commit)) {
    return {
      ok: false,
      PACKAGED_CONTROL_CENTER_COMMIT_VALID: "FAIL",
      PACKAGED_CONTROL_CENTER_COMMIT_UNKNOWN: commit === "UNKNOWN" ? "YES" : "YES",
      UNKNOWN_SOURCE_COMMIT_ALLOWED: UNKNOWN_SOURCE_COMMIT_ALLOWED,
    };
  }
  return {
    ok: true,
    PACKAGED_CONTROL_CENTER_COMMIT_VALID: "PASS",
    PACKAGED_CONTROL_CENTER_COMMIT_UNKNOWN: "NO",
    UNKNOWN_SOURCE_COMMIT_ALLOWED: UNKNOWN_SOURCE_COMMIT_ALLOWED,
  };
}

/**
 * Assert packaging will not mutate Windows global git config.
 */
function assertNoWindowsGlobalGitMutation(commandsRun = []) {
  const banned = commandsRun.some((c) =>
    /git\s+config\s+--global.*safe\.directory/i.test(String(c)),
  );
  return {
    WINDOWS_GLOBAL_GIT_CONFIG_MUTATED: banned ? "YES" : "NO",
    ok: !banned && WINDOWS_GLOBAL_GIT_CONFIG_MUTATED === false,
  };
}

module.exports = {
  UNKNOWN_SOURCE_COMMIT_ALLOWED,
  WINDOWS_GLOBAL_GIT_CONFIG_MUTATED,
  CANONICAL_WSL_SOURCE_REPO,
  DEFAULT_WSL_DISTRO,
  isValidCommitId,
  normalizeCommitId,
  parseWslUncRepoPath,
  parseWslUncFromText,
  extractLinuxPathFromWindowsMappedRoot,
  resolvePackWorktreeLinuxPath,
  isLikelyLinuxRepoPath,
  pathsEqualLinux,
  resolveSourceCommit,
  validatePackagedCommitIdentity,
  assertNoWindowsGlobalGitMutation,
  runWslGitRevParse,
};
