/**
 * Path allowlist + traversal / symlink / junction escape guards.
 */

import fs from "node:fs";
import path from "node:path";

/**
 * Normalize and reject obvious escapes before filesystem touch.
 * @param {string} input
 * @returns {{ ok: true, normalized: string } | { ok: false, code: string, message: string }}
 */
export function normalizeCandidatePath(input) {
  if (input == null || typeof input !== "string" || !input.trim()) {
    return { ok: false, code: "PATH_REQUIRED", message: "path required" };
  }
  const raw = input.trim();
  if (raw.includes("\0")) {
    return { ok: false, code: "PATH_NUL", message: "NUL byte in path" };
  }
  // Reject Windows-style absolute paths that are not already mapped under /mnt/
  if (/^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith("\\\\")) {
    return {
      ok: false,
      code: "WINDOWS_PATH_DENIED",
      message: "raw Windows paths denied — use aliases or WSL mounts",
    };
  }
  // Reject home-relative personal docs and unrelated user homes early.
  // Allow only /home/omni/rick-* (allowlisted Rick roots); block other homes.
  {
    const normProbe = path.posix.normalize(raw.replace(/\\/g, "/"));
    if (/^~(\/|$)/.test(raw)) {
      return {
        ok: false,
        code: "UNRELATED_PATH_DENIED",
        message: "unrelated user path denied",
      };
    }
    if (/^\/Users\//i.test(normProbe)) {
      return {
        ok: false,
        code: "UNRELATED_PATH_DENIED",
        message: "unrelated user path denied",
      };
    }
    if (
      /^\/home\//i.test(normProbe) &&
      !normProbe.startsWith("/home/omni/rick")
    ) {
      return {
        ok: false,
        code: "UNRELATED_PATH_DENIED",
        message: "unrelated user path denied",
      };
    }
  }
  const withSlashes = raw.replace(/\\/g, "/");
  // path.normalize collapses .. but we still reject explicit .. segments
  // after normalize if they would leave the original intent ambiguous.
  if (withSlashes.split("/").includes("..")) {
    return {
      ok: false,
      code: "PATH_TRAVERSAL_DENIED",
      message: "path traversal (..) denied",
    };
  }
  const normalized = path.resolve(withSlashes);
  return { ok: true, normalized };
}

function isUnderRoot(absPath, root) {
  const rootResolved = path.resolve(root);
  const rel = path.relative(rootResolved, absPath);
  if (!rel) return true; // exact root
  if (rel.startsWith("..") || path.isAbsolute(rel)) return false;
  return true;
}

/**
 * Resolve an alias or relative path under allowlisted roots.
 * Follows symlinks and rejects escapes.
 *
 * @param {string} targetOrPath - alias name, or path under an alias root
 * @param {{
 *   allowedRoots: string[],
 *   aliases: Record<string, string>,
 *   relative?: string,
 *   followSymlinks?: boolean,
 * }} cfg
 */
export function resolveAllowedPath(targetOrPath, cfg) {
  const aliases = cfg.aliases || {};
  const roots = (cfg.allowedRoots || []).map((r) => path.resolve(r));
  let candidate = String(targetOrPath || "").trim();

  if (aliases[candidate]) {
    candidate = aliases[candidate];
  }

  if (cfg.relative) {
    const baseNorm = normalizeCandidatePath(candidate);
    if (!baseNorm.ok) return baseNorm;
    const rel = String(cfg.relative).replace(/\\/g, "/");
    if (rel.split("/").includes("..") || path.isAbsolute(rel)) {
      return {
        ok: false,
        code: "PATH_TRAVERSAL_DENIED",
        message: "relative path traversal denied",
      };
    }
    candidate = path.join(baseNorm.normalized, rel);
  }

  const norm = normalizeCandidatePath(candidate);
  if (!norm.ok) return norm;

  const under = roots.some((r) => isUnderRoot(norm.normalized, r));
  if (!under) {
    return {
      ok: false,
      code: "PATH_OUTSIDE_ALLOWLIST",
      message: "path outside approved Rick roots",
    };
  }

  // Symlink / junction escape check — always resolve through realpath when
  // any ancestor may be a link. Lexical allowlist alone is insufficient.
  try {
    if (!fs.existsSync(norm.normalized)) {
      // Still check each existing ancestor for symlink escape.
      let cursor = norm.normalized;
      while (cursor && cursor !== path.dirname(cursor)) {
        if (fs.existsSync(cursor)) {
          const lst = fs.lstatSync(cursor);
          if (lst.isSymbolicLink()) {
            let real;
            try {
              real = fs.realpathSync(cursor);
            } catch {
              return {
                ok: false,
                code: "SYMLINK_UNRESOLVABLE",
                message: "symlink/junction could not be resolved",
              };
            }
            const realUnder = roots.some((r) => isUnderRoot(real, r));
            if (!realUnder) {
              return {
                ok: false,
                code: "SYMLINK_ESCAPE_DENIED",
                message: "symlink/junction escape outside allowlist denied",
              };
            }
          }
        }
        cursor = path.dirname(cursor);
      }
      return {
        ok: true,
        abs: norm.normalized,
        exists: false,
        realpath: null,
      };
    }
    let real;
    try {
      real = fs.realpathSync.native
        ? fs.realpathSync.native(norm.normalized)
        : fs.realpathSync(norm.normalized);
    } catch {
      return {
        ok: false,
        code: "SYMLINK_UNRESOLVABLE",
        message: "symlink/junction could not be resolved",
      };
    }
    const realUnder = roots.some((r) => isUnderRoot(real, r));
    if (!realUnder) {
      return {
        ok: false,
        code: "SYMLINK_ESCAPE_DENIED",
        message: "symlink/junction escape outside allowlist denied",
      };
    }
    const lst = fs.lstatSync(norm.normalized);
    return {
      ok: true,
      abs: norm.normalized,
      exists: true,
      realpath: real,
      isSymlink: lst.isSymbolicLink(),
    };
  } catch (e) {
    return {
      ok: false,
      code: "PATH_RESOLVE_ERROR",
      message: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * Resolve a named repo alias for git tools.
 */
export function resolveRepoAlias(repoAlias, cfg) {
  const name = String(repoAlias || "canonical_repo").trim();
  if (!cfg.aliases[name]) {
    return {
      ok: false,
      code: "UNKNOWN_ALIAS",
      message: `unknown repo alias: ${name}`,
    };
  }
  return resolveAllowedPath(name, cfg);
}
