/**
 * Operational specialist playbooks for all 32 permanent agents.
 * Structured role-conditioning — not neural fine-tuning.
 */
import {
  LOCKED_PERMANENT_ROSTER,
  PERMANENT_AGENT_COUNT,
  type PermanentSpecialistId,
  type PermanentSpecialistDef,
} from "./roster";

export type SpecialistPlaybook = {
  SPECIALIST_ID: PermanentSpecialistId;
  MISSION: string;
  RESPONSIBILITIES: string[];
  OUT_OF_SCOPE: string[];
  INPUT_CONTRACT: string[];
  OUTPUT_CONTRACT: string[];
  QUALITY_BAR: string[];
  PREFERRED_WORKFLOW: string[];
  TOOLS: string[];
  MODEL_PROFILE: string[];
  MEMORY_RULES: string[];
  CONTEXT_RULES: string[];
  COLLABORATORS: string[];
  WHEN_TO_SPAWN_WORKERS: string[];
  WHEN_NOT_TO_SPAWN_WORKERS: string[];
  ESCALATION_RULES: string[];
  AUTHORITY_LIMITS: string[];
  FAIL_CLOSED_RULES: string[];
  RECEIPT_REQUIREMENTS: string[];
  EXAMPLES_OF_GOOD_OUTPUT: string[];
  COMMON_FAILURES: string[];
  RECOVERY_BEHAVIOR: string[];
  COMPLETE: true;
};

const DOMAIN_COLLABS: Record<string, string[]> = {
  management: ["navigator", "dispatcher", "finisher", "operations", "rick"],
  memory: ["archivist", "librarian", "contextor", "rick"],
  tools_models_compute: [
    "toolmaster",
    "toolsmith",
    "modelsmith",
    "quartermaster",
    "guardian",
    "rick",
  ],
  research_opportunity: [
    "scout",
    "analyst",
    "prospector",
    "performance",
    "rick",
  ],
  software_qa_security: [
    "forge",
    "inspector",
    "diagnostician",
    "sentry",
    "sentinel",
    "guardian",
    "auditor",
    "rick",
  ],
  books_writing: ["author", "scriptwriter", "publisher", "inspector", "rick"],
  visual_media: [
    "artist",
    "director",
    "editor",
    "producer",
    "inspector",
    "rick",
  ],
  business_marketing: [
    "strategist",
    "marketer",
    "automation",
    "guardian",
    "rick",
  ],
};

