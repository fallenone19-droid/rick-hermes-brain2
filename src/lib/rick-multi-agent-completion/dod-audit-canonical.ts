/**
 * Owner-locked 23-item Multi-Agent definition of done.
 * Excludes live continuous specialist compute and missing Brave credentials.
 */
export type DodStatus = "DONE" | "PARTIAL" | "BLOCKED" | "NOT_STARTED";

export type CanonicalDodItem = {
  id: string;
  status: DodStatus;
  note: string;
};

export type CanonicalDodAudit = {
  items: CanonicalDodItem[];
  MULTI_AGENT_DOD_TOTAL: number;
  MULTI_AGENT_DOD_DONE: number;
  MULTI_AGENT_DOD_PARTIAL: number;
  MULTI_AGENT_DOD_BLOCKED: number;
  MULTI_AGENT_DOD_NOT_STARTED: number;
  MULTI_AGENT_REMAINING_GAPS: string[];
};

export function multiAgentCanonicalDod23(opts: {
  archivistPass: boolean;
  toolsmithPass: boolean;
  chainsPass: boolean;
  workersPass: boolean;
  resumePass: boolean;
  receiptsPass: boolean;
  queuePass: boolean;
  testsPass: boolean;
  openaiExactTipApprove: boolean;
  bogClosed: boolean;
  playbooks32: boolean;
  competency32: boolean;
  readiness32: boolean;
  teamworkPass: boolean;
  projectPass: boolean;
  operationalReadiness: boolean;
}): CanonicalDodAudit {
  const items: CanonicalDodItem[] = [
    {
      id: "1_inventory_capabilities",
      status: "DONE",
      note: "Slice A capability inventory on main",
    },
    {
      id: "2_map_capability_owners",
      status: "DONE",
      note: "CAPABILITY_WITHOUT_OWNER_COUNT=0",
    },
    {
      id: "3_add_missing_specialists",
      status: "DONE",
      note: "Locked 32-roster covers inventory",
    },
    {
      id: "4_durable_identity_role",
      status: "DONE",
      note: "PERMANENT_AGENT_IDENTITY_DURABLE + registry",
    },
    {
      id: "5_queue_state_memory_context",
      status: opts.queuePass ? "DONE" : "PARTIAL",
      note: "Durable queues + namespaces + finalization memory",
    },
    {
      id: "6_tool_model_preferences",
      status: "DONE",
      note: "Roster prefs + Modelsmith/Toolmaster",
    },
    {
      id: "7_specialist_collaboration",
      status: opts.chainsPass && opts.teamworkPass ? "DONE" : "PARTIAL",
      note: "Four chains + teamwork handoffs",
    },
    {
      id: "8_bounded_temporary_workers",
      status: opts.workersPass ? "DONE" : "PARTIAL",
      note: "Representative worker proofs PASS",
    },
    {
      id: "9_resume_before_spawn_dup",
      status: opts.resumePass ? "DONE" : "PARTIAL",
      note: "RESUME_BEFORE_SPAWN PASS",
    },
    {
      id: "10_tenant_context_inheritance",
      status: opts.chainsPass ? "DONE" : "PARTIAL",
      note: "All chains tenant/context PASS",
    },
    {
      id: "11_authority_never_increases",
      status: "DONE",
      note: "Clamp + negatives; no escalation",
    },
    {
      id: "12_archivist_obsidian_vault",
      status: opts.archivistPass ? "DONE" : "PARTIAL",
      note: opts.archivistPass
        ? "Live vault fast-recall wiring + proofs PASS"
        : "Archivist vault fast-recall still partial",
    },
    {
      id: "13_toolmaster_registry_router",
      status: "DONE",
      note: "Toolmaster foundation; no duplicate registry",
    },
    {
      id: "14_toolsmith_tool_gaps",
      status: opts.toolsmithPass ? "DONE" : "PARTIAL",
      note: opts.toolsmithPass
        ? "Approved tool-gap build/integration E2E PASS"
        : "Toolsmith E2E still partial",
    },
    {
      id: "15_modelsmith_quartermaster",
      status: "DONE",
      note: "Modelsmith wraps Multi-AI; Quartermaster no-spend",
    },
    {
      id: "16_video_production_chain",
      status: opts.chainsPass ? "DONE" : "PARTIAL",
      note: "VIDEO_CHAIN",
    },
    {
      id: "17_book_writing_chain",
      status: opts.chainsPass ? "DONE" : "PARTIAL",
      note: "BOOK_CHAIN",
    },
    {
      id: "18_software_chain",
      status: opts.chainsPass ? "DONE" : "PARTIAL",
      note: "SOFTWARE_CHAIN",
    },
    {
      id: "19_research_analysis_chain",
      status: opts.chainsPass ? "DONE" : "PARTIAL",
      note: "RESEARCH_CHAIN; fixtures NOT_LIVE",
    },
    {
      id: "20_e2e_rick_manages_team",
      status: opts.projectPass ? "DONE" : "PARTIAL",
      note: "Rick-managed multi-family project",
    },
    {
      id: "21_all_tests_pass",
      status: opts.testsPass ? "DONE" : "PARTIAL",
      note: "Authoritative + finalization suites",
    },
    {
      id: "22_openai_exact_hash",
      status: opts.openaiExactTipApprove ? "DONE" : "NOT_STARTED",
      note: "Exact-tip OpenAI APPROVE required before merge readiness",
    },
    {
      id: "23_bog_remains_closed",
      status: opts.bogClosed ? "DONE" : "BLOCKED",
      note: "BUSINESS_OPERATIONS_GATE=CLOSED",
    },
  ];

  // playbooks/competency/readiness/operational are readiness gates, not extra DoD rows
  void opts.playbooks32;
  void opts.competency32;
  void opts.readiness32;
  void opts.operationalReadiness;

  const counts = {
    DONE: items.filter((i) => i.status === "DONE").length,
    PARTIAL: items.filter((i) => i.status === "PARTIAL").length,
    BLOCKED: items.filter((i) => i.status === "BLOCKED").length,
    NOT_STARTED: items.filter((i) => i.status === "NOT_STARTED").length,
  };
  const remaining = items
    .filter((i) => i.status !== "DONE")
    .map((i) => `${i.id}:${i.status}:${i.note}`);

  return {
    items,
    MULTI_AGENT_DOD_TOTAL: items.length,
    MULTI_AGENT_DOD_DONE: counts.DONE,
    MULTI_AGENT_DOD_PARTIAL: counts.PARTIAL,
    MULTI_AGENT_DOD_BLOCKED: counts.BLOCKED,
    MULTI_AGENT_DOD_NOT_STARTED: counts.NOT_STARTED,
    MULTI_AGENT_REMAINING_GAPS: remaining,
  };
}
