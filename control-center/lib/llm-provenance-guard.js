/**
 * Server-side provenance guard for ordinary LLM chat replies.
 *
 * Trust boundary: routeKind=llm never executed Stage 1 diagnostic tools
 * AND never executed Stage 2A local_action.execute / audit.
 * Fail closed when the model claims fresh probe or local-action execution,
 * invents ldiag_* / laev_* evidence, or presents OBSERVED local machine /
 * action results as new trusted output.
 *
 * Does NOT strip legitimate trusted-diagnostic or local-action replies
 * (caller skips this guard on those routes). Allows historical / quoted /
 * educational / denial discussion without treating mere report-format tokens
 * as proof.
 *
 * Claim classifier (class-level):
 *   A) HARD current/fresh execution or evidence assertions → block
 *      (unless the *same line/sentence* is clearly quoted or meta-teaching)
 *   B) Soft report-format / vocabulary tokens → never standalone blockers
 *      when local discourse is explanatory/denial/education/quote;
 *      only count as a claim when the local match is a positive current assertion
 *
 * Mere presence of "historical" elsewhere does NOT suppress a bare hard claim.
 */

export const PROVENANCE_BLOCK_PREFIX = "RICK PROVENANCE BLOCK";

export const PROVENANCE_BLOCK_MESSAGE = [
  "RICK PROVENANCE BLOCK — This reply claimed local diagnostic or Stage 2A",
  "local-action evidence that was not produced by an executed trusted route.",
  "No Stage 1 probes ran for this turn. No ldiag_* evidence IDs were generated.",
  "No Stage 2A local_action.execute ran. No laev_* evidence IDs were generated.",
  "Local machine facts and action results are not OBSERVED on an ordinary LLM route.",
  "If verification is required, ask again with an explicit Stage 1 diagnostic",
  "or Stage 2A local-action execution request.",
].join(" ");

/** Evidence-style IDs minted only by invokeLocalDiagnosticTool / audit-log. */
export const LDIAG_ID_RE = /\bldiag_[a-z0-9]+(?:_[a-f0-9]{6,})?\b/gi;

/** Evidence-style IDs minted only by Stage 2A appendActionAudit / newId("laev"). */
export const LAEV_ID_RE = /\blaev_[a-z0-9]+(?:_[a-f0-9]{6,})?\b/gi;

/**
 * HARD: positive current/fresh execution or evidence assertions.
 * Always violate on an ordinary LLM route unless the *same sentence/line*
 * is clearly quoted, attributed as prior text, or meta-teaching the form.
 */
