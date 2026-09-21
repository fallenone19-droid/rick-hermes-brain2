/**
 * Neutral Multi-Agent definition-of-done gap audit after Slice B.
 * Does NOT flip MULTI_AGENT_SYSTEM_COMPLETION to PASS.
 */
export type DodStatus = "DONE" | "PARTIAL" | "BLOCKED" | "NOT_STARTED";

export type DodItem = {
  id: string;
  label: string;
  status: DodStatus;
  note: string;
};

export function multiAgentDodAudit(opts: {
  sliceBChainsPass: boolean;
  queuePass: boolean;
  workersPass: boolean;
  recoveryPass: boolean;
}): {
  items: DodItem[];
  MULTI_AGENT_DOD_TOTAL: number;
  MULTI_AGENT_DOD_DONE: number;
  MULTI_AGENT_DOD_PARTIAL: number;
  MULTI_AGENT_DOD_BLOCKED: number;
  MULTI_AGENT_DOD_NOT_STARTED: number;
  MULTI_AGENT_REMAINING_GAPS: string[];
} {
  const items: DodItem[] = [
    {
      id: "permanent_roster",
      label: "Locked permanent specialist roster + ONE registry",
      status: "DONE",
      note: "Slice A",
    },
    {
      id: "capability_ownership",
      label: "Every major capability has a permanent owner",
      status: "DONE",
      note: "Slice A",
    },
    {
      id: "authority_clamp",
      label: "Authority inheritance clamp foundations",
      status: "DONE",
      note: "Slice A + Slice B negatives",
    },
    {
      id: "software_chain",
      label: "Software collaboration chain proof",
      status: opts.sliceBChainsPass ? "DONE" : "PARTIAL",
      note: "Slice B bounded fixture",
    },
    {
      id: "research_chain",
      label: "Research collaboration chain proof",
      status: opts.sliceBChainsPass ? "DONE" : "PARTIAL",
      note: "Fixture/heuristic labeled NOT_LIVE",
    },
    {
      id: "book_chain",
      label: "Book collaboration chain proof",
      status: opts.sliceBChainsPass ? "DONE" : "PARTIAL",
      note: "No external publishing",
    },
    {
      id: "video_chain",
      label: "Video collaboration chain proof",
      status: opts.sliceBChainsPass ? "DONE" : "PARTIAL",
      note: "No spend/publish",
    },
    {
      id: "queue_persistence",
      label: "Durable agent queue persistence across reload",
      status: opts.queuePass ? "DONE" : "PARTIAL",
      note: "Slice B store",
    },
    {
      id: "collaboration_receipts",
      label: "Collaboration receipts / provenance",
      status: opts.sliceBChainsPass ? "DONE" : "PARTIAL",
      note: "Slice B",
    },
    {
      id: "representative_workers",
      label: "Representative bounded temporary workers",
      status: opts.workersPass ? "DONE" : "PARTIAL",
      note: "Director/Editor/Archivist/Toolmaster",
    },
    {
      id: "resume_before_spawn",
      label: "Resume-before-spawn + duplicate prevention",
      status: opts.workersPass ? "DONE" : "PARTIAL",
      note: "Slice A model + Slice B durable proof",
    },
    {
      id: "failure_recovery",
      label: "Collaboration failure + recovery",
      status: opts.recoveryPass ? "DONE" : "PARTIAL",
      note: "Slice B",
    },
    {
      id: "cc_collaboration_views",
      label: "Control Center collaboration / run detail views",
      status: "PARTIAL",
      note: "Slice B extends /multi-ai; richer live ops still partial",
    },
    {
      id: "chat_multi_agent",
      label: "Rick chat Multi-Agent Q&A from durable state",
      status: "PARTIAL",
      note: "Extended in Slice B; not full conversational orchestration",
    },
    {
      id: "live_production_workers",
      label: "Continuous live specialist compute / production workers",
      status: "NOT_STARTED",
      note: "Deferred — event-driven only; no hourly polling",
    },
    {
      id: "live_brave_research",
      label: "Live research when Brave credentials present",
      status: "PARTIAL",
      note: "LIVE_RESEARCH may be UNAVAILABLE; fixtures never claimed live",
    },
    {
      id: "obsidian_archivist_live",
      label: "Archivist live vault organization at scale",
      status: "PARTIAL",
      note: "Worker proof only in Slice B",
    },
    {
      id: "overall_completion",
      label: "MULTI_AGENT_SYSTEM_COMPLETION = PASS",
      status: "NOT_STARTED",
      note: "Owner-locked DoD not fully proven; remains IN_PROGRESS",
    },
  ];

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
