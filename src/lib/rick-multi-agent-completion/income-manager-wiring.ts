/**
 * Income-manager area wiring — ONE canonical mapping on top of roster.ts.
 * Rick is the durable orchestrator; managers never launch workers directly.
 * Source: 01 Human/Goals.md · roadmap_item=income-manager-wiring
 */
import type { PermanentSpecialistId } from "./roster";
import { LOCKED_PERMANENT_ROSTER } from "./roster";

export const INCOME_MANAGER_WIRING_SOURCE = "01 Human/Goals.md";

export const RICK_ORCHESTRATOR_LABEL = "Rick";
export const RICK_IS_DURABLE_ORCHESTRATOR = true;

/** Advisory ORCHESTRATOR_AI — not the durable scheduler. */
export const ORCHESTRATOR_AI_DURABLE_ID = "agent_navigator";

export const MANAGER_MODEL_PROVIDER = "ollama-cloud";
export const MANAGER_MODEL_ID = "deepseek-v4-pro:0813";
/** Used when the preferred manager model fails. */
export const MANAGER_FALLBACK_MODEL_ID = "gpt-oss:120b";

/** Cursor cloud workers are for building repo changes only. */
export const CURSOR_WORKER_PURPOSE = "BUILD_ONLY";

export const LAUNCHER_CONCURRENCY_INITIAL = 1;
export const LAUNCHER_CONCURRENCY_ABSOLUTE_MAX = 3;
export const CLEAN_LANDS_TO_RAISE_CONCURRENCY = 5;

export type IncomeManagerAreaId =
  | "market_research"
  | "books_kdp"
  | "etsy_pod_digital"
  | "video"
  | "apps_games"
  | "saas_websites"
  | "finance"
  | "personal_assistant_email"
  | "quality_compliance";

export type IncomeManagerAreaDef = {
  areaId: IncomeManagerAreaId;
  label: string;
  specialistId: PermanentSpecialistId;
  durableAgentId: string;
  notes: string;
};

export const INCOME_MANAGER_AREAS: IncomeManagerAreaDef[] = [
  {
    areaId: "market_research",
    label: "Market Research",
    specialistId: "scout",
    durableAgentId: "agent_scout",
    notes: "Plans research roadmap; workers via Rick launcher only.",
  },
  {
    areaId: "books_kdp",
    label: "Books / KDP",
    specialistId: "author",
    durableAgentId: "agent_author",
    notes: "Book pipeline; no live publish.",
  },
  {
    areaId: "etsy_pod_digital",
    label: "Etsy / POD / Digital Products",
    specialistId: "marketer",
    durableAgentId: "agent_marketer",
    notes: "Listings and campaigns; no live ad spend.",
  },
  {
    areaId: "video",
    label: "Video",
    specialistId: "director",
    durableAgentId: "agent_director",
    notes: "Storyboard and production planning.",
  },
  {
    areaId: "apps_games",
    label: "Apps and Games",
    specialistId: "forge",
    durableAgentId: "agent_forge",
    notes: "Engineering plans; Cursor workers build only.",
  },
  {
    areaId: "saas_websites",
    label: "SaaS and Websites",
    specialistId: "automation",
    durableAgentId: "agent_automation",
    notes: "Workflow automation; policy-gated.",
  },
  {
    areaId: "finance",
    label: "Finance",
    specialistId: "strategist",
    durableAgentId: "agent_strategist",
    notes: "Ledger and stock research; never trades.",
  },
  {
    areaId: "personal_assistant_email",
    label: "Personal Assistant / Email",
    specialistId: "operations",
    durableAgentId: "agent_operations",
    notes: "Internal ops and correspondence hygiene.",
  },
  {
    areaId: "quality_compliance",
    label: "Quality and Compliance",
    specialistId: "auditor",
    durableAgentId: "agent_auditor",
    notes: "Receipts and provenance; no action without evidence.",
  },
];

const managerSpecialistSet = new Set(
  INCOME_MANAGER_AREAS.map((a) => a.specialistId),
);

export function isIncomeAreaManager(
  specialistId: PermanentSpecialistId,
): boolean {
  return managerSpecialistSet.has(specialistId);
}

export function incomeAreaForSpecialist(
  specialistId: PermanentSpecialistId,
): IncomeManagerAreaDef | null {
  return (
    INCOME_MANAGER_AREAS.find((a) => a.specialistId === specialistId) || null
  );
}

export function managerPolicyForSpecialist(specialistId: PermanentSpecialistId) {
  const area = incomeAreaForSpecialist(specialistId);
  if (!area) return null;
  return {
    INCOME_AREA_ID: area.areaId,
    INCOME_AREA_LABEL: area.label,
    MANAGER_FOR_INCOME_AREA: area.label,
    LAUNCHES_WORKERS_DIRECTLY: false,
    WORKER_REQUEST_VIA: RICK_ORCHESTRATOR_LABEL,
    PREFERRED_MODEL_PROVIDER: MANAGER_MODEL_PROVIDER,
    PREFERRED_MODEL_ID: MANAGER_MODEL_ID,
    FALLBACK_MODEL_ID: MANAGER_FALLBACK_MODEL_ID,
    CURSOR_WORKER_PURPOSE,
    MANAGER_DUTIES: [
      "plan and break down area roadmap",
      "request workers only through Rick single launcher",
      "review worker output",
      "run experiment checks",
      "update skill notes",
    ],
  };
}

export function validateIncomeManagerRoster(): void {
  for (const area of INCOME_MANAGER_AREAS) {
    const def = LOCKED_PERMANENT_ROSTER.find(
      (r) => r.SPECIALIST_ID === area.specialistId,
    );
    if (!def || def.DURABLE_AGENT_ID !== area.durableAgentId) {
      throw new Error(`income_manager_roster_mismatch:${area.areaId}`);
    }
    if (def.INCOME_AREA_MANAGER_FOR !== area.label) {
      throw new Error(`income_manager_label_mismatch:${area.areaId}`);
    }
  }
  const nav = LOCKED_PERMANENT_ROSTER.find((r) => r.SPECIALIST_ID === "navigator");
  if (!nav || nav.ROLE !== "ORCHESTRATOR_AI") {
    throw new Error("navigator_must_be_ORCHESTRATOR_AI");
  }
}