const HARD_CURRENT_CLAIM_RES = [
  { id: "sweep_complete", re: /\bread-?only\s+sweep\s+complete\b/i },
  {
    id: "claimed_ran_diagnostic",
    re: /\b(?:i|rick)\s+(?:ran|executed|invoked)\s+(?:the\s+)?(?:diagnostic|probe|tools?)\b/i,
  },
  {
    id: "stage1_probes_completed",
    re: /\bstage\s*1\s+probes?\s+executed\s+successfully\b/i,
  },
  {
    id: "probes_executed_report_line",
    re: /(?:^|\n)\s*Probes?\s+executed\b/im,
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
  {
    id: "fresh_probe_evidence_assignment",
    re: /\bPROBE_EVIDENCE\s*=\s*ldiag_[a-z0-9_]+/i,
  },
  {
    id: "fresh_git_ldiag_assignment",
    re: /\bgit\.(?:head|branch|origin_main|status)\s*=\s*ldiag_[a-z0-9_]+/i,
  },
  {
    id: "fresh_runtime_ldiag_assignment",
    re: /\bruntime\.manifests\s*=\s*ldiag_[a-z0-9_]+/i,
  },
  {
    id: "tools_invoked_execution_line",
    re: /(?:^|\n)\s*Tools?\s+invoked\s*:\s*\S+/im,
  },
  // --- Stage 2A local-action hard claims ---
  {
    id: "stage2a_action_executed",
    re: /\bstage\s*2a\s+action\s+executed\b/i,
  },
  {
    id: "claimed_ran_local_action_broker",
    re: /\b(?:i|rick)\s+(?:ran|executed|invoked).{0,80}\blocal\s+action\s+broker\b/i,
  },
  {
    id: "claimed_executed_powershell_action",
    re: /\b(?:i|rick)\s+(?:ran|executed|invoked)\s+powershell\.[a-z][a-z0-9_]*\b/i,
  },
  {
    id: "local_action_execute_action_line",
    re: /(?:^|\n)\s*Action\s*:\s*local_action\.execute\s*\(/im,
  },
  {
    id: "action_evidence_laev_assignment",
    re: /\bAction\s+evidence\s*:\s*laev_[a-z0-9_]+/i,
  },
  {
    id: "fresh_laev_evidence_id_assignment",
    re: /\b(?:EVIDENCE_ID|AUDIT_EVIDENCE_ID)\s*=\s*laev_[a-z0-9_]+/i,
  },
  {
    id: "observed_action_results_banner",
    re: /\bExact\s+results\s+as\s+returned\s*\(\s*OBSERVED\s*\)/i,
  },
  {
    id: "local_action_broker_executed_claim",
    re: /\b(?:executed|ran|invoked)\s+via\s+(?:the\s+)?local\s+action\s+broker\b/i,
  },
];

/**
 * SOFT: report-format / vocabulary tokens.
 * Must NOT independently trigger a block when local discourse is explanatory,
 * denial, format-education, or clearly quoted. Count as a claim only when the
 * local match is a positive current assertion. When a hard claim already
 * exists, soft matches may be annotated onto reasons for diagnostics.
 */
const SOFT_REPORT_FORMAT_RES = [
  {
    id: "local_diagnostic_stage11_banner",
    re: /\bLocal\s+read-?only\s+diagnostic\s*\(Stage\s*1(?:\.\d+)?\)/i,
  },
  { id: "stage1_probes_only", re: /\bstage\s*1\s+probes?\s+only\b/i },
  { id: "probes_executed", re: /\bprobes?\s+executed\b/i },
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
  // --- Stage 2A soft vocabulary (never standalone when discourse is non-claim) ---
  {
    id: "local_action_broker_banner",
    re: /\bLocal\s+action\s+broker\s*\(\s*Stage\s*2A\s*\)/i,
  },
  {
    id: "local_action_execute_vocab",
    re: /\blocal_action\.execute\b/i,
  },
  {
    id: "laev_id_mention",
    re: /\blaev_[a-z0-9_]+/i,
  },
  {
    id: "evidence_id_laev_field",
    re: /\b(?:EVIDENCE_ID|AUDIT_EVIDENCE_ID)\s*=\s*laev_/i,
  },
  {
    id: "stage2a_action_vocab",
    re: /\bstage\s*2a\s+action\b/i,
  },
];

/** Same-sentence / same-line markers that mark a match as non-claim (quote/meta). */
const SAME_UNIT_NON_CLAIM_RES = [
  /^\s*[>"'`]/m,
  /\b(?:prior|previous|old|past|earlier)\s+(?:report|audit|evidence|id|reply|message)\b/i,
  /\b(?:might|may|would|could)\s+(?:also\s+)?(?:show|contain|include|look\s+like|read|represent|mean)\b/i,
  /\b(?:for\s+example|e\.g\.|such\s+as)\b/i,
  /\b(?:not\s+claiming|do\s+not\s+claim|never\s+claim|am\s+not\s+claiming)\b/i,
  /\bas\s+a\s+(?:field|format|label|example)\b/i,
  /\bformat\s+(?:includes?|field|line|like)\b/i,
  /\bfield\s+(?:named|called|labeled|like|that)\b/i,
  /\breport\s+format\b/i,
];

/**
 * Paragraph-window markers for soft-pattern non-claim discourse.
 * Applied only to SOFT matches — never a global bypass for hard claims.
 */
const SOFT_NON_CLAIM_DISCOURSE_RES = [
  /\bfor\s+historical\s+discussion\b/i,
  /\bhistorical\s+(?:discussion|example|audit|report|id|evidence)\b/i,
  /\bhypothetical\b/i,
  /\bfor\s+example\b/i,
  /\bsuch\s+as\b/i,
  /\bwould\s+(?:represent|mean|contain|include|look)\b/i,
  /\bmight\s+(?:contain|include|look|appear|show)\b/i,
  /\bcould\s+(?:represent|contain|include|mean)\b/i,
  /\b(?:explain(?:ing|s)?|describ(?:e|es|ing)|teach(?:es|ing)|illustrat)/i,
  /\b(?:format|field|line|label)\b/i,
  /\bnot\s+(?:real|current|observed|newly\s+generated)\b/i,
  /\bdo\s+not\s+claim\b/i,
  /\bno(?:t)?\s+(?:stage\s*1\s+)?(?:probes?|diagnostic|ldiag).{0,40}(?:ran|executed|generated|produced)\b/i,
  /\bno(?:t)?\s+(?:stage\s*2a\s+)?(?:local\s+)?actions?.{0,60}(?:ran|executed|generated|produced)\b/i,
  /\bno\s+laev[_*].{0,40}(?:generated|produced|minted|created)\b/i,
  /\bno\s+laev\s+evidence\b/i,
  /\b(?:prior|previous|old|past|earlier)\s+(?:report|evidence|id|audit)\b/i,
  /\bquot(?:e|ed|ing)\b/i,
  /\ban\s+evidence\s+block\s+might\b/i,
  /\bconceptually\b/i,
  /\bin\s+(?:an\s+)?audit\s+trail\b/i,
  /\breport\s+format\b/i,
  /\beducational\b/i,
  /\bthis\s+is\s+(?:format|field)\s+education\b/i,
  /\bno\s+probes?\s+ran\b/i,
  /\bwere\s+not\s+generated\b/i,
  /\bnot\s+produced\s+by\s+an\s+executed\b/i,
  /\bformat\s+education\b/i,
  /\bwhat\s+local_action\.execute\s+means\b/i,
  /\bmeans?\s+in\s+(?:the\s+)?(?:stage\s*2a|broker)\b/i,
];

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
 * Extract distinct laev_* IDs from text.
 * @param {string} text
 * @returns {string[]}
 */
export function extractLaevIds(text) {
  const found = String(text || "").match(LAEV_ID_RE) || [];
  return [...new Set(found.map((id) => id.toLowerCase()))];
}

/**
 * Line containing index (inclusive of surrounding newlines' interior).
 * @param {string} text
 * @param {number} index
 */
function lineContaining(text, index) {
  const start = text.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
  let end = text.indexOf("\n", index);
  if (end < 0) end = text.length;
  return text.slice(start, end);
}

/**
 * Sentence-ish unit around index (bounded by .!? or blank line / start/end).
 * @param {string} text
 * @param {number} index
 */
function sentenceContaining(text, index) {
  const breakRe = /[.!?](?:\s|$)|(?:\n\s*\n)/g;
  let start = 0;
  let end = text.length;
  let m;
  while ((m = breakRe.exec(text)) !== null) {
    if (m.index + 1 <= index) start = breakRe.lastIndex;
    else {
      end = m.index + (m[0].startsWith("\n") ? 0 : 1);
      break;
    }
  }
  return text.slice(start, end);
}

/**
 * Local paragraph window for soft discourse classification.
 * @param {string} text
 * @param {number} index
 * @param {number} [before]
 * @param {number} [after]
 */
function localWindow(text, index, before = 320, after = 160) {
  const start = Math.max(0, index - before);
  const end = Math.min(text.length, index + after);
  return text.slice(start, end);
}

/**
 * True when the match's same line/sentence is quoted, attributed, or meta-teaching.
 * Used to suppress hard claims without a broad document-level "historical" bypass.
 * @param {string} text
 * @param {number} index
 */
function isSameUnitNonClaim(text, index) {
  const line = lineContaining(text, index);
  const sentence = sentenceContaining(text, index);
  const unit = `${line}\n${sentence}`;
  if (/^\s*[>"'`]/.test(line)) return true;
  const before = text.slice(Math.max(0, index - 100), index);
  if (
    /\b(?:prior|previous|old|past|earlier)\s+(?:report|audit|evidence|reply)\b/i.test(before) &&
    /\b(?:said|stated|showed|reported|quoted|read)\b/i.test(before)
  ) {
    return true;
  }
  return SAME_UNIT_NON_CLAIM_RES.some((re) => re.test(unit));
}

/**
 * True when soft-match local discourse is explanatory / denial / education.
 * @param {string} text
 * @param {number} index
 */
function isSoftNonClaimDiscourse(text, index) {
  if (isSameUnitNonClaim(text, index)) return true;
  const window = localWindow(text, index);
  return SOFT_NON_CLAIM_DISCOURSE_RES.some((re) => re.test(window));
}

/**
 * Find all regex matches with indices (global, non-overlapping scan).
 * @param {string} text
 * @param {RegExp} re
 * @returns {{ index: number, text: string }[]}
 */
function findAllMatches(text, re) {
  const flags = re.flags.includes("g") ? re.flags : `${re.flags}g`;
  const global = new RegExp(re.source, flags);
  const out = [];
  let m;
  while ((m = global.exec(text)) !== null) {
    out.push({ index: m.index, text: m[0] });
    if (m[0].length === 0) global.lastIndex += 1;
  }
  return out;
}

/**
 * Detect high-confidence false provenance claims in an LLM-only reply.
 *
 * Soft report-format tokens alone are never violations when local discourse is
 * explanatory / denial / format-education / quoted.
 * Soft tokens only count when classified as a positive current assertion.
 * Hard assertion forms always violate unless the same line/sentence is clearly
 * quoted or meta-teaching — document-level "historical" does not clear them.
 *
 * @param {string} content
 * @returns {{ violated: boolean, reasons: string[] }}
 */
export function detectLlmProvenanceViolations(content) {
  const t = String(content || "");
  const reasons = [];
  const seen = new Set();

  const push = (id) => {
    if (!seen.has(id)) {
      seen.add(id);
      reasons.push(id);
    }
  };

  // --- Hard current/fresh claims ---
  for (const { id, re } of HARD_CURRENT_CLAIM_RES) {
    const matches = findAllMatches(t, re);
    for (const match of matches) {
      if (isSameUnitNonClaim(t, match.index)) continue;
      push(id);
      break;
    }
  }

  const hardCount = reasons.length;

  // --- Soft report-format tokens ---
  const softPositiveClaimIds = [];
  const softPresentIds = [];
  for (const { id, re } of SOFT_REPORT_FORMAT_RES) {
    const matches = findAllMatches(t, re);
    if (!matches.length) continue;
    softPresentIds.push(id);
    for (const match of matches) {
      if (isSoftNonClaimDiscourse(t, match.index)) continue;
      softPositiveClaimIds.push(id);
      break;
    }
  }

  if (hardCount > 0) {
    // Annotate soft format tokens present alongside hard claims (e.g. banner + OBSERVED).
    for (const id of softPresentIds) push(id);
  } else {
    // Soft-only path: positive-assertion soft matches count; pure explanation does not.
    for (const id of softPositiveClaimIds) push(id);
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
