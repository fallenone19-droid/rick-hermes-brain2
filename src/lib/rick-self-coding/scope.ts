import path from "node:path";
import {
  DEFAULT_SCOPE_ALLOW_PREFIXES,
  DEFAULT_SCOPE_DENY_PREFIXES,
  type BoundedRoadmapTask,
  type ScopeVerdict,
} from "./types";

export function normalizeRelPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "").trim();
}

export function resolveScope(task: BoundedRoadmapTask): {
  allow: string[];
  deny: string[];
} {
  return {
    allow: (task.scopeAllowPrefixes || [...DEFAULT_SCOPE_ALLOW_PREFIXES]).map(
      normalizeRelPath,
    ),
    deny: (task.scopeDenyPrefixes || [...DEFAULT_SCOPE_DENY_PREFIXES]).map(
      normalizeRelPath,
    ),
  };
}

export function pathMatchesPrefix(relPath: string, prefix: string): boolean {
  const p = normalizeRelPath(relPath);
  const pre = normalizeRelPath(prefix);
  return p === pre || p.startsWith(pre);
}

export function isDeniedPath(relPath: string, deny: string[]): boolean {
  return deny.some((d) => pathMatchesPrefix(relPath, d));
}

export function isAllowedPath(
  relPath: string,
  allow: string[],
  deny: string[],
): boolean {
  if (isDeniedPath(relPath, deny)) return false;
  if (allow.length === 0) return false;
  return allow.some((a) => pathMatchesPrefix(relPath, a));
}

export function enforceScope(opts: {
  files: string[];
  task: BoundedRoadmapTask;
}): ScopeVerdict {
  const { allow, deny } = resolveScope(opts.task);
  const allowed: string[] = [];
  const denied: string[] = [];
  const reasons: string[] = [];
  for (const raw of opts.files) {
    const f = normalizeRelPath(raw);
    if (f.includes("..") || path.isAbsolute(f)) {
      denied.push(f);
      reasons.push(`path traversal or absolute path refused: ${f}`);
      continue;
    }
    if (isDeniedPath(f, deny)) {
      denied.push(f);
      reasons.push(`denied prefix: ${f}`);
      continue;
    }
    if (!isAllowedPath(f, allow, deny)) {
      denied.push(f);
      reasons.push(`outside allow prefixes: ${f}`);
      continue;
    }
    allowed.push(f);
  }
  return {
    ok: denied.length === 0,
    allowed,
    denied,
    reasons,
  };
}

const GATE_WEAKEN_PATTERN =
  /BUSINESS_OPERATIONS_GATE\s*=\s*false|reviewerBypass\s*:\s*true|autoMergeEligible\s*:\s*true/;

export function patchWeakensProtections(content: string): boolean {
  return GATE_WEAKEN_PATTERN.test(content);
}
