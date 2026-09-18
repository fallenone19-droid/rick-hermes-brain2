/**
 * Tool consequence classification for runtime autonomy enforcement.
 * Registry identity preferred over name heuristics; UNKNOWN fails closed.
 */
export type ToolConsequence =
  | "READ_ONLY"
  | "LOCAL_REVERSIBLE_WRITE"
  | "LOCAL_DESTRUCTIVE"
  | "EXTERNAL_COMMUNICATION"
  | "PUBLISH"
  | "DEPLOY"
  | "FINANCIAL"
  | "ACCOUNT_CHANGE"
  | "CREDENTIAL_ACCESS"
  | "SYSTEM_META"
  | "UNKNOWN";

export type ToolExecutionSemantics =
  | "REAL"
  | "PACKAGE_ONLY"
  | "DRY_RUN"
  | "PLAN";

export type ToolConsequenceDescriptor = {
  name: string;
  consequence: ToolConsequence;
  /** Current handlers that only prepare packages/plans (not live publish). */
  semantics?: ToolExecutionSemantics;
  /** Free-text action summary for gate / user messaging. */
  actionSummary?: string;
};

/** Tools that must run so the gate/approvals system itself remains usable. */
export const SYSTEM_META_TOOLS = new Set([
  "classify_intent",
  "autonomy_levels",
  "autonomy_recommend",
  "autonomy_set",
  "autonomy_gate",
  "autonomy_escalate",
  "autonomy_policy",
  "autonomy_sync_vault",
  "autonomy_status",
  "request_approval",
  "list_approvals",
  "resolve_approval",
  "grant_tool_approval",
  "list_tool_approvals",
]);

/**
 * Canonical consequence registry. Tools omitted → UNKNOWN (fail closed).
 * Name heuristics remain a fallback safety net only.
 */
