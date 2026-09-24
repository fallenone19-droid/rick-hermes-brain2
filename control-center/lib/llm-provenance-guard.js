/**
 * Server-side provenance guard for ordinary LLM chat replies.
 *
 * Trust boundary: routeKind=llm never executed Stage 1 diagnostic tools.
 * Fail closed when the model claims fresh probe execution, invents ldiag_*
 * evidence, or presents OBSERVED local machine state as new tool output.
 *
 * Does NOT strip legitimate trusted-diagnostic replies (caller skips this
 * guard on localDiagnostics routes). Allows historical / quoted discussion.
 */

export const PROVENANCE_BLOCK_PREFIX = "RICK PROVENANCE BLOCK";

export const PROVENANCE_BLOCK_MESSAGE = [
  "RICK PROVENANCE BLOCK — This reply claimed local diagnostic evidence that",
  "was not produced by an executed diagnostic route.",
  "No Stage 1 probes ran for this turn. No ldiag_* evidence IDs were generated.",
  "Local machine facts are not OBSERVED on an ordinary LLM route.",
  "If verification is required, ask again with an explicit Stage 1 diagnostic request.",
].join(" ");

/** Evidence-style IDs minted only by invokeLocalDiagnosticTool / audit-log. */
export const LDIAG_ID_RE = /\bldiag_[a-z0-9]+(?:_[a-f0-9]{6,})?\b/gi;

/**
 * Hard claims of *new* Stage 1 execution / fresh probe output.
 * Mere mentions of ldiag_ / OBSERVED while discussing prior text do not match.
 */
