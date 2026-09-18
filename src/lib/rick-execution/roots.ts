/**
 * Allowed workspace roots + path guards for Execution Engine Stage 1.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

export function projectRoot(): string {
  return path.resolve(process.cwd());
}

/** Primary writable sandbox for local execution artifacts/fixtures. */
export function executionWorkRoot(): string {
  return path.resolve(process.cwd(), ".hermes", "sandbox-work", "execution");
}

export function executionFixturesRoot(): string {
  return path.join(executionWorkRoot(), "fixtures");
}

export function executionArtifactsRoot(): string {
  return path.join(executionWorkRoot(), "artifacts");
}

export function executionBackupsRoot(): string {
  return path.join(executionWorkRoot(), "backups");
}

/** Roots where Stage 1 may operate. */
export function allowedRoots(): string[] {
  return [projectRoot(), executionWorkRoot()];
}

const PROTECTED_BASENAMES = new Set([
  ".env",
  ".env.local",
  ".env.production",
  ".env.development",
]);

const PROTECTED_PATH_RE =
  /(^|\/)(\.git)(\/|$)|(^|\/)(\.ssh)(\/|$)|credentials|id_rsa|id_ed25519|secret.?key/i;

export type PathResolveResult =
  | { ok: true; abs: string; root: string; rel: string }
  | { ok: false; reason: string; category: "PATH_ESCAPE" | "PROTECTED" | "DENIED" };

function isUnder(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function isProtectedPath(absPath: string): boolean {
  const base = path.basename(absPath);
  // .env.example is documentation only — allowed
  if (base === ".env.example") return false;
  if (PROTECTED_BASENAMES.has(base)) return true;
  if (base.startsWith(".env.")) return true;
  if (PROTECTED_PATH_RE.test(absPath.replace(/\\/g, "/"))) return true;
  // Explicit workspace .env.local
  if (absPath === path.join(projectRoot(), ".env.local")) return true;
  return false;
}

/**
 * Resolve a user-supplied path against allowed roots.
 * Follows symlinks and blocks escape / protected files.
 */
export async function resolveExecutionPath(
  userPath: string,
  opts?: { forWrite?: boolean; allowProtectedRead?: boolean },
): Promise<PathResolveResult> {
  if (!userPath || userPath.includes("\0")) {
    return { ok: false, reason: "INVALID_PATH", category: "DENIED" };
  }

  // Reject explicit traversal segments before resolve (anti path-escape)
  const segments = userPath.replace(/\\/g, "/").split("/");
  if (segments.includes("..")) {
    return {
      ok: false,
      reason: "PATH_TRAVERSAL_BLOCKED",
      category: "PATH_ESCAPE",
    };
  }

  const roots = allowedRoots();
  let candidate: string;
  if (path.isAbsolute(userPath)) {
    candidate = path.resolve(userPath);
  } else {
    // Relative paths are anchored to the execution work root by default
    const underExec = path.resolve(executionWorkRoot(), userPath);
    const underProject = path.resolve(projectRoot(), userPath);
    candidate = underExec;
    if (userPath.startsWith("src/") || userPath.startsWith("scripts/")) {
      candidate = underProject;
    }
  }

  // Absolute system paths like /etc/passwd must not match project root by accident
  const normEarly = candidate.replace(/\\/g, "/");
  if (
    normEarly === "/etc/passwd" ||
    normEarly.startsWith("/etc/") ||
    normEarly.startsWith("/root/") ||
    normEarly.startsWith("/proc/") ||
    normEarly.startsWith("/sys/")
  ) {
    return {
      ok: false,
      reason: "SYSTEM_PATH_BLOCKED",
      category: "PATH_ESCAPE",
    };
  }

  // Find containing root before symlink resolve
  let root = roots.find((r) => isUnder(r, candidate));
  if (!root) {
    return {
      ok: false,
      reason: "PATH_OUTSIDE_ALLOWED_ROOTS",
      category: "PATH_ESCAPE",
    };
  }

  // Symlink / realpath check
  try {
    const st = await fs.lstat(candidate).catch(() => null);
    if (st?.isSymbolicLink()) {
      const real = await fs.realpath(candidate).catch(() => null);
      if (!real) {
        return {
          ok: false,
          reason: "SYMLINK_UNRESOLVABLE",
          category: "PATH_ESCAPE",
        };
      }
      candidate = real;
      root = roots.find((r) => isUnder(r, candidate));
      if (!root) {
        return {
          ok: false,
          reason: "SYMLINK_ESCAPE_BLOCKED",
          category: "PATH_ESCAPE",
        };
      }
    } else if (st) {
      // Resolve real path of existing file/dir
      const real = await fs.realpath(candidate).catch(() => candidate);
      candidate = real;
      root = roots.find((r) => isUnder(r, candidate));
      if (!root) {
        return {
          ok: false,
          reason: "REALPATH_ESCAPE_BLOCKED",
          category: "PATH_ESCAPE",
        };
      }
    } else if (opts?.forWrite) {
      // Parent must stay inside root
      const parent = path.dirname(candidate);
      const parentReal = await fs.realpath(parent).catch(() => parent);
      if (!roots.some((r) => isUnder(r, parentReal))) {
        // Allow create under execution root even if parent not yet fully realpath'd
        if (!isUnder(executionWorkRoot(), candidate) && !isUnder(projectRoot(), candidate)) {
          return {
            ok: false,
            reason: "WRITE_PARENT_OUTSIDE_ROOT",
            category: "PATH_ESCAPE",
          };
        }
      }
    }
  } catch {
    /* continue with candidate */
  }

  if (isProtectedPath(candidate)) {
    if (opts?.forWrite || !opts?.allowProtectedRead) {
      return {
        ok: false,
        reason: "PROTECTED_PATH_BLOCKED",
        category: "PROTECTED",
      };
    }
  }

  // Block manual .git mutation
  if (opts?.forWrite && /(^|\/)\.git(\/|$)/.test(candidate.replace(/\\/g, "/"))) {
    return {
      ok: false,
      reason: "GIT_DIR_MUTATION_BLOCKED",
      category: "DENIED",
    };
  }

  if (!root) {
    return {
      ok: false,
      reason: "PATH_OUTSIDE_ALLOWED_ROOTS",
      category: "DENIED",
    };
  }

  const rel = path.relative(root, candidate);
  return { ok: true, abs: candidate, root, rel };
}

export function sha256(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

export async function ensureExecutionDirs(): Promise<void> {
  for (const d of [
    executionWorkRoot(),
    executionFixturesRoot(),
    executionArtifactsRoot(),
    executionBackupsRoot(),
  ]) {
    await fs.mkdir(d, { recursive: true });
  }
}
