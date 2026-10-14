/**
 * Durable logical permanent AI team (up to 32).
 * Orchestrator AI is advisory — never the durable scheduler.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { LOCKED_PERMANENT_ROSTER } from "@/lib/rick-multi-agent-completion/roster";
import type { PermanentAiIdentity } from "./types";
import { WORKER_ORCHESTRATOR_WALLS } from "./walls";
import { rickRepoRoot } from "../rick-repo-root";

export const ORCHESTRATOR_AI_DURABLE_ID = "agent_navigator";

export function buildPermanentAiTeam(): PermanentAiIdentity[] {
  return LOCKED_PERMANENT_ROSTER.map((r) => {
    const isOrch = r.DURABLE_AGENT_ID === ORCHESTRATOR_AI_DURABLE_ID;
    return {
      id: r.DURABLE_AGENT_ID,
      name: r.DISPLAY_NAME,
      role: isOrch ? "ORCHESTRATOR_AI" : r.ROLE,
      logical_role: isOrch ? "ORCHESTRATOR_AI" : "SPECIALIST",
      capabilities: [...r.RESPONSIBILITIES, ...r.PREFERRED_TOOLS],
      preferred_worker: r.MANAGER_POLICY ? "ollama-cloud" : "cursor-cloud",
      preferred_model:
        r.MANAGER_POLICY?.PREFERRED_MODEL_ID || r.PREFERRED_MODELS[0] || null,
      availability: "idle",
      current_assignment: null,
      state: "READY",
      health: "OK",
      memory_context_ref: r.MEMORY_NAMESPACE,
      routing_metadata: {
        specialist_id: r.SPECIALIST_ID,
        domain: r.DOMAIN,
        DEFAULT_AUTHORITY: r.DEFAULT_AUTHORITY,
        ORCHESTRATOR_AI_IS_NOT_THE_DURABLE_SCHEDULER:
          WORKER_ORCHESTRATOR_WALLS.ORCHESTRATOR_AI_IS_NOT_THE_DURABLE_SCHEDULER,
      },
    };
  });
}

export function getOrchestratorAi(): PermanentAiIdentity | null {
  return buildPermanentAiTeam().find((a) => a.logical_role === "ORCHESTRATOR_AI") || null;
}

export async function loadRegistryOverlay(): Promise<{
  count: number;
  has_orchestrator_role: boolean;
  registry_path: string;
}> {
  const p = path.join(
    rickRepoRoot(),
    ".hermes",
    "memory",
    "rick-multi-agent-registry.json",
  );
  try {
    const raw = await fs.readFile(p, "utf8");
    const d = JSON.parse(raw) as {
      agents?: Array<Record<string, unknown>>;
      PERMANENT_AGENT_COUNT?: number;
    };
    const agents = d.agents || [];
    const has =
      agents.some(
        (a) =>
          String(a.ROLE || "").includes("ORCHESTRATOR") ||
          String(a.LOGICAL_ROLE || "") === "ORCHESTRATOR_AI" ||
          a.DURABLE_AGENT_ID === ORCHESTRATOR_AI_DURABLE_ID,
      ) || Boolean(getOrchestratorAi());
    return {
      count: agents.length || LOCKED_PERMANENT_ROSTER.length,
      has_orchestrator_role: has,
      registry_path: p,
    };
  } catch {
    return {
      count: LOCKED_PERMANENT_ROSTER.length,
      has_orchestrator_role: Boolean(getOrchestratorAi()),
      registry_path: p,
    };
  }
}