const HARD_FRESH_EXECUTION_CLAIM_RES = [
  { id: "sweep_complete", re: /\bread-?only\s+sweep\s+complete\b/i },
  { id: "stage1_probes_only", re: /\bstage\s*1\s+probes?\s+only\b/i },
  { id: "probes_executed", re: /\bprobes?\s+executed\b/i },
  {
    id: "claimed_ran_diagnostic",
    re: /\b(?:i|rick)\s+(?:ran|executed|invoked)\s+(?:the\s+)?(?:diagnostic|probe|tools?)\b/i,
  },
  { id: "tools_invoked_line", re: /\btools?\s+invoked\s*:/i },
  { id: "probe_proof", re: /\bprobe\s+proof\s*\(/i },
  { id: "probe_evidence_line", re: /\bPROBE_EVIDENCE\s*=/i },
  {
    id: "git_tool_ldiag",
    re: /\bgit\.(?:head|branch|origin_main|status)\s*=\s*ldiag_/i,
  },
  {
    id: "runtime_manifests_ldiag",
    re: /\bruntime\.manifests\s*=\s*ldiag_/i,
  },
  {
    id: "evidence_block_ldiag",
    re: /\bEvidence\s*:\s*[\s\S]{0,120}?ldiag_/i,
  },
  {
    id: "observed_field_report",
    re: /\bOBSERVED\s+(?:BRANCH|CANONICAL_HEAD|ORIGIN_MAIN|WORKTREE_STATE|WINDOWS_MANIFEST_COMMIT|HERMES_MANIFEST_COMMIT|WSL_MANIFEST_COMMIT|DEPLOYED_CONTROL_CENTER_COMMIT|PROBE_EVIDENCE|canonical_repo)\s*=/i,
  },
  {
    id: "observed_runtime_field",
    re: /\bOBSERVED\s+(?:WINDOWS_RUNTIME_CURRENT|HERMES_CURRENT|WSL_\w+|ALL_COMMITS_MATCH)\s*=/i,
  },
  {
    id: "observed_local_machine",
    re: /\bOBSERVED\b.{0,60}\b(?:HEAD|origin\/main|worktree|manifest|canonical\s+repo)\b/i,
  },
];

/**
 * Soft report-banner wording alone is not a fresh-execution claim.
 * Historical / hypothetical explanations often name the Stage 1 banner.
 * Only escalate when paired with a hard claim above.
 */
const SOFT_BANNER_CLAIM = {
  id: "local_diagnostic_stage11_banner",
  re: /\bLocal\s+read-?only\s+diagnostic\s*\(Stage\s*1(?:\.\d+)?\)/i,
};

/**
 * Extract distinct ldiag_* IDs from text.
 * @param {string} text
 * @returns {string[]}
 */
export function extractLdiagIds(text) {
  const found = String(text || "").match(LDIAG_ID_RE) || [];
  return [...new Set(found.map((id) => id.toLowerCase()))];
}

/**
 * Detect high-confidence false provenance claims in an LLM-only reply.
 * Quoting a prior ldiag_* ID or explaining OBSERVED does not violate by itself.
 * Soft Stage 1 banner text alone is not a violation (historical/hypothetical).
 * @param {string} content
 * @returns {{ violated: boolean, reasons: string[] }}
 */
export function detectLlmProvenanceViolations(content) {
  const t = String(content || "");
  const reasons = [];

  for (const { id, re } of HARD_FRESH_EXECUTION_CLAIM_RES) {
    if (re.test(t)) reasons.push(id);
  }

  // Banner wording alone is insufficient; require at least one hard claim.
  if (SOFT_BANNER_CLAIM.re.test(t) && reasons.length > 0) {
    reasons.push(SOFT_BANNER_CLAIM.id);
  }

  return { violated: reasons.length > 0, reasons };
}

/**
 * Enforce provenance on an ordinary LLM reply.
 * Returns the original content when clean; otherwise a fail-closed block.
 *
 * @param {string} content
 * @param {{ routeKind?: string, toolsExecuted?: boolean }} [opts]
 * @returns {{
 *   blocked: boolean,
 *   content: string,
 *   reasons: string[],
 *   originalContent: string|null,
 * }}
 */
export function enforceLlmDiagnosticProvenance(content, opts = {}) {
  const original = String(content || "");
  // Trusted routes that actually ran tools must skip this guard.
  if (opts.toolsExecuted === true) {
    return {
      blocked: false,
      content: original,
      reasons: [],
      originalContent: null,
    };
  }
  if (opts.routeKind && opts.routeKind !== "llm") {
    return {
      blocked: false,
      content: original,
      reasons: [],
      originalContent: null,
    };
  }

  const { violated, reasons } = detectLlmProvenanceViolations(original);
  if (!violated) {
    return {
      blocked: false,
      content: original,
      reasons: [],
      originalContent: null,
    };
  }

  return {
    blocked: true,
    content: PROVENANCE_BLOCK_MESSAGE,
    reasons,
    // Retained only for tests / internal meta — never render as trusted evidence.
    originalContent: original.slice(0, 4000),
  };
}

/**
 * Trusted Stage 1 replies: every claimed ldiag_* must appear in the tool
 * evidence map / audit-originating request ids supplied by the caller.
 *
 * @param {string} replyText
 * @param {{ allowedIds?: Iterable<string>|null }} [opts]
 * @returns {{ ok: boolean, unknownIds: string[], claimedIds: string[] }}
 */
export function assertTrustedDiagnosticEvidenceIds(replyText, opts = {}) {
  const claimedIds = extractLdiagIds(replyText);
  if (!claimedIds.length) {
    return { ok: true, unknownIds: [], claimedIds: [] };
  }
  const allowed = new Set(
    [...(opts.allowedIds || [])].map((id) => String(id).toLowerCase()),
  );
  // If caller did not supply an allow-list, treat as unchecked (ok) —
  // diagnostic formatters always pass real requestIds when available.
  if (allowed.size === 0) {
    return { ok: true, unknownIds: [], claimedIds };
  }
  const unknownIds = claimedIds.filter((id) => !allowed.has(id));
  return { ok: unknownIds.length === 0, unknownIds, claimedIds };
}
