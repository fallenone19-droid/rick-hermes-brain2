/**
 * Chat integration for Stage 2A local action broker.
 * Distinguishes approved structured actions from unrestricted shell requests.
 *
 * Stage 2A.1: exact enabled actionId tokens (powershell.*) are structured
 * allowlisted references — not unrestricted_shell. Unknown IDs fail closed.
 *
 * Stage 2A.2: schema-aware validatedParams extraction from chat text
 * (registered param keys only — no blind key/value pass-through).
 *
 * Stage 2A.5: a mentioned / quoted / historical actionId is NOT execution
 * intent. Execution requires clear positive intent; explicit prohibitions
 * (do not run Stage 2A / inspect only / Stage 1 read-only) override mere
 * references. Ambiguous intent fails closed.
 */

import { executeLocalAction, localActionsCapabilitySummary } from "./index.js";
import { AUTHORITY_CLASSES } from "./authority.js";
import {
  ACTION_CATALOG,
  parseExactEnabledActionId,
} from "./catalog.js";
import { extractValidatedParamsFromChatText } from "./params.js";
import { classifySensitivity } from "../task-command.js";
import { patchChatRequestMeta } from "../chat-request-lifecycle.js";

export { extractValidatedParamsFromChatText } from "./params.js";

/**
 * Explicit prohibition of Stage 2A / local-action execution.
 * Wins over a mere actionId reference. Does NOT match "Do not run any other
 * action" (other ≠ all Stage 2A) when positive execute framing is present —
 * callers evaluate prohibition first only for clear no-execution wording.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function hasExplicitLocalActionExecutionProhibition(text) {
  const t = String(text || "");
  if (!t.trim()) return false;

  // Do not run/execute any Stage 2A (local) action(s).
  if (
    /\bdo\s+not\s+(?:run|execute)\s+any\s+stage\s*2a\b/i.test(t) ||
    /\bdo\s+not\s+(?:run|execute)\s+any\s+(?:stage\s*2a\s+)?(?:local\s+)?actions?\b/i.test(
      t,
    )
  ) {
    return true;
  }

  // Do not execute/run this action / the tests again / it again.
  if (
    /\bdo\s+not\s+(?:run|execute)\s+(?:the\s+)?(?:tests?\s+again|it\s+again|this\s+action|the\s+registered\s+action)\b/i.test(
      t,
    )
  ) {
    return true;
  }

  // Do not run/execute <enabled actionId> (direct prohibition of that ID).
  if (
    /\bdo\s+not\s+(?:run|execute)\s+(?:the\s+)?(?:action\s+)?powershell\.[a-z][a-z0-9_]*\b/i.test(
      t,
    )
  ) {
    return true;
  }

  // Inspect / evidence-only / read-only diagnostic framing (no Stage 2A execute).
  if (
    /\binspect\s+(?:existing\s+)?evidence\s+only\b/i.test(t) ||
    /\binspect\s+only\b/i.test(t) ||
    /\bread-?only\s+diagnostics?\s+only\b/i.test(t) ||
    /\buse\s+only\s+(?:your\s+)?stage\s*1\s+read-?only\b/i.test(t) ||
    /\bstage\s*1\s+read-?only\s+(?:local\s+)?diagnostics?\s+only\b/i.test(t)
  ) {
    return true;
  }

  return false;
}

/**
 * Line containing index (for quote / attribution checks).
 * @param {string} text
 * @param {number} index
 */
function lineContainingAt(text, index) {
  const start = text.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
  let end = text.indexOf("\n", index);
  if (end < 0) end = text.length;
  return text.slice(start, end);
}

/**
 * True when a positive-intent match sits in quoted / attributed / educational
 * non-execution discourse (same line or local attribution window).
 * Does NOT create a document-level "historical" bypass for bare imperatives.
 *
 * @param {string} text
 * @param {number} matchIndex
 */
