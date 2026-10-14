/**
 * Emit control-center/lib/locked-permanent-roster.snapshot.json from roster.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LOCKED_PERMANENT_ROSTER,
  PERMANENT_AGENT_COUNT,
} from "../src/lib/rick-multi-agent-completion/roster.ts";
import { validateIncomeManagerRoster } from "../src/lib/rick-multi-agent-completion/income-manager-wiring.ts";

validateIncomeManagerRoster();

const agents = LOCKED_PERMANENT_ROSTER.map((r) => ({
  DURABLE_AGENT_ID: r.DURABLE_AGENT_ID,
  DISPLAY_NAME: r.DISPLAY_NAME,
  ROLE: r.ROLE,
  SPECIALIST_ID: r.SPECIALIST_ID,
  DOMAIN: r.DOMAIN,
  DURABLE_QUEUE: r.QUEUE_ID,
  QUEUE_DEPTH: 0,
  DURABLE_STATE: "REGISTERED",
  DURABLE_MEMORY_NAMESPACE: r.MEMORY_NAMESPACE,
  DEFAULT_AUTHORITY: "NONE",
  HEALTH_STATUS: "HEALTHY",
  OWNED_CAPABILITIES: [],
  PREFERRED_MODELS: r.MANAGER_POLICY
    ? [r.MANAGER_POLICY.PREFERRED_MODEL_ID, ...r.PREFERRED_MODELS]
    : r.PREFERRED_MODELS,
  PREFERRED_TOOLS: r.PREFERRED_TOOLS,
  LOGICAL_ROLE:
    r.DURABLE_AGENT_ID === "agent_navigator" ? "ORCHESTRATOR_AI" : "SPECIALIST",
  ...(r.INCOME_AREA_MANAGER_FOR
    ? {
        INCOME_AREA_MANAGER_FOR: r.INCOME_AREA_MANAGER_FOR,
        MANAGER_POLICY: r.MANAGER_POLICY,
      }
    : {}),
}));

const out = {
  version: 1,
  PERMANENT_AGENT_COUNT,
  agents,
};

const dest = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "control-center",
  "lib",
  "locked-permanent-roster.snapshot.json",
);
fs.writeFileSync(dest, `${JSON.stringify(out, null, 2)}\n`, "utf8");
console.log(`wrote ${dest} (${agents.length} agents)`);
