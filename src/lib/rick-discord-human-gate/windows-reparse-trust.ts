/**
 * Portable Windows reparse/junction escape checker (mirrors PowerShell
 * Test-RickPathSegmentReparseEscape in live-dispatch.ps1).
 *
 * GetFullPath/lexical normalization alone is NOT sufficient: a junction or
 * symlink segment can escape the trusted physical root. This helper walks
 * simulated path segments and rejects when a reparse target escapes.
 *
 * Used for deterministic regression on non-Windows hosts; the PowerShell
 * twin enforces the same rule on Windows with Get-Item Attributes/LinkType.
 */
import path from "node:path";

export type ReparseSegment = {
  /** Absolute path of this segment (cumulative). */
  segmentPath: string;
  /** True if this segment is a ReparsePoint / junction / symlink. */
  isReparse: boolean;
  /** Resolved target when isReparse; null if unresolvable. */
  target: string | null;
};

function norm(p: string): string {
  return path.resolve(p);
}

function isUnder(child: string, parent: string): boolean {
  const c = norm(child);
  const p = norm(parent);
  if (c === p) return true;
  const prefix = p.endsWith(path.sep) ? p : p + path.sep;
  return c.startsWith(prefix);
}

/**
 * Fail-closed: every reparse segment must resolve to a target under
 * trustedPhysicalRoot. Unresolvable reparse → reject.
 */
export function assertNoReparseEscape(opts: {
  trustedPhysicalRoot: string;
  segments: ReparseSegment[];
}):
  | { ok: true }
  | { ok: false; reason: "WINDOWS_REPARSE_ESCAPE_REJECTED" | "REPARSE_TARGET_UNRESOLVED"; detail?: string } {
  const trusted = norm(opts.trustedPhysicalRoot);
  for (const seg of opts.segments) {
    if (!seg.isReparse) continue;
    if (!seg.target) {
      return {
        ok: false,
        reason: "REPARSE_TARGET_UNRESOLVED",
        detail: seg.segmentPath,
      };
    }
    const target = norm(seg.target);
    if (!isUnder(target, trusted)) {
      return {
        ok: false,
        reason: "WINDOWS_REPARSE_ESCAPE_REJECTED",
        detail: `${seg.segmentPath}->${target} escapes ${trusted}`,
      };
    }
  }
  return { ok: true };
}

/** Build cumulative segments from an absolute path string (for tests). */
export function pathToLogicalSegments(absolutePath: string): string[] {
  const full = norm(absolutePath);
  const parts = full.split(path.sep).filter(Boolean);
  const out: string[] = [];
  let acc = full.startsWith(path.sep) ? path.sep : "";
  for (const part of parts) {
    acc = acc === path.sep ? path.sep + part : path.join(acc, part);
    // On Windows-style drive paths, first part may be "C:"
    if (!acc) acc = part;
    out.push(acc);
  }
  return out;
}
