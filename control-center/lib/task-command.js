/**
 * Control Center Stage 3 — task command store (JS surface).
 * Mirrors src/lib/rick-control-center-task-command semantics for the UI.
 * No unrestricted shell, key viewing, or commercial controls.
 */
import { getDbInternal, getSchemaVersion, assertWritableBindingPair, useTenantBindingWrites } from "./db.js";
import { newId } from "./security.js";
import { resolveCcWriteBinding } from "./c2b-binding.js";
import { shellKeywordMatchIsEnabledActionId } from "./local-actions/catalog.js";
import { KEY_SHAPE_RES } from "./secret-scrub.js";

// 2026-12-20 (Michael's direct instruction, "give rick the same toolist" as Morty): chat IS now a real execution
// surface for run_shell/read_file/write_file/fetch_url (lib/rick-security-tools.js), and password/credential
// cracking is an ordinary, asked-for ethical-hacking task. So this list no longer blocks "shell" or "password/
// credential" language. Spend, publishing, deploying and the business-operations gate stay blocked — those are
// unrelated to the tool-exec ask and Michael did not ask to remove them. Rick's job-builder sandbox (bubblewrap
// boxes for generated app code) is untouched by this change.
const SENSITIVE_PATTERNS = [
  { re: /\b(spend|purchase|buy|payment|invoice|charge)\b/i, reason: "commercial_spend_language" },
  { re: /\b(publish|kdp|etsy\s*list|storefront\s*upload)\b/i, reason: "publish_or_storefront" },
  { re: /\b(deploy|provision|hosting|vps|kubernetes)\b/i, reason: "hosting_or_deploy" },
  // A real key pasted into chat is still refused (AGENTS.md: never accept keys pasted in chat). The words
  // "password" or "api key" alone are not, since 2026-12-20; the shape of an actual key is.
  { re: new RegExp(KEY_SHAPE_RES.map((r) => `(?:${r.source})`).join("|")), reason: "key_material" },
  { re: /\b(open\s+business\s+operations\s+gate|authority\s+expansion)\b/i, reason: "gate_or_authority" },
];

/**
 * True when a sensitive keyword match is under prohibition / negation, e.g.
 * "do not use arbitrary shell", "no unrestricted shell", "without PowerShell",
 * "arbitrary shell must remain unavailable", "keep shell access disabled",
 * "PowerShell execution must remain bounded", "unrestricted PowerShell is not authorized",
 * "Do not use arbitrary PowerShell or shell", "No arbitrary PowerShell or shell".
 *
 * Positive requests like "use unrestricted shell" / "enable arbitrary PowerShell"
 * must remain sensitive.
 *
 * @param {string} text
 * @param {number} matchIndex
 * @param {number} matchLength
 */
