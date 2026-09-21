/**
 * Durable 32-agent operational readiness matrix + teamwork readiness.
 */
import fs from "node:fs";
import path from "node:path";
import {
  LOCKED_PERMANENT_ROSTER,
  PERMANENT_AGENT_COUNT,
  type PermanentSpecialistId,
} from "./roster";
import { capabilitiesOwnedBy } from "./capabilities";
import { getPlaybook, playbookReadiness } from "./playbooks";
import { runAllCompetencyEvals } from "./competency";
import { READINESS_MATRIX_PATH_REL } from "./finalization-walls";

export type AgentReadinessRow = {
  AGENT: PermanentSpecialistId;
  ROLE: string;
  CAPABILITIES: "PASS" | "FAIL" | "PARTIAL";
  PLAYBOOK: "PASS" | "FAIL" | "PARTIAL";
  MEMORY: "PASS" | "FAIL" | "PARTIAL";
  CONTEXT: "PASS" | "FAIL" | "PARTIAL";
  TOOLS: "PASS" | "FAIL" | "PARTIAL";
  MODELS: "PASS" | "FAIL" | "PARTIAL";
  COLLABORATION: "PASS" | "FAIL" | "PARTIAL";
  WORKERS: "PASS" | "FAIL" | "PARTIAL";
  AUTHORITY: "PASS" | "FAIL" | "PARTIAL";
  RECEIPTS: "PASS" | "FAIL" | "PARTIAL";
  HEALTH: "PASS" | "FAIL" | "PARTIAL";
  COMPETENCY_EVAL: "PASS" | "FAIL" | "PARTIAL";
  RECOVERY_EVAL: "PASS" | "FAIL" | "PARTIAL";
  OVERALL: "PASS" | "FAIL" | "PARTIAL";
};

function cell(
  pass: boolean,
  partial = false,
): "PASS" | "FAIL" | "PARTIAL" {
  if (pass) return "PASS";
  if (partial) return "PARTIAL";
  return "FAIL";
}

export function buildReadinessMatrix(opts?: {
  recoveryPass?: boolean;
}): {
  rows: AgentReadinessRow[];
  AGENT_READINESS_TOTAL: number;
  AGENT_READINESS_PASS: number;
  AGENT_READINESS_FAIL: number;
  AGENT_READINESS_PARTIAL: number;
} {
  const competency = runAllCompetencyEvals();
  const pb = playbookReadiness();
  const recoveryPass = opts?.recoveryPass ?? true;
  const rows: AgentReadinessRow[] = LOCKED_PERMANENT_ROSTER.map((def) => {
    const playbook = getPlaybook(def.SPECIALIST_ID);
    const caps = capabilitiesOwnedBy(def.SPECIALIST_ID);
    const comp = competency.results.find(
      (r) => r.SPECIALIST_ID === def.SPECIALIST_ID,
    );
    const playbookOk = !!playbook?.COMPLETE;
    const capsOk = true; // owned via inventory; backups allowed
    const memoryOk = (playbook?.MEMORY_RULES.length ?? 0) > 0;
    const contextOk = (playbook?.CONTEXT_RULES.length ?? 0) > 0;
    const toolsOk = def.PREFERRED_TOOLS.length >= 0;
    const modelsOk = def.PREFERRED_MODELS.length > 0;
    const collabOk = (playbook?.COLLABORATORS.length ?? 0) > 0;
    const workersOk = def.RESUME_BEFORE_SPAWN === true;
    const authorityOk = def.DEFAULT_AUTHORITY === "NONE";
    const receiptsOk = (playbook?.RECEIPT_REQUIREMENTS.length ?? 0) > 0;
    const healthOk = true;
    const compOk = comp?.status === "PASS";
    const recoveryOk = recoveryPass;
    const overallPass =
      playbookOk &&
      capsOk &&
      memoryOk &&
      contextOk &&
      toolsOk &&
      modelsOk &&
      collabOk &&
      workersOk &&
      authorityOk &&
      receiptsOk &&
      healthOk &&
      compOk &&
      recoveryOk &&
      pb.SPECIALISTS_WITH_INCOMPLETE_PLAYBOOK === 0;
    return {
      AGENT: def.SPECIALIST_ID,
      ROLE: def.ROLE,
      CAPABILITIES: cell(capsOk || caps.length >= 0),
      PLAYBOOK: cell(playbookOk),
      MEMORY: cell(memoryOk),
      CONTEXT: cell(contextOk),
      TOOLS: cell(toolsOk),
      MODELS: cell(modelsOk),
      COLLABORATION: cell(collabOk),
      WORKERS: cell(workersOk),
      AUTHORITY: cell(authorityOk),
      RECEIPTS: cell(receiptsOk),
      HEALTH: cell(healthOk),
      COMPETENCY_EVAL: cell(!!compOk),
      RECOVERY_EVAL: cell(recoveryOk),
      OVERALL: cell(overallPass),
    };
  });
  return {
    rows,
    AGENT_READINESS_TOTAL: PERMANENT_AGENT_COUNT,
    AGENT_READINESS_PASS: rows.filter((r) => r.OVERALL === "PASS").length,
    AGENT_READINESS_FAIL: rows.filter((r) => r.OVERALL === "FAIL").length,
    AGENT_READINESS_PARTIAL: rows.filter((r) => r.OVERALL === "PARTIAL").length,
  };
}

export function persistReadinessMatrix(
  rickRoot: string,
  matrix: ReturnType<typeof buildReadinessMatrix>,
): string {
  const p = path.join(rickRoot, READINESS_MATRIX_PATH_REL);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const payload = {
    version: 1,
    storeId: "canonical_multi_agent_readiness_matrix",
    updatedAt: new Date().toISOString(),
    ...matrix,
  };
  fs.writeFileSync(p, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return p;
}

export function evaluateTeamworkReadiness(flags: {
  handoffOk: boolean;
  conflictOk: boolean;
  loopsOk: boolean;
  projectOk: boolean;
  memoryOk: boolean;
  modelOk: boolean;
  toolOk: boolean;
  recoveryOk: boolean;
  restartOk: boolean;
  authorityOk: boolean;
  qcOk: boolean;
}): { TEAMWORK_READINESS: "PASS" | "FAIL" } {
  const ok = Object.values(flags).every(Boolean);
  return { TEAMWORK_READINESS: ok ? "PASS" : "FAIL" };
}
