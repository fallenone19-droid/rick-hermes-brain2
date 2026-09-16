/**
 * Ordinary implementation tip purity — bookkeeping must not ride ordinary Safe Class.
 */
const FORBIDDEN_ORDINARY_TIP_PATH_RES: RegExp[] = [
  /(^|\/)AUTONOMOUS_CONTROLLER\.json$/i,
  /(^|\/)CURRENT_CHECKPOINT\.json$/i,
  /(^|\/)RICK_BUILD_ROADMAP\.json$/i,
  /\.hermes\/development\/audits\//i,
  /\.hermes\/development\/supervisor\/reviews\//i,
  /(^|\/)ACTIVE-PHASE\.md$/i,
  /scripts\/rick-pr\d+-postmerge/i,
  /scripts\/rick-.*-postmerge.*\.ts$/i,
];

export function isForbiddenOrdinaryTipPath(file: string): boolean {
  const norm = file.replace(/\\/g, "/");
  return FORBIDDEN_ORDINARY_TIP_PATH_RES.some((re) => re.test(norm));
}

/**
 * Ordinary implementation PRs must contain only stage implementation material.
 * Controller/roadmap/audit/ACTIVE-PHASE/closeout scripts fail closed.
 */
export function checkOrdinaryImplementationTipPurity(opts: {
  files: string[];
}): { ok: boolean; reason: string; forbidden: string[] } {
  if (!opts.files.length) {
    return { ok: false, reason: "no_files", forbidden: [] };
  }
  const forbidden = opts.files.filter(isForbiddenOrdinaryTipPath);
  if (forbidden.length) {
    return {
      ok: false,
      reason: "ordinary_tip_contains_bookkeeping_or_closeout",
      forbidden,
    };
  }
  return { ok: true, reason: "ordinary_tip_pure", forbidden: [] };
}

/** Detect broad directory whitelist anti-pattern in source text. */
export function detectsBroadHermesWhitelist(source: string): boolean {
  return (
    /\.hermes\/\*\*|^\s*["']\.hermes\/development\/["']\s*$|whitelist.*\.hermes|BROAD_HERMES_ALLOW/im.test(
      source,
    ) || /ALLOWED_PATHS\s*=\s*\[[^\]]*["']\.hermes\//i.test(source)
  );
}
