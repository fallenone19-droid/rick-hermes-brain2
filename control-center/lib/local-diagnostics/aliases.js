/**
 * Path aliases + allowlisted roots for Stage 1 local read-only diagnostics.
 * Server-side resolution only — models never supply raw traversal targets.
 */

import path from "node:path";
import { rickRoot } from "../env.js";

/** Production allowlisted roots (Rick-owned only). */
export const DEFAULT_ALLOWED_ROOTS = Object.freeze([
  "/home/omni/rick-hermes-brain2",
  "/home/omni/rick-canonical-runtime",
  "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain",
  "/mnt/c/Users/falle/AppData/Local/hermes",
  "/mnt/c/Users/falle/AppData/Local/Rick",
]);

/** Named targets preferred over raw paths. */
export const DEFAULT_ALIASES = Object.freeze({
  canonical_repo: "/home/omni/rick-hermes-brain2",
  canonical_runtime: "/home/omni/rick-canonical-runtime",
  windows_runtime: "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain",
  hermes_home: "/mnt/c/Users/falle/AppData/Local/hermes",
  rick_local: "/mnt/c/Users/falle/AppData/Local/Rick",
});

/**
 * Build effective roots/aliases.
 * Test harnesses may pass `extraRoots` / `aliasOverrides` that MUST still
 * resolve under the merged allowlist (no silent expansion outside fixtures).
 *
 * @param {{
 *   extraRoots?: string[],
 *   aliasOverrides?: Record<string, string>,
 *   includeRickRoot?: boolean,
 * }} [opts]
 */
export function buildPathConfig(opts = {}) {
  const roots = new Set(DEFAULT_ALLOWED_ROOTS.map((r) => path.resolve(r)));
  if (opts.includeRickRoot !== false) {
    try {
      roots.add(path.resolve(rickRoot()));
    } catch {
      /* ignore */
    }
  }
  for (const r of opts.extraRoots || []) {
    if (r && typeof r === "string") roots.add(path.resolve(r));
  }
  const aliases = { ...DEFAULT_ALIASES, ...(opts.aliasOverrides || {}) };
  // Ensure every alias root is allowlisted.
  for (const abs of Object.values(aliases)) {
    if (abs && typeof abs === "string") roots.add(path.resolve(abs));
  }
  return {
    allowedRoots: [...roots],
    aliases: Object.freeze({ ...aliases }),
  };
}

export function listAliasNames(config) {
  return Object.keys(config.aliases || DEFAULT_ALIASES).sort();
}