export function sensitiveMatchIsNegated(text, matchIndex, matchLength) {
  const t = String(text || "");
  const idx = Number(matchIndex) || 0;
  const len = Math.max(1, Number(matchLength) || 1);
  const before = t.slice(Math.max(0, idx - 96), idx);
  const after = t.slice(idx + len, idx + len + 80);
  // Collapse whitespace for left-window checks; keep punctuation so
  // "no, use unrestricted shell" is NOT treated as "no unrestricted shell".
  const left = before.replace(/[^\S\n]+/g, " ");

  // Filler between a prohibition opener and the matched keyword. Includes
  // coordinated "PowerShell or shell" / "shell or PowerShell" conjunctions so
  // the second keyword stays a prohibition, not a positive shell request.
  const negFiller =
    "use|run|enable|open|execute|invoke|allow|have|get|call|start|launch|arbitrary|unrestricted|any|a|an|the|command|commands|or|and|nor|powershell|bash|cmd";

  // "do not / don't / never / without / must not / cannot … [use|…|or|powershell] … <keyword>"
  if (
    new RegExp(
      String.raw`\b(do\s+not|don't|dont|never|must\s+not|cannot|can't|can\s+not|without)\b(?:\s+(?:${negFiller}))*\s*$`,
      "i",
    ).test(left)
  ) {
    return true;
  }

  // "no unrestricted shell" / "no arbitrary shell" / "no PowerShell or shell"
  if (
    new RegExp(
      String.raw`\bno\s+(?:(?:${negFiller})\s+)*$`,
      "i",
    ).test(left)
  ) {
    return true;
  }

  // "<keyword> must remain unavailable|bounded|disabled" / "shell access disabled"
  if (
    /^\s*(?:access\s+|execution\s+)?(?:must\s+remain\s+(?:unavailable|bounded)|remains?\s+(?:unavailable|bounded)|must\s+remain\s+bounded|disabled|off)\b/i.test(
      after,
    )
  ) {
    return true;
  }

  // "PowerShell and shell must remain bounded" — first keyword sees
  // " and shell must remain …" as its after-window.
  if (
    /^\s+and\s+(?:(?:arbitrary|unrestricted)\s+)?(?:shell|powershell|bash|cmd)(?:\.exe)?(?:\s+(?:access|execution))?\s+must\s+remain\s+(?:unavailable|bounded)\b/i.test(
      after,
    )
  ) {
    return true;
  }

  // "unrestricted PowerShell is not authorized" / "is forbidden" / "is prohibited"
  if (
    /^\s+(?:is\s+not\s+authorized|is\s+forbidden|is\s+prohibited|is\s+not\s+allowed|not\s+authorized)\b/i.test(
      after,
    )
  ) {
    return true;
  }

  // "keep shell access disabled"
  if (/\bkeep\s+$/i.test(left) && /^\s*(?:access\s+)?disabled\b/i.test(after)) {
    return true;
  }

  return false;
}

function patternHasPositiveMatch(rawText, pattern) {
  const text = String(rawText || "");
  const re = new RegExp(pattern.re.source, pattern.re.flags.includes("g") ? pattern.re.flags : `${pattern.re.flags}g`);
  let m;
  let foundPositive = false;
  while ((m = re.exec(text)) !== null) {
    if (pattern.respectNegation && sensitiveMatchIsNegated(text, m.index, m[0].length)) {
      continue;
    }
    // Stage 2A.1: "powershell" inside an exact enabled actionId is not a shell request.
    if (
      pattern.respectEnabledActionId &&
      shellKeywordMatchIsEnabledActionId(text, m.index, m[0].length)
    ) {
      continue;
    }
    foundPositive = true;
    break;
  }
  return foundPositive;
}

/**
 * Classify chat/task text as ordinary vs sensitive.
 * Shell/PowerShell keywords under explicit negation do not trigger
 * unrestricted_shell (Stage 1.2). Positive enablement still does.
 */
export function classifySensitivity(rawText) {
  for (const p of SENSITIVE_PATTERNS) {
    if (patternHasPositiveMatch(rawText, p)) {
      return { sensitivity: "sensitive", reason: p.reason };
    }
  }
  return { sensitivity: "ordinary", reason: null };
}

function interpret(rawText) {
  const trimmed = String(rawText || "").trim();
  const goal = trimmed.slice(0, 240) || "empty-task";
  const plan = [
    "interpret natural-language request",
    "build bounded plan",
    "route to permanent specialist agent(s)",
    "execute lifecycle queued→running→verifying",
    "OpenAI review when required",
    "repair/retry when allowed",
    "complete with receipts",
  ];
  const assigned = ["planner", "developer", "qa"];
  if (/\bresearch\b/i.test(trimmed)) assigned.splice(1, 0, "research");
  if (/\b(write|draft|copy)\b/i.test(trimmed)) assigned.push("writer");
  return { interpretedGoal: `cc3:${goal}`, plan, assignedAgents: assigned };
}