export const TOOL_CONSEQUENCE_REGISTRY: Record<string, ToolConsequenceDescriptor> =
  {
    // Meta / autonomy
    classify_intent: { name: "classify_intent", consequence: "SYSTEM_META" },
    autonomy_levels: { name: "autonomy_levels", consequence: "SYSTEM_META" },
    autonomy_recommend: {
      name: "autonomy_recommend",
      consequence: "SYSTEM_META",
    },
    autonomy_set: { name: "autonomy_set", consequence: "SYSTEM_META" },
    autonomy_gate: { name: "autonomy_gate", consequence: "SYSTEM_META" },
    autonomy_escalate: {
      name: "autonomy_escalate",
      consequence: "SYSTEM_META",
    },
    autonomy_policy: { name: "autonomy_policy", consequence: "SYSTEM_META" },
    autonomy_sync_vault: {
      name: "autonomy_sync_vault",
      consequence: "SYSTEM_META",
    },
    autonomy_status: { name: "autonomy_status", consequence: "SYSTEM_META" },
    request_approval: {
      name: "request_approval",
      consequence: "SYSTEM_META",
    },
    list_approvals: { name: "list_approvals", consequence: "SYSTEM_META" },
    resolve_approval: {
      name: "resolve_approval",
      consequence: "SYSTEM_META",
    },
    grant_tool_approval: {
      name: "grant_tool_approval",
      consequence: "SYSTEM_META",
    },
    list_tool_approvals: {
      name: "list_tool_approvals",
      consequence: "SYSTEM_META",
    },

    // Phase 0/11 legacy alias — delegates to Model Manager (same family as model_route)
    route_model: {
      name: "route_model",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary:
        "Legacy route_model alias → Model Manager (not forever-lock; not publish/spend)",
    },

    // Cyber Stage 2 — host inspection (read) / firewall mutation (account change)
    cyber_host_env: { name: "cyber_host_env", consequence: "READ_ONLY" },
    cyber_port_scan: { name: "cyber_port_scan", consequence: "READ_ONLY" },
    cyber_security_status: {
      name: "cyber_security_status",
      consequence: "READ_ONLY",
    },
    cyber_firewall_propose: {
      name: "cyber_firewall_propose",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    cyber_firewall_validate: {
      name: "cyber_firewall_validate",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    cyber_firewall_apply: {
      name: "cyber_firewall_apply",
      consequence: "ACCOUNT_CHANGE",
      semantics: "REAL",
      actionSummary: "Apply OS firewall plan (host mutation — requires approval)",
    },
    cyber_firewall_verify: {
      name: "cyber_firewall_verify",
      consequence: "READ_ONLY",
    },
    cyber_firewall_rollback: {
      name: "cyber_firewall_rollback",
      consequence: "ACCOUNT_CHANGE",
      semantics: "REAL",
      actionSummary: "Rollback OS firewall plan",
    },
    cyber_security_health: {
      name: "cyber_security_health",
      consequence: "READ_ONLY",
    },
    cyber_provider_gate: {
      name: "cyber_provider_gate",
      consequence: "READ_ONLY",
    },
    cyber_lockdown_enter: {
      name: "cyber_lockdown_enter",
      consequence: "ACCOUNT_CHANGE",
      semantics: "REAL",
      actionSummary: "Enter security lockdown (requires Michael/system approval)",
    },
    cyber_lockdown_exit: {
      name: "cyber_lockdown_exit",
      consequence: "ACCOUNT_CHANGE",
      semantics: "REAL",
      actionSummary: "Exit security lockdown",
    },

    // Read / research / status
    recall: { name: "recall", consequence: "READ_ONLY" },
    vault_read: { name: "vault_read", consequence: "READ_ONLY" },
    vault_list: { name: "vault_list", consequence: "READ_ONLY" },
    core_status: { name: "core_status", consequence: "READ_ONLY" },
    research_run: { name: "research_run", consequence: "READ_ONLY" },
    research_score: { name: "research_score", consequence: "READ_ONLY" },
    research_compare: { name: "research_compare", consequence: "READ_ONLY" },
    research_promote_queue: {
      name: "research_promote_queue",
      consequence: "READ_ONLY",
    },
    opp_status: { name: "opp_status", consequence: "READ_ONLY" },
    opp_start: { name: "opp_start", consequence: "LOCAL_REVERSIBLE_WRITE" },
    opp_scan: { name: "opp_scan", consequence: "LOCAL_REVERSIBLE_WRITE" },
    opp_collect: { name: "opp_collect", consequence: "LOCAL_REVERSIBLE_WRITE" },
    opp_score: { name: "opp_score", consequence: "LOCAL_REVERSIBLE_WRITE" },
    opp_rank: { name: "opp_rank", consequence: "LOCAL_REVERSIBLE_WRITE" },
    opp_challenge: {
      name: "opp_challenge",
      consequence: "LOCAL_REVERSIBLE_WRITE",
    },
    opp_experiment: {
      name: "opp_experiment",
      consequence: "LOCAL_REVERSIBLE_WRITE",
    },
    opp_dashboard: {
      name: "opp_dashboard",
      consequence: "LOCAL_REVERSIBLE_WRITE",
    },
    opp_track: { name: "opp_track", consequence: "LOCAL_REVERSIBLE_WRITE" },

    // Trend + Scout (research/planning — not spend/publish)
    trend_analyze: {
      name: "trend_analyze",
      consequence: "READ_ONLY",
      semantics: "PLAN",
      actionSummary: "Trend analysis via research — no spend/publish",
    },
    scout_run_now: {
      name: "scout_run_now",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Opportunity scout research/planning run",
    },
    scout_status: { name: "scout_status", consequence: "READ_ONLY" },
    scout_pause: {
      name: "scout_pause",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Disable future scout runs",
    },
    scout_enable: {
      name: "scout_enable",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Enable scout runs",
    },
    scout_attention: { name: "scout_attention", consequence: "READ_ONLY" },
    scout_events: { name: "scout_events", consequence: "READ_ONLY" },

    // Feedback Loops Stage 1 — internal learning only (no spend/publish)
    feedback_expect: {
      name: "feedback_expect",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Record expectation before results (anti-hindsight)",
    },
    feedback_outcome: {
      name: "feedback_outcome",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Ingest observed outcome with provenance",
    },
    feedback_process: {
      name: "feedback_process",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Expected-vs-actual evaluation + confidence update",
    },
    feedback_status: { name: "feedback_status", consequence: "READ_ONLY" },
    feedback_history: { name: "feedback_history", consequence: "READ_ONLY" },

    // Execution Engine Stage 1 — safe local work only
    exec_run: {
      name: "exec_run",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Safe local file/command execution under policy",
    },
    exec_status: { name: "exec_status", consequence: "READ_ONLY" },
    exec_coding_accept: {
      name: "exec_coding_accept",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Coding acceptance: patch→test→repair→build→verify",
    },

    // Software Factory Stage 1 — local product build only
    factory_build: {
      name: "factory_build",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Software Factory local prototype build",
    },
    factory_status: { name: "factory_status", consequence: "READ_ONLY" },
    factory_resume: {
      name: "factory_resume",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Resume incomplete software project",
    },

    // Software Verification Stage 2 — local app + localhost browser only
    verify_run: {
      name: "verify_run",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "SIMULATED_OR_LOCAL",
      actionSummary: "Local UI/workflow verification",
    },
    verify_status: { name: "verify_status", consequence: "READ_ONLY" },

    // Multi-Agent Workers Stage 1 — Rick manager, bounded workers
    workers_assign: {
      name: "workers_assign",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "SIMULATED_OR_LOCAL",
      actionSummary: "Assign bounded WorkerTask via Rick manager",
    },
    workers_status: { name: "workers_status", consequence: "READ_ONLY" },
    workers_accept: {
      name: "workers_accept",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Rick accept/reject WorkerResult",
    },
    workers_pause: {
      name: "workers_pause",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },

    // Analytics Engine Stage 1 — provenance-first metrics
    analytics_record: {
      name: "analytics_record",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "SIMULATED_OR_LOCAL",
      actionSummary: "Ingest MetricObservation with mandatory provenance",
    },
    analytics_snapshot: {
      name: "analytics_snapshot",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Build business analytics snapshot",
    },
    analytics_status: { name: "analytics_status", consequence: "READ_ONLY" },

    // Control Deck Analytics Bridge Stage 1 — READ-ONLY fetch + local ingest
    control_deck_sync: {
      name: "control_deck_sync",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "SIMULATED_OR_LOCAL",
      actionSummary:
        "Read-only Control Deck fetch → Analytics ingest (no publish/spend)",
    },
    control_deck_status: {
      name: "control_deck_status",
      consequence: "READ_ONLY",
      actionSummary: "Control Deck connection + sync status (no secrets)",
    },
    control_deck_business_snapshot: {
      name: "control_deck_business_snapshot",
      consequence: "READ_ONLY",
      actionSummary: "Canonical Analytics snapshot for a CD-mapped business",
    },

    // Memory / tasks — local reversible
    remember: { name: "remember", consequence: "LOCAL_REVERSIBLE_WRITE" },
    task_add: { name: "task_add", consequence: "LOCAL_REVERSIBLE_WRITE" },
    task_update: { name: "task_update", consequence: "LOCAL_REVERSIBLE_WRITE" },
    task_list: { name: "task_list", consequence: "READ_ONLY" },

    // Vault — propose is reversible; apply still needs approved flag in handler
    vault_write: {
      name: "vault_write",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },

    // Coding / deploy — current handlers prepare packages/plans
    code_deploy: {
      name: "code_deploy",
      consequence: "DEPLOY",
      semantics: "PACKAGE_ONLY",
      actionSummary: "Prepare deploy package / plan (not production deploy unless execute=true)",
    },
    code_start: { name: "code_start", consequence: "LOCAL_REVERSIBLE_WRITE" },
    code_status: { name: "code_status", consequence: "READ_ONLY" },
    code_loop: { name: "code_loop", consequence: "LOCAL_REVERSIBLE_WRITE" },

    // Future / mock consequential identities (may lack handlers — gate still applies)
    etsy_publish: {
      name: "etsy_publish",
      consequence: "PUBLISH",
      semantics: "PACKAGE_ONLY",
      actionSummary: "Etsy publish — package/plan only unless live execute",
    },
    publish_listing: {
      name: "publish_listing",
      consequence: "PUBLISH",
      semantics: "PACKAGE_ONLY",
    },
    youtube_upload: {
      name: "youtube_upload",
      consequence: "PUBLISH",
      semantics: "PACKAGE_ONLY",
    },
    kdp_publish: {
      name: "kdp_publish",
      consequence: "PUBLISH",
      semantics: "PACKAGE_ONLY",
    },
    send_email: {
      name: "send_email",
      consequence: "EXTERNAL_COMMUNICATION",
      semantics: "REAL",
    },
    send_dm: {
      name: "send_dm",
      consequence: "EXTERNAL_COMMUNICATION",
      semantics: "REAL",
    },
    delete_project: {
      name: "delete_project",
      consequence: "LOCAL_DESTRUCTIVE",
      semantics: "REAL",
    },
    ad_spend: {
      name: "ad_spend",
      consequence: "FINANCIAL",
      semantics: "REAL",
      actionSummary: "Spend advertising budget",
    },
    book_market_research: {
      name: "book_market_research",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Book market research run (no manuscript)",
    },
    book_concept_generate: {
      name: "book_concept_generate",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    book_concept_compare: {
      name: "book_concept_compare",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_concept_refine: {
      name: "book_concept_refine",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    book_concept_select: {
      name: "book_concept_select",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Record concept decision — no publish/KDP",
    },
    book_status: {
      name: "book_status",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_author_interview_start: {
      name: "book_author_interview_start",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    book_author_interview_answer: {
      name: "book_author_interview_answer",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    book_brainstorm: {
      name: "book_brainstorm",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_blueprint_generate: {
      name: "book_blueprint_generate",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Generate book blueprint (no manuscript)",
    },
    book_blueprint_refine: {
      name: "book_blueprint_refine",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    book_blueprint_verify: {
      name: "book_blueprint_verify",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_blueprint_approve: {
      name: "book_blueprint_approve",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Approve blueprint for Stage 3 handoff — no draft",
    },
    book_blueprint_status: {
      name: "book_blueprint_status",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_bible_generate: {
      name: "book_bible_generate",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Generate book bible / continuity (no prose)",
    },
    book_bible_status: {
      name: "book_bible_status",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_bible_verify: {
      name: "book_bible_verify",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_bible_approve: {
      name: "book_bible_approve",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Approve bible for drafting factory handoff — no draft",
    },
    book_canon_query: {
      name: "book_canon_query",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_continuity_check: {
      name: "book_continuity_check",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_timeline_query: {
      name: "book_timeline_query",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_thread_query: {
      name: "book_thread_query",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_retcon_propose: {
      name: "book_retcon_propose",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    book_retcon_approve: {
      name: "book_retcon_approve",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Apply approved retcon to canon only",
    },
    book_context_build: {
      name: "book_context_build",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_scene_draft: {
      name: "book_scene_draft",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Draft scene proposal — does not mutate canon",
    },
    book_scene_verify: {
      name: "book_scene_verify",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_scene_repair: {
      name: "book_scene_repair",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    book_scene_accept: {
      name: "book_scene_accept",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Accept verified scene into Stage 3 canon",
    },
    book_scene_reject: {
      name: "book_scene_reject",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    book_chapter_draft: {
      name: "book_chapter_draft",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Draft/assemble chapter — does not mutate canon until accept",
    },
    book_chapter_verify: {
      name: "book_chapter_verify",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_chapter_repair: {
      name: "book_chapter_repair",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
    },
    book_chapter_accept: {
      name: "book_chapter_accept",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Accept verified chapter into Stage 3 canon",
    },
    book_drafting_status: {
      name: "book_drafting_status",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_drafting_context: {
      name: "book_drafting_context",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },

    // Books Stage 5 Editorial System — EDITORIAL CHANGES != CANON AUTOMATICALLY.
    // Only accept mutates canon (Michael/operator gated). No publish/KDP/spend.
    book_editorial: {
      name: "book_editorial",
      consequence: "READ_ONLY",
      semantics: "PLAN",
      actionSummary: "Legacy alias — guidance to Stage 5 editorial tools",
    },
    book_editorial_run: {
      name: "book_editorial_run",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Start editorial run on a Book Bible — does not mutate canon",
    },
    book_editorial_status: {
      name: "book_editorial_status",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    book_edit_propose: {
      name: "book_edit_propose",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Propose edit — does not mutate canon",
    },
    book_edit_verify: {
      name: "book_edit_verify",
      consequence: "READ_ONLY",
      semantics: "PLAN",
      actionSummary: "Independent verification of edit proposal — no canon mutate",
    },
    book_edit_accept: {
      name: "book_edit_accept",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Accept verified edit into canon via EDITORIAL_ACCEPTANCE (Michael/operator gated)",
    },
    book_edit_reject: {
      name: "book_edit_reject",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Reject edit proposal — canon unchanged",
    },
    book_chapter_edit: {
      name: "book_chapter_edit",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Propose STRUCTURAL edit — does not mutate canon",
    },
    book_scene_edit: {
      name: "book_scene_edit",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Propose SCENE edit — does not mutate canon",
    },
    book_line_edit: {
      name: "book_line_edit",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Propose LINE edit — does not mutate canon",
    },
    book_copy_edit: {
      name: "book_copy_edit",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Propose COPY edit — does not mutate canon",
    },
    book_dialogue_edit: {
      name: "book_dialogue_edit",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Propose DIALOGUE edit — does not mutate canon",
    },
    book_pacing_review: {
      name: "book_pacing_review",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Propose PACING edit/review — does not mutate canon",
    },

    dev_orchestrator_status: {
      name: "dev_orchestrator_status",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    dev_orchestrator_next: {
      name: "dev_orchestrator_next",
      consequence: "READ_ONLY",
      semantics: "PLAN",
    },
    dev_orchestrator_run: {
      name: "dev_orchestrator_run",
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Run approved development stage (does not unlock spend/publish)",
    },
    purchase: {
      name: "purchase",
      consequence: "FINANCIAL",
      semantics: "REAL",
    },
    future_business_action: {
      name: "future_business_action",
      consequence: "UNKNOWN",
    },
  };

const NAME_FALLBACK: Array<{ re: RegExp; consequence: ToolConsequence }> = [
  { re: /\b(spend|purchase|pay|charge|billing|ad_spend)\b/i, consequence: "FINANCIAL" },
  { re: /\b(publish|upload|etsy_publish|youtube_upload|kdp_publish)\b/i, consequence: "PUBLISH" },
  { re: /\b(deploy|production)\b/i, consequence: "DEPLOY" },
  { re: /\b(send_email|send_dm|email|message)\b/i, consequence: "EXTERNAL_COMMUNICATION" },
  { re: /\b(delete|drop|destroy|wipe)\b/i, consequence: "LOCAL_DESTRUCTIVE" },
  { re: /\b(secret|credential|api_key|token)\b/i, consequence: "CREDENTIAL_ACCESS" },
];

export function getToolConsequenceDescriptor(
  toolName: string,
): ToolConsequenceDescriptor {
  const exact = TOOL_CONSEQUENCE_REGISTRY[toolName];
  if (exact) return exact;

  // Dangerous name patterns first (fallback safety net)
  for (const f of NAME_FALLBACK) {
    if (f.re.test(toolName)) {
      return {
        name: toolName,
        consequence: f.consequence,
        semantics: "REAL",
        actionSummary: `Heuristic classification from tool name → ${f.consequence}`,
      };
    }
  }

  // Read/status heuristics
  if (/_status$|_list$|^list_|^get_|^recall$|^vault_read$|^vault_list$/i.test(toolName)) {
    return { name: toolName, consequence: "READ_ONLY" };
  }

  // Known domain prefixes for existing Phase tools — prepare/local by default
  // (not a blank check for brand-new tools outside these families)
  if (
    /^(research_|opp_|scout_|trend_|feedback_|exec_|factory_|verify_|workers_|analytics_|control_deck_|book_|video_|etsy_|site_|code_|ailab_|repurpose_|model_|hybrid_|learn_|command_|phase|task_|remember|vault_write|web_)/i.test(
      toolName,
    )
  ) {
    return {
      name: toolName,
      consequence: "LOCAL_REVERSIBLE_WRITE",
      semantics: "PLAN",
      actionSummary: "Legacy domain tool default — local prepare/reversible (not publish/spend)",
    };
  }

  // Truly unclassified / novel tool names fail closed
  return { name: toolName, consequence: "UNKNOWN", semantics: "REAL" };
}

export function isRealConsequentialExecution(
  desc: ToolConsequenceDescriptor,
  args: Record<string, unknown>,
): boolean {
  const consequential: ToolConsequence[] = [
    "PUBLISH",
    "DEPLOY",
    "FINANCIAL",
    "EXTERNAL_COMMUNICATION",
    "LOCAL_DESTRUCTIVE",
    "ACCOUNT_CHANGE",
    "CREDENTIAL_ACCESS",
    "UNKNOWN",
  ];
  if (!consequential.includes(desc.consequence)) return false;

  const semantics = desc.semantics ?? "REAL";
  if (semantics === "REAL") return true;

  // Package/plan/dry-run becomes real if caller forces execute/live
  if (
    args.execute === true ||
    args.live === true ||
    args.force_publish === true ||
    args.real === true
  ) {
    return true;
  }
  return false;
}