function positiveIntentMatchIsNonClaim(text, matchIndex) {
  const line = lineContainingAt(text, matchIndex);
  if (/^\s*[>"'`]/.test(line)) return true;
  const before = text.slice(Math.max(0, matchIndex - 140), matchIndex);
  if (
    /\b(?:prior|previous|old|past|earlier)\s+(?:report|audit|evidence|reply|message)\b/i.test(
      before,
    ) &&
    /\b(?:said|stated|showed|reported|quoted|read)\b/i.test(before)
  ) {
    return true;
  }
  // Question / explain framing directed at the actionId (no imperative execute).
  if (
    /^\s*(?:what|why|how|when|where)\b/i.test(line) ||
    /\b(?:explain|describ(?:e|es|ing)|discuss(?:ing)?|document(?:ing)?)\b/i.test(
      line,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Find regex matches with indices.
 * @param {string} text
 * @param {RegExp} re
 * @returns {{ index: number, text: string }[]}
 */
function findIntentMatches(text, re) {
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
 * Affirmative execution verb directed at an action / actionId.
 * Class-level grammar — not a list of literal prompts.
 *
 * Recognizes clear equivalents of:
 *   Run the approved Control Center test action using powershell.…
 *   Run / Execute / Invoke / Call powershell.…
 *   Please run this action: powershell.…
 *   Use powershell.… to run the tests
 * plus existing actionId= / Stage 2A / broker framing.
 *
 * @param {string} text
 * @param {number} matchIndex
 */
function affirmativeExecutionVerbIsNegated(text, matchIndex) {
  return naturalLanguageRunIsNegated(text, matchIndex);
}

/**
 * Clear positive Stage 2A execution intent (not mere historical reference).
 * Fail closed when absent. Explicit prohibitions are evaluated by callers
 * (matchLocalActionIntent) before this helper.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function hasPositiveLocalActionExecutionIntent(text) {
  const t = String(text || "");
  if (!t.trim()) return false;

  /** @type {{ id: string, re: RegExp }[]} */
  const POSITIVE_INTENT_RES = [
    // Structured broker assignment: actionId = powershell.…
    {
      id: "action_id_assignment",
      re: /\bactionId\s*=\s*powershell\.[a-z][a-z0-9_]*\b/i,
    },
    // Stage 2A / broker framing (existing class).
    {
      id: "use_stage_2a",
      re: /\buse\s+(?:your\s+)?stage\s*2a\b/i,
    },
    {
      id: "local_action_broker",
      re: /\blocal\s+action\s+broker\b/i,
    },
    // Verb + optional fillers + exact actionId
    // (Run powershell.X / Execute the approved action powershell.X /
    //  Please run this action: powershell.X / Call powershell.X / …)
    {
      id: "verb_toward_action_id",
      re: /\b(?:please\s+)?(?:run|execute|invoke|call)(?:\s+(?:the|this|an?|only|approved|registered|control\s+center|cc|test|action|using|via))*\s*:?\s*powershell\.[a-z][a-z0-9_]*\b/i,
    },
    // Verb + … action (ID already present elsewhere in the message)
    // (Run the approved Control Center test action using …)
    {
      id: "verb_toward_action_noun",
      re: /\b(?:please\s+)?(?:run|execute|invoke|call)\s+(?:(?:the|this|an?|only|approved|registered|control\s+center|cc|test)\s+)*(?:registered\s+)?action\b/i,
    },
    // Use <actionId> to run/execute/…
    {
      id: "use_action_id_to_run",
      re: /\buse\s+powershell\.[a-z][a-z0-9_]*\s+to\s+(?:run|execute|invoke|call)\b/i,
    },
    // Legacy bare "execute" (kept for Stage 2A.5 positive prompts).
    {
      id: "bare_execute",
      re: /\bexecute\b/i,
    },
  ];

  for (const { re } of POSITIVE_INTENT_RES) {
    const matches = findIntentMatches(t, re);
    for (const match of matches) {
      if (affirmativeExecutionVerbIsNegated(t, match.index)) continue;
      if (positiveIntentMatchIsNonClaim(t, match.index)) continue;
      return true;
    }
  }

  return false;
}

/**
 * True when text contains any enabled Stage 2A powershell.* actionId token.
 * @param {string} text
 */
function textContainsEnabledActionIdToken(text) {
  const t = String(text || "");
  const re = /\b(powershell\.[a-z][a-z0-9_]*)\b/gi;
  let m;
  while ((m = re.exec(t)) !== null) {
    const id = String(m[1]).toLowerCase();
    const def = ACTION_CATALOG[id];
    if (def && def.enabled) return true;
  }
  return false;
}

/**
 * Natural-language verb phrase is under local "do not / don't / never …".
 * Used so "Do not run the control center tests" is not treated as execute.
 *
 * @param {string} text
 * @param {number} matchIndex
 */
function naturalLanguageRunIsNegated(text, matchIndex) {
  const t = String(text || "");
  const idx = Number(matchIndex) || 0;
  const before = t.slice(Math.max(0, idx - 80), idx);
  const left = before.replace(/[^\S\n]+/g, " ");
  return /\b(do\s+not|don't|dont|never|must\s+not|cannot|can't|can\s+not)\b(?:\s+\w+){0,6}\s*$/i.test(
    left,
  );
}

/**
 * Detect approved Stage 2A operational intents.
 * Prefer exact enabled actionId = … forms; otherwise natural-language phrases.
 *
 * Stage 2A.5: exact actionId presence alone is insufficient — requires
 * positive execution intent and must not be overridden by explicit
 * no-execution / Stage 1-only prohibitions.
 *
 * @param {string} text
 * @returns {{ actionId: string, authorityClass: string, source: string } | null}
 */
export function matchLocalActionIntent(text) {
  const t = String(text || "").trim();
  if (!t) return null;

  // Dangerous positive shell/cmd text still blocks structured-action treatment.
  const sens = classifySensitivity(t);
  if (sens.sensitivity === "sensitive" && sens.reason === "unrestricted_shell") {
    return null;
  }

  // Stage 2A.5: explicit no-execution / Stage 1-only wins over references.
  if (hasExplicitLocalActionExecutionProhibition(t)) {
    return null;
  }

  // Exact enabled actionId token (Stage 2A.1) — exclusive path when present.
  // Do not fall through to NL patterns that match ID suffixes
  // (e.g. run_control_center_tests inside powershell.run_control_center_tests).
  if (textContainsEnabledActionIdToken(t)) {
    const exact = parseExactEnabledActionId(t);
    if (!exact) {
      // Multiple distinct IDs or parse refusal — fail closed.
      return null;
    }
    // Refuse if message also contains unknown powershell.* tokens.
    const unknown = t.match(/\bpowershell\.[a-z][a-z0-9_]*\b/gi) || [];
    for (const raw of unknown) {
      const id = raw.toLowerCase();
      const def = ACTION_CATALOG[id] || ACTION_CATALOG[raw];
      if (!def || !def.enabled) {
        return null;
      }
    }
    // Mere historical / quoted reference without positive execute intent.
    if (!hasPositiveLocalActionExecutionIntent(t)) {
      return null;
    }
    return {
      actionId: exact.actionId,
      authorityClass: exact.authorityClass,
      source: "exact_action_id",
    };
  }

  // Unknown dotted powershell.* present without an enabled ID → fail closed.
  if (/\bpowershell\.[a-z][a-z0-9_]*\b/i.test(t)) {
    return null;
  }

  // Natural-language path — only when no enabled actionId token is present.
  const syncRe =
    /run\s+(the\s+)?(canonical\s+)?(rick\s+)?sync\b|canonical\s+rick\s+sync|rick_canonical_sync/i;
  const syncM = syncRe.exec(t);
  if (syncM && !naturalLanguageRunIsNegated(t, syncM.index)) {
    return {
      actionId: "powershell.rick_canonical_sync",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
      source: "natural_language",
    };
  }

  const testsRe =
    /run\s+(the\s+)?(control\s+center|cc)\s+tests\b|control\s+center\s+test\s+suite|\brun_control_center_tests\b/i;
  const testsM = testsRe.exec(t);
  if (testsM && !naturalLanguageRunIsNegated(t, testsM.index)) {
    return {
      actionId: "powershell.run_control_center_tests",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
      source: "natural_language",
    };
  }

  const buildRe =
    /build\s+(the\s+)?(latest\s+)?(rick\s+)?control\s+center\s+installer|package\s+(the\s+)?(rick\s+)?control\s+center|\bbuild_control_center_installer\b/i;
  const buildM = buildRe.exec(t);
  if (buildM && !naturalLanguageRunIsNegated(t, buildM.index)) {
    return {
      actionId: "powershell.build_control_center_installer",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
      source: "natural_language",
    };
  }

  const copyRe =
    /copy\s+(the\s+)?(verified\s+)?(installer|setup)\s+to\s+(the\s+)?desktop|\bcopy_verified_installer\b/i;
  const copyM = copyRe.exec(t);
  if (copyM && !naturalLanguageRunIsNegated(t, copyM.index)) {
    return {
      actionId: "powershell.copy_verified_installer_to_desktop",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
      source: "natural_language",
    };
  }

  // Require process/running wording — bare "control center status" is diagnostics/LLM.
  if (
    /control\s+center\s+process\s+status/i.test(t) ||
    /is\s+(the\s+)?(rick\s+)?control\s+center\s+running/i.test(t) ||
    /\bcontrol_center_process_status\b/i.test(t)
  ) {
    return {
      actionId: "powershell.control_center_process_status",
      authorityClass: AUTHORITY_CLASSES.READ_ONLY,
      source: "natural_language",
    };
  }

  const startRe =
    /^(please\s+)?(start|launch)\s+(the\s+)?(rick\s+)?control\s+center\b|\bstart_control_center\b/i;
  const startM = startRe.exec(t);
  if (startM && !naturalLanguageRunIsNegated(t, startM.index)) {
    return {
      actionId: "powershell.start_control_center",
      authorityClass: AUTHORITY_CLASSES.SAFE_LOCAL_OPERATION,
      source: "natural_language",
    };
  }

  const restartRe =
    /restart\s+(the\s+)?(rick\s+)?control\s+center\b|\brestart_control_center\b/i;
  const restartM = restartRe.exec(t);
  if (restartM && !naturalLanguageRunIsNegated(t, restartM.index)) {
    return {
      actionId: "powershell.restart_control_center",
      authorityClass: AUTHORITY_CLASSES.BOUNDED_REPAIR,
      source: "natural_language",
    };
  }

  return null;
}

export function isLocalActionIntent(text) {
  return matchLocalActionIntent(text) != null;
}

/**
 * Map structured Stage 2A execution outcome → chat_request lifecycle state.
 * Never parses human-readable reply text.
 *
 * Rules:
 * - proven complete / proven pre-execution block → COMPLETED
 * - structured TIMEOUT (outer race; handler may still finish) → UNKNOWN
 * - structured UNKNOWN / uncertain effect → UNKNOWN
 * - TIMED_OUT only if underlying termination is proven (not available today)
 *
 * @param {object} outcome from tryLocalActionChatOutcome
 * @returns {{ chatState: 'COMPLETED'|'UNKNOWN'|'TIMED_OUT', reason: string }}
 */
export function classifyStage2aChatLifecycle(outcome) {
  if (!outcome || outcome.matched !== true) {
    return { chatState: "COMPLETED", reason: "STAGE2A_UNMATCHED" };
  }
  const code = String(outcome.errorCode || "");
  const status = String(outcome.status || "");

  // Outer timeout race resolves TIMEOUT while underlying handler may still finish.
  if (code === "TIMEOUT" || status === "TIMEOUT") {
    return {
      chatState: "UNKNOWN",
      reason: "STAGE2A_STRUCTURED_TIMEOUT",
    };
  }
  if (
    code === "STAGE2A_UNCERTAIN_OUTCOME" ||
    status === "UNKNOWN" ||
    outcome.uncertainEffect === true
  ) {
    return { chatState: "UNKNOWN", reason: "STAGE2A_UNCERTAIN_EFFECT" };
  }

  // Proven non-execution (validation / bounded-repair wait / pre-exec block).
  if (outcome.executionBegan !== true) {
    return {
      chatState: "COMPLETED",
      reason: "STAGE2A_PROVEN_NON_EXECUTION",
    };
  }

  // Handler returned a terminal structured result (success or proven fail).
  return { chatState: "COMPLETED", reason: "STAGE2A_PROVEN_COMPLETE" };
}

/**
 * Structured Stage 2A chat outcome (preferred for lifecycle decisions).
 * Returns null when not an action intent.
 *
 * @param {string} text
 * @param {object} [opts]
 * @returns {Promise<object|null>}
 */
export async function tryLocalActionChatOutcome(text, opts = {}) {
  const matched = matchLocalActionIntent(text);
  if (!matched) return null;

  if (matched.authorityClass === AUTHORITY_CLASSES.BOUNDED_REPAIR) {
    const reply = [
      "BOUNDED_REPAIR action recognized: powershell.restart_control_center",
      "This requires an approved bound approval before execution.",
      "Chat wording alone does not authorize repair.",
      "ARBITRARY_POWERSHELL = NO · MODEL_GENERATED_SHELL = NO",
      "Create/approve a LOCAL_ACTION_RESTART_CONTROL_CENTER bound approval, then retry via local_action.execute.",
    ].join("\n");
    return {
      matched: true,
      reply,
      ok: true,
      status: "WAITING_APPROVAL",
      errorCode: null,
      lactRequestId: null,
      evidenceId: null,
      executionBegan: false,
      uncertainEffect: false,
      boundedRepairWait: true,
      actionId: matched.actionId,
      result: null,
    };
  }

  // Stage 2A.2: extract only schema-registered params for this actionId.
  const extracted = extractValidatedParamsFromChatText(matched.actionId, text);
  if (!extracted.ok) {
    const blocked = {
      ok: false,
      status: "BLOCKED",
      errorCode: extracted.errorCode,
      message: extracted.message,
      epistemology: "BLOCKED",
      authorityClass: matched.authorityClass,
    };
    return {
      matched: true,
      reply: formatLocalActionReply(matched.actionId, blocked),
      ok: false,
      status: "BLOCKED",
      errorCode: extracted.errorCode || "BLOCKED",
      lactRequestId: null,
      evidenceId: null,
      executionBegan: false,
      uncertainEffect: false,
      actionId: matched.actionId,
      result: blocked,
    };
  }

  let result = await executeLocalAction({
    actionId: matched.actionId,
    validatedParams: extracted.params || {},
    actor: opts.actor || "rick-chat",
    sessionId: opts.sessionId,
    chatSessionId: opts.chatSessionId,
    chatRequestId: opts.chatRequestId,
    clientRequestId: opts.clientRequestId,
    auditFile: opts.auditFile,
    deps: opts.deps,
  });

  if (opts.chatRequestId && result?.requestId) {
    try {
      patchChatRequestMeta(opts.chatRequestId, {
        lact_request_id: result.requestId,
      });
    } catch {
      /* correlation best-effort */
    }
  }

  // Test-only: prove UNKNOWN path after execution has begun (never used in production UX).
  if (opts.forceThrowAfterExecuteBegin === true) {
    const err = new Error("STAGE2A_POST_EXECUTE_THROW");
    err.code = "STAGE2A_UNCERTAIN_OUTCOME";
    err.executionBegan = true;
    err.lactRequestId = result?.requestId || null;
    throw err;
  }

  // Test-only: structured TIMEOUT after execution began (outer race class).
  // Does not invent termination proof — lifecycle must treat as UNKNOWN.
  if (opts.forceStructuredTimeoutResult === true) {
    result = {
      ...result,
      ok: false,
      status: "BLOCKED",
      errorCode: "TIMEOUT",
      message: "action timed out",
      epistemology: "BLOCKED",
    };
  }

  let reply = formatLocalActionReply(matched.actionId, result);
  // Echo schema-extracted target for auditability (hash-only actions).
  if (matched.actionId === "powershell.file_sha256") {
    const shown =
      extracted.displayParams?.target ||
      extracted.displayParams?.path ||
      extracted.params?.path ||
      extracted.params?.target;
    if (shown) {
      reply += `\nvalidatedParams.target = ${shown}`;
    }
  }

  const errorCode = result?.errorCode || null;
  const status = result?.status || (result?.ok ? "OK" : "BLOCKED");
  const isTimeout = errorCode === "TIMEOUT" || status === "TIMEOUT";

  return {
    matched: true,
    reply,
    ok: result?.ok === true,
    status,
    errorCode,
    lactRequestId: result?.requestId || null,
    evidenceId: result?.evidenceId || null,
    executionBegan: true,
    uncertainEffect: isTimeout,
    verdict: result?.verdict || null,
    actionId: matched.actionId,
    result,
  };
}

/**
 * Deterministic chat handler for Stage 2A actions.
 * Returns null when not an action intent.
 * BOUNDED_REPAIR returns waiting-approval text without executing.
 *
 * Prefer tryLocalActionChatOutcome when lifecycle state must be decided.
 *
 * @param {string} text
 * @param {object} [opts]
 * @returns {Promise<string|null>}
 */
export async function tryLocalActionChatAnswer(text, opts = {}) {
  const outcome = await tryLocalActionChatOutcome(text, opts);
  if (!outcome) return null;
  return outcome.reply;
}

export function formatLocalActionReply(actionId, result) {
  const authority =
    result.authorityClass ||
    ACTION_CATALOG[actionId]?.authorityClass ||
    "UNKNOWN";
  // Fail-closed display: a non-PASS test verdict must never present as OK/green,
  // even if a buggy caller left ok=true / status=OK.
  const statusForDisplay = (() => {
    if (result.verdict != null && result.verdict !== "") {
      if (result.verdict === "PASS") return result.status || "OK";
      return result.status && result.status !== "OK"
        ? result.status
        : "FAILED";
    }
    return result.status || (result.ok ? "OK" : "BLOCKED");
  })();
  const lines = [
    `Local action broker (Stage 2A) — actionId=${actionId}`,
    `ACTION_ID = ${actionId}`,
    `AUTHORITY_CLASS = ${authority}`,
    `RESULT = ${statusForDisplay}`,
    `STATUS = ${statusForDisplay}`,
    `EVIDENCE_ID = ${result.evidenceId || "UNKNOWN"}`,
    `AUDIT_EVIDENCE_ID = ${result.evidenceId || "UNKNOWN"}`,
    `EPISTEMOLOGY = ${result.epistemology || "UNKNOWN"}`,
  ];
  if (result.errorCode) lines.push(`ERROR = ${result.errorCode}`);
  if (result.message) lines.push(`MESSAGE = ${result.message}`);
  if (result.observedSourceCommit) {
    lines.push(`OBSERVED_SOURCE_COMMIT = ${result.observedSourceCommit}`);
  }
  if (result.verdict) lines.push(`VERDICT = ${result.verdict}`);
  if (result.counts) {
    lines.push(
      `TEST_COUNTS = pass=${result.counts.pass} fail=${result.counts.fail} tests=${result.counts.tests}`,
    );
  }
  if (result.installerPath) lines.push(`INSTALLER_PATH = ${result.installerPath}`);
  if (result.installerSha256) {
    lines.push(`INSTALLER_SHA256 = ${result.installerSha256}`);
  }
  if (result.PACKAGED_CONTROL_CENTER_COMMIT_VALID) {
    lines.push(
      `PACKAGED_CONTROL_CENTER_COMMIT_VALID = ${result.PACKAGED_CONTROL_CENTER_COMMIT_VALID}`,
    );
  }
  if (result.destinationPath) {
    lines.push(`DESTINATION = ${result.destinationPath}`);
  }
  if (typeof result.running === "boolean") {
    lines.push(`RUNNING = ${result.running ? "YES" : "NO"}`);
    lines.push(`CONTROL_CENTER_RUNNING = ${result.running ? "YES" : "NO"}`);
  }
  if (Array.isArray(result.matches)) {
    lines.push(
      `PROCESS_EVIDENCE = ${result.matches.length ? JSON.stringify(result.matches).slice(0, 400) : "NONE"}`,
    );
  } else if (actionId === "powershell.control_center_process_status") {
    lines.push(
      `PROCESS_EVIDENCE = ${result.epistemology === "UNKNOWN" ? "UNAVAILABLE" : "NONE"}`,
    );
  }
  if (result.sha256) lines.push(`SHA256 = ${result.sha256}`);
  lines.push("ARBITRARY_POWERSHELL = NO");
  lines.push("ARBITRARY_SHELL = NO");
  lines.push(
    `WRITE_OR_REPAIR = ${
      authority === AUTHORITY_CLASSES.BOUNDED_REPAIR ? "BOUNDED_REPAIR_GATED" : "NO"
    }`,
  );
  lines.push(
    "MODEL_GENERATED_SHELL = NO · GIT_PUSH = DEFERRED_STAGE_2B",
  );
  return lines.join("\n");
}

export function localActionsSystemHint() {
  const cap = localActionsCapabilitySummary();
  return [
    "Stage 2A local action broker: local_action.execute({ actionId, validatedParams }).",
    `Approved actions: ${cap.actions.join(", ")}`,
    "Exact enabled actionId tokens are structured allowlisted references — not unrestricted shell.",
    "Never invent PowerShell -Command text. Never claim arbitrary shell.",
    `GIT_PUSH_CAPABILITY=${cap.gitPushCapability}.`,
    "Diagnostician remains READ-ONLY and cannot execute these actions.",
  ].join(" ");
}
