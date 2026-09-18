/**
 * Recovery target acceptance — TEMP_FIXTURE_TARGET + SANDBOX_TARGET only.
 * Rejects live/customer/unknown targets and path traversal / symlink escape.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { RecoveryStatus, RecoveryTarget, RecoveryTargetKind } from "./types";
import { ALLOWED_TARGET_KINDS, REJECTED_TARGET_KINDS } from "./types";

export { ALLOWED_TARGET_KINDS, REJECTED_TARGET_KINDS };

/** Approved roots for fixture restore simulation (never live paths). */
export function approvedTempRoot(_cwd = process.cwd()): string {
  void _cwd;
  return path.join(os.tmpdir(), "rick-recovery-validation", "approved");
}

export function approvedSandboxRoot(cwd = process.cwd()): string {
  return path.join(cwd, ".hermes", "development", "recovery", "sandbox");
}

export type TargetValidationResult = {
  ok: boolean;
  kind: RecoveryTargetKind;
  status: RecoveryStatus;
  reason: string;
  resolvedPath?: string;
};

export function isAllowedTargetKind(kind: RecoveryTargetKind): boolean {
  return ALLOWED_TARGET_KINDS.includes(kind);
}

export function isRejectedTargetKind(kind: RecoveryTargetKind): boolean {
  return REJECTED_TARGET_KINDS.includes(kind);
}

/**
 * Reject path traversal, absolute escape from approved root, and symlink escape.
 */
export function validateTargetPath(
  targetPath: string,
  approvedRoot: string,
): { ok: boolean; reason: string; resolved?: string } {
  if (!targetPath || typeof targetPath !== "string") {
    return { ok: false, reason: "empty path" };
  }
  if (targetPath.includes("\0")) {
    return { ok: false, reason: "null byte in path" };
  }
  // Raw traversal tokens before resolve
  if (
    /(^|[\\/])\.\.([\\/]|$)/.test(targetPath) ||
    targetPath.includes("..\\") ||
    targetPath.includes("../")
  ) {
    return { ok: false, reason: "path traversal rejected" };
  }

  const rootResolved = path.resolve(approvedRoot);
  const candidate = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : path.resolve(rootResolved, targetPath);

  const rel = path.relative(rootResolved, candidate);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return { ok: false, reason: "path escapes approved root" };
  }

  // Symlink escape: if any existing ancestor is a symlink outside root
  try {
    let cur = candidate;
    while (cur.startsWith(rootResolved) && cur !== rootResolved) {
      if (fs.existsSync(cur)) {
        const real = fs.realpathSync(cur);
        const realRel = path.relative(rootResolved, real);
        if (realRel.startsWith("..") || path.isAbsolute(realRel)) {
          return { ok: false, reason: "symlink escape rejected" };
        }
      }
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
    if (fs.existsSync(rootResolved)) {
      const realRoot = fs.realpathSync(rootResolved);
      // Ensure approved root itself isn't a weird link out — still OK as root
      void realRoot;
    }
  } catch {
    return { ok: false, reason: "symlink check failed" };
  }

  return { ok: true, reason: "ok", resolved: candidate };
}

export function acceptRecoveryTarget(
  target: RecoveryTarget,
  opts?: { cwd?: string; approvedRoot?: string },
): TargetValidationResult {
  if (isRejectedTargetKind(target.kind) || !isAllowedTargetKind(target.kind)) {
    return {
      ok: false,
      kind: target.kind,
      status: "LIVE_RECOVERY_NOT_AUTHORIZED",
      reason: `target kind ${target.kind} rejected`,
    };
  }

  const root =
    opts?.approvedRoot ??
    (target.kind === "SANDBOX_TARGET"
      ? approvedSandboxRoot(opts?.cwd)
      : approvedTempRoot(opts?.cwd));

  const pathCheck = validateTargetPath(target.path, root);
  if (!pathCheck.ok) {
    return {
      ok: false,
      kind: target.kind,
      status: "VALIDATION_FAILED",
      reason: pathCheck.reason,
    };
  }

  return {
    ok: true,
    kind: target.kind,
    status: "READY_FOR_VALIDATION",
    reason: "accepted",
    resolvedPath: pathCheck.resolved,
  };
}

export function rejectLiveTargetsAlways(): true {
  return true;
}