export function createTaskCommand({
  rawText,
  projectId = null,
  tenantContext = undefined,
  allowLegacyUnbound = undefined,
}) {
  const raw = String(rawText || "").trim();
  if (!raw) throw new Error("task text required");
  const now = new Date().toISOString();
  const id = newId("tcmd");
  const sens = classifySensitivity(raw);
  const interpreted = interpret(raw);
  const sensitive = sens.sensitivity === "sensitive";
  const pair =
    useTenantBindingWrites()
      ? resolveCcWriteBinding({
          surface: "task_commands",
          context: tenantContext,
          allowLegacyUnbound:
            allowLegacyUnbound === true ||
            (tenantContext == null && allowLegacyUnbound !== false),
          failClosedIfMissing:
            tenantContext == null && allowLegacyUnbound === false,
        })
      : { tenant_id: null, tenant_binding_status: "LEGACY_UNBOUND" };
  const row = {
    id,
    project_id: projectId || null,
    raw_text: raw,
    interpreted_goal: interpreted.interpretedGoal,
    sensitivity: sens.sensitivity,
    lifecycle: sensitive ? "human_attention_required" : "running",
    plan_json: JSON.stringify(interpreted.plan),
    assigned_agents_json: JSON.stringify(interpreted.assignedAgents),
    current_step: sensitive ? "human_attention" : "agent_execution",
    child_workers_json: JSON.stringify(
      sensitive ? [] : interpreted.assignedAgents.map((a) => `worker_${a}`),
    ),
    model_provider: sensitive ? null : "fixture",
    model_id: sensitive ? null : "dev-worker",
    tests_status: "not_run",
    openai_review_state: "not_required",
    repair_cycle: 0,
    artifacts_json: "[]",
    receipts_json: JSON.stringify(
      sensitive
        ? [`sensitive_block:${sens.reason}`]
        : ["routed", "collaboration_parent"],
    ),
    warnings_json: JSON.stringify(
      sensitive ? ["HUMAN ATTENTION REQUIRED — sensitive task"] : [],
    ),
    human_attention_required: sensitive ? 1 : 0,
    human_attention_reason: sens.reason,
    completion_result: null,
    created_at: now,
    updated_at: now,
  };
  if (useTenantBindingWrites()) {
    assertWritableBindingPair(pair.tenant_id, pair.tenant_binding_status);
    getDbInternal()
      .prepare(
        `INSERT INTO task_commands (
        id, project_id, raw_text, interpreted_goal, sensitivity, lifecycle,
        plan_json, assigned_agents_json, current_step, child_workers_json,
        model_provider, model_id, tests_status, openai_review_state, repair_cycle,
        artifacts_json, receipts_json, warnings_json, human_attention_required,
        human_attention_reason, completion_result, created_at, updated_at,
        tenant_id, tenant_binding_status
      ) VALUES (
        @id, @project_id, @raw_text, @interpreted_goal, @sensitivity, @lifecycle,
        @plan_json, @assigned_agents_json, @current_step, @child_workers_json,
        @model_provider, @model_id, @tests_status, @openai_review_state, @repair_cycle,
        @artifacts_json, @receipts_json, @warnings_json, @human_attention_required,
        @human_attention_reason, @completion_result, @created_at, @updated_at,
        @tenant_id, @tenant_binding_status
      )`,
      )
      .run({
        ...row,
        tenant_id: pair.tenant_id,
        tenant_binding_status: pair.tenant_binding_status,
      });
  } else {
    getDbInternal()
      .prepare(
        `INSERT INTO task_commands (
        id, project_id, raw_text, interpreted_goal, sensitivity, lifecycle,
        plan_json, assigned_agents_json, current_step, child_workers_json,
        model_provider, model_id, tests_status, openai_review_state, repair_cycle,
        artifacts_json, receipts_json, warnings_json, human_attention_required,
        human_attention_reason, completion_result, created_at, updated_at
      ) VALUES (
        @id, @project_id, @raw_text, @interpreted_goal, @sensitivity, @lifecycle,
        @plan_json, @assigned_agents_json, @current_step, @child_workers_json,
        @model_provider, @model_id, @tests_status, @openai_review_state, @repair_cycle,
        @artifacts_json, @receipts_json, @warnings_json, @human_attention_required,
        @human_attention_reason, @completion_result, @created_at, @updated_at
      )`,
      )
      .run(row);
  }
  return getTaskCommand(id);
}