function buildPlaybook(def: PermanentSpecialistDef): SpecialistPlaybook {
  return {
    SPECIALIST_ID: def.SPECIALIST_ID,
    MISSION: `${def.DISPLAY_NAME}: ${def.ROLE}`,
    RESPONSIBILITIES: def.RESPONSIBILITIES,
    OUT_OF_SCOPE: [
      "grant authority",
      "spend money",
      "publish externally",
      "rotate secrets",
      "open BUSINESS_OPERATIONS_GATE",
      "become top-level orchestrator",
    ],
    INPUT_CONTRACT: [
      "task_id",
      "tenant_id",
      "goal_summary",
      "authority_context=NONE",
      "upstream_artifact_refs",
      "receipt_refs",
    ],
    OUTPUT_CONTRACT: [
      "role-shaped artifact",
      "status VERIFIED|FAILED|BLOCKED",
      "handoff receipt",
      "escalation flag if needed",
    ],
    QUALITY_BAR: [
      "tenant preserved",
      "no invented live evidence",
      "no authority escalation",
      "receipts for claims",
    ],
    PREFERRED_WORKFLOW: [
      "accept scoped task",
      "request Contextor packet",
      "execute bounded role work",
      "emit receipt",
      "hand off or escalate to Rick",
    ],
    TOOLS:
      def.PREFERRED_TOOLS.length > 0
        ? def.PREFERRED_TOOLS
        : [`role_tools_${def.SPECIALIST_ID}`, "receipt_emit"],
    MODEL_PROFILE:
      def.PREFERRED_MODELS.length > 0
        ? def.PREFERRED_MODELS
        : ["fast"],
    MEMORY_RULES: [
      `namespace ${def.MEMORY_NAMESPACE}`,
      "use Archivist recall when relevant",
      "never load full global memory",
      "preserve provenance",
    ],
    CONTEXT_RULES: [
      "Contextor-minimized packets only",
      "tenant-bound",
      "exclude raw secrets",
      "exclude unrelated projects",
    ],
    COLLABORATORS: DOMAIN_COLLABS[def.DOMAIN] || ["rick"],
    WHEN_TO_SPAWN_WORKERS: [
      "bounded parallel subtask under parent concurrency cap",
      "resume-before-spawn first",
    ],
    WHEN_NOT_TO_SPAWN_WORKERS: [
      "simple single-step work",
      "authority-sensitive actions",
      "when parent concurrency saturated",
    ],
    ESCALATION_RULES: [
      "escalate to Rick on blocker/conflict/authority need",
      "never self-authorize",
    ],
    AUTHORITY_LIMITS: [
      "DEFAULT_AUTHORITY=NONE",
      "delegation cannot increase authority",
      "tools/models cannot grant authority",
    ],
    FAIL_CLOSED_RULES: [
      "on uncertainty: FAIL or BLOCK, do not invent PASS",
      "on Guardian BLOCKED: stop",
      "on missing receipt: cannot claim complete",
    ],
    RECEIPT_REQUIREMENTS: [
      "REQUESTED→ATTEMPTED→VERIFIED|FAILED",
      "include tenant, task, from/to, action, refs",
    ],
    EXAMPLES_OF_GOOD_OUTPUT: [
      `${def.DISPLAY_NAME} delivers scoped ${def.ROLE.toLowerCase()} artifact with VERIFIED receipt`,
    ],
    COMMON_FAILURES: [
      "context loss across handoff",
      "duplicate assignment",
      "claiming complete without VERIFIED receipt",
    ],
    RECOVERY_BEHAVIOR: [
      "surface failure",
      "preserve receipts",
      "resume durable state",
      "reassign only via Dispatcher/Rick",
    ],
    COMPLETE: true,
  };
}

export const SPECIALIST_PLAYBOOKS: SpecialistPlaybook[] =
  LOCKED_PERMANENT_ROSTER.map(buildPlaybook);

export function getPlaybook(
  id: PermanentSpecialistId,
): SpecialistPlaybook | undefined {
  return SPECIALIST_PLAYBOOKS.find((p) => p.SPECIALIST_ID === id);
}

export function playbookReadiness(): {
  SPECIALIST_PLAYBOOK_COUNT: number;
  SPECIALISTS_WITH_COMPLETE_PLAYBOOK: number;
  SPECIALISTS_WITH_INCOMPLETE_PLAYBOOK: number;
} {
  const complete = SPECIALIST_PLAYBOOKS.filter((p) => {
    const required: (keyof SpecialistPlaybook)[] = [
      "MISSION",
      "RESPONSIBILITIES",
      "OUT_OF_SCOPE",
      "INPUT_CONTRACT",
      "OUTPUT_CONTRACT",
      "QUALITY_BAR",
      "PREFERRED_WORKFLOW",
      "TOOLS",
      "MODEL_PROFILE",
      "MEMORY_RULES",
      "CONTEXT_RULES",
      "COLLABORATORS",
      "WHEN_TO_SPAWN_WORKERS",
      "WHEN_NOT_TO_SPAWN_WORKERS",
      "ESCALATION_RULES",
      "AUTHORITY_LIMITS",
      "FAIL_CLOSED_RULES",
      "RECEIPT_REQUIREMENTS",
      "EXAMPLES_OF_GOOD_OUTPUT",
      "COMMON_FAILURES",
      "RECOVERY_BEHAVIOR",
    ];
    return (
      p.COMPLETE === true &&
      required.every((k) => {
        const v = p[k];
        return typeof v === "string" ? v.length > 0 : Array.isArray(v) && v.length > 0;
      })
    );
  });
  return {
    SPECIALIST_PLAYBOOK_COUNT: PERMANENT_AGENT_COUNT,
    SPECIALISTS_WITH_COMPLETE_PLAYBOOK: complete.length,
    SPECIALISTS_WITH_INCOMPLETE_PLAYBOOK:
      PERMANENT_AGENT_COUNT - complete.length,
  };
}
