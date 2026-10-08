/**
 * Fail-closed: Windows Desktop runtime is DESTINATION_ONLY — never a git repo.
 *
 * Canonical git authority: /home/omni/rick-hermes-brain2 (or RICK_CANONICAL_LINUX_REPO).
 * Desktop sync folder (OneDrive\Desktop\rick-hermes-brain and its /mnt/c WSL view)
 * has no .git and must never be passed to git -C / REPO= / CanonicalRepo.
 */
import {
  DEFAULT_CANONICAL_LINUX_REPO,
  desktopCannotBeCanonicalSource,
} from "./anti-stale-core";

export const DEFAULT_WINDOWS_DESKTOP_RUNTIME =
  "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain";

export const DEFAULT_WINDOWS_DESKTOP_RUNTIME_WSL =
  "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain";

function normalizeLoose(p: string): string {
  return (p || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/** Match Desktop Rick runtime root (or a path under it). */
const DESKTOP_RUNTIME_RE =
  /(^|\/)onedrive\/desktop\/rick-hermes-brain(\/|$)/;

/**
 * True when path is (or is under) the Windows Desktop Rick runtime destination.
 * Recognizes Win32 and WSL /mnt/c forms.
 */
export function isWindowsDesktopRuntimePath(path: string): boolean {
  const n = normalizeLoose(path);
  if (!n) return false;
  if (DESKTOP_RUNTIME_RE.test(n)) return true;
  // Exact default forms via anti-stale compare helper
  if (
    desktopCannotBeCanonicalSource({
      proposedSource: path,
      windowsRuntime: DEFAULT_WINDOWS_DESKTOP_RUNTIME,
    })
  ) {
    return true;
  }
  if (
    desktopCannotBeCanonicalSource({
      proposedSource: path,
      windowsRuntime: DEFAULT_WINDOWS_DESKTOP_RUNTIME_WSL,
    })
  ) {
    return true;
  }
  return false;
}

export type DesktopGitRejectResult =
  | { ok: true; path: string; role: "CANONICAL_LINUX_REPO" }
  | {
      ok: false;
      blocked: true;
      reason: "DESKTOP_PATH_NOT_GIT_REPO";
      path: string;
      role: "DESTINATION_ONLY";
      canonicalLinuxRepo: string;
    };

/**
 * Fail-closed check before any git -C / worktree / fetch against a repo path.
 */
export function assertNotDesktopGitRepo(
  path: string,
  opts?: { canonicalLinuxRepo?: string },
): DesktopGitRejectResult {
  const canonical =
    (opts?.canonicalLinuxRepo || "").trim() || DEFAULT_CANONICAL_LINUX_REPO;
  if (isWindowsDesktopRuntimePath(path)) {
    return {
      ok: false,
      blocked: true,
      reason: "DESKTOP_PATH_NOT_GIT_REPO",
      path,
      role: "DESTINATION_ONLY",
      canonicalLinuxRepo: canonical,
    };
  }
  return { ok: true, path, role: "CANONICAL_LINUX_REPO" };
}

/** Resolve REPO for git ops: never Desktop; default canonical Linux. */
export function resolveGitRepoPath(opts?: {
  proposed?: string | null;
  envCanonical?: string | null;
}): { repo: string; rejectedDesktop: boolean; rejectedPath?: string } {
  const proposed = (opts?.proposed || "").trim();
  const envCanonical = (opts?.envCanonical || "").trim();
  const candidate = proposed || envCanonical || DEFAULT_CANONICAL_LINUX_REPO;
  const check = assertNotDesktopGitRepo(candidate, {
    canonicalLinuxRepo: DEFAULT_CANONICAL_LINUX_REPO,
  });
  if (!check.ok) {
    return {
      repo: DEFAULT_CANONICAL_LINUX_REPO,
      rejectedDesktop: true,
      rejectedPath: candidate,
    };
  }
  return { repo: candidate, rejectedDesktop: false };
}