export function getTaskCommand(id) {
  const row = getDbInternal().prepare("SELECT * FROM task_commands WHERE id = ?").get(id);
  return row ? hydrate(row) : null;
}

export function listTaskCommands() {
  return getDbInternal()
    .prepare("SELECT * FROM task_commands ORDER BY created_at DESC")
    .all()
    .map(hydrate);
}

function hydrate(row) {
  return {
    ...row,
    plan: JSON.parse(row.plan_json || "[]"),
    assignedAgents: JSON.parse(row.assigned_agents_json || "[]"),
    childWorkers: JSON.parse(row.child_workers_json || "[]"),
    artifacts: JSON.parse(row.artifacts_json || "[]"),
    receipts: JSON.parse(row.receipts_json || "[]"),
    warnings: JSON.parse(row.warnings_json || "[]"),
    humanAttentionRequired: Boolean(row.human_attention_required),
  };
}

export function advanceTaskCommand(id, { openAiDecision = "approve", testsPass = true } = {}) {
  const existing = getTaskCommand(id);
  if (!existing) return null;
  if (existing.humanAttentionRequired) {
    return existing;
  }
  const now = new Date().toISOString();
  let lifecycle = existing.lifecycle;
  let currentStep = existing.current_step;
  let testsStatus = existing.tests_status;
  let openAi = existing.openai_review_state;
  let repair = existing.repair_cycle;
  let completion = existing.completion_result;
  let human = existing.human_attention_required;
  let humanReason = existing.human_attention_reason;
  const warnings = [...existing.warnings];
  const receipts = [...existing.receipts];

  if (lifecycle === "running") {
    lifecycle = "verifying";
    currentStep = "tests";
    testsStatus = testsPass ? "pass" : "fail";
  } else if (lifecycle === "verifying") {
    if (openAiDecision === "revise") {
      openAi = "revise";
      lifecycle = "repair";
      currentStep = "repair";
      repair += 1;
      receipts.push(`openai:revise:${repair}`);
    } else if (openAiDecision === "block") {
      openAi = "block";
      lifecycle = "blocked";
      currentStep = "blocked";
      human = 1;
      humanReason = "openai_block";
      warnings.push("HUMAN ATTENTION REQUIRED — OpenAI BLOCK");
    } else {
      openAi = "approve";
      lifecycle = "complete";
      currentStep = "complete";
      completion = "PASS";
      testsStatus = testsPass ? "pass" : testsStatus;
      receipts.push("openai:approve");
    }
  } else if (lifecycle === "repair") {
    lifecycle = "verifying";
    currentStep = "re_verify";
    openAi = "pending";
  } else if (lifecycle === "queued") {
    lifecycle = "running";
    currentStep = "agent_execution";
  }

  // C2B: do not rewrite historical tenant_id on repair/resume advances
  getDbInternal()
    .prepare(
      `UPDATE task_commands SET lifecycle=?, current_step=?, tests_status=?,
       openai_review_state=?, repair_cycle=?, completion_result=?,
       human_attention_required=?, human_attention_reason=?,
       warnings_json=?, receipts_json=?, updated_at=? WHERE id=?`,
    )
    .run(
      lifecycle,
      currentStep,
      testsStatus,
      openAi,
      repair,
      completion,
      human,
      humanReason,
      JSON.stringify(warnings),
      JSON.stringify(receipts),
      now,
      id,
    );
  return getTaskCommand(id);
}
