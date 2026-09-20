/**
 * Windows/runtime path compare helpers for sync-hermes same-path guard.
 * Mirrors scripts/sync-hermes.ps1 Normalize-RickPath / Test-SameRickPath intent.
 */
export function normalizeFsPathForCompare(input: string): string {
  if (!input || typeof input !== "string") return "";
  let p = input.trim();
  // Strip PowerShell provider prefix
  const provider = p.match(/::(.+)$/);
  if (provider) p = provider[1];
  // Unify separators
  p = p.replace(/\//g, "\\");
  // Collapse duplicate backslashes (keep UNC \\ prefix)
  if (p.startsWith("\\\\")) {
    p = "\\\\" + p.slice(2).replace(/\\+/g, "\\");
  } else {
    p = p.replace(/\\+/g, "\\");
  }
  // Trim trailing slash/backslash (except drive root like C:\ or UNC root)
  if (p.length > 3 && (p.endsWith("\\") || p.endsWith("/"))) {
    p = p.replace(/[\\/]+$/, "");
  }
  return p.toLowerCase();
}

export function pathsReferToSameLocation(a: string, b: string): boolean {
  const x = normalizeFsPathForCompare(a);
  const y = normalizeFsPathForCompare(b);
  if (!x || !y) return false;
  return x === y;
}

export type ControlCenterSyncDecision =
  | { action: "SKIP_SAME_PATH"; reason: "SOURCE_EQUALS_DESTINATION" }
  | { action: "COPY"; reason: "SOURCE_DIFFERS_FROM_DESTINATION" }
  | { action: "SKIP_NO_SOURCE"; reason: "SOURCE_MISSING" };

/**
 * Fail-safe Control Center sync decision used by sync-hermes.ps1 semantics.
 * Same path → do not Copy-Item onto itself.
 */
export function decideControlCenterSyncAction(opts: {
  sourceRoot: string | null | undefined;
  destRuntime: string;
}): ControlCenterSyncDecision {
  const source = (opts.sourceRoot || "").trim();
  const dest = (opts.destRuntime || "").trim();
  if (!source) {
    return { action: "SKIP_NO_SOURCE", reason: "SOURCE_MISSING" };
  }
  if (pathsReferToSameLocation(source, dest)) {
    return {
      action: "SKIP_SAME_PATH",
      reason: "SOURCE_EQUALS_DESTINATION",
    };
  }
  return {
    action: "COPY",
    reason: "SOURCE_DIFFERS_FROM_DESTINATION",
  };
}
