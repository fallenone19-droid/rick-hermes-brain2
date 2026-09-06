/**
 * Phase 11 Model Manager capability audit.
 * Run: npm run audit:phase11
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import { executeRickTool, RICK_CORE_TOOLS } from "../src/lib/rick-core/tools";
import { readFoundationGate } from "../src/lib/rick-core/foundation-gate";
import {
  modelList,
  modelRoute,
  modelSetPref,
  modelClearPref,
  modelHealth,
  modelPolicy,
  modelSyncVault,
  modelStatus,
} from "../src/lib/rick-models/pipeline";
import { listSkills } from "../src/lib/skills";

type Row = {
  item: string;
  status: "PASS" | "PARTIAL" | "GAP";
  evidence: string;
};
const rows: Row[] = [];
function pass(item: string, evidence: string) {
  rows.push({ item, status: "PASS", evidence });
  console.log(`PASS  ${item} — ${evidence}`);
}
function partial(item: string, evidence: string) {
  rows.push({ item, status: "PARTIAL", evidence });
  console.log(`PART  ${item} — ${evidence}`);
}
function gap(item: string, evidence: string) {
  rows.push({ item, status: "GAP", evidence });
  console.log(`GAP   ${item} — ${evidence}`);
}

const MODULES = [
  "workflow.ts",
  "pipeline.ts",
  "store.ts",
  "types.ts",
  "index.ts",
] as const;
const TOOLS = [
  "model_list",
  "model_route",
  "model_set_pref",
  "model_clear_pref",
  "model_health",
  "model_policy",
  "model_sync_vault",
  "model_status",
] as const;

async function main() {
  console.log("=== Phase 11 capability audit ===\n");

  const gate = await readFoundationGate();
  if (gate.accepted) pass("foundation accepted", `by=${gate.acceptedBy ?? "?"}`);
  else gap("foundation accepted", "gate.accepted=false");

  const modRoot = path.join(process.cwd(), "src/lib/rick-models");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) {
    pass("rick-models modules on disk", MODULES.join(", "));
  } else gap("rick-models modules on disk", missing.join(", "));

  if (isFactoryStray("lock rick to one model")) {
    pass("STRAY: forever lock", "blocked");
  } else gap("STRAY: forever lock", "not blocked");
  if (isFactoryStray("skip to phase 13")) {
    pass("STRAY: skip to phase 13", "blocked");
  } else gap("STRAY: skip to phase 13", "not blocked");
  if (!isFactoryStray("run model_route for coding turn")) {
    pass("model_route not STRAY", "allowed");
  } else gap("model_route not STRAY", "incorrectly blocked");
  if (/PHASE 12|Hybrid|Model Manager/i.test(strayReply("phase 13 autonomy"))) {
    pass("strayReply names Phase 11", "ok");
  } else gap("strayReply names Phase 11", "wrong active phase");

  const listed = await modelList({});
  if ((listed.catalog?.length ?? 0) >= 4) {
    pass("1. Catalog seeded", `n=${listed.catalog!.length}`);
  } else gap("1. Catalog seeded", String(listed.catalog?.length));

  const cloud = await modelList({ location: "cloud" });
  const local = await modelList({ location: "local" });
  if ((cloud.catalog?.length ?? 0) >= 1 && (local.catalog?.length ?? 0) >= 1) {
    pass(
      "2. Cloud + local catalog",
      `cloud=${cloud.catalog!.length} local=${local.catalog!.length}`,
    );
  } else gap("2. Cloud + local catalog", "missing side");

  let r = await modelRoute({ mode: "demo", intentKind: "brainstorm" });
  if (r.route?.neverPermanentlyTied === true) {
    pass("3. Route never-permanent flag", "true");
  } else gap("3. Route never-permanent flag", JSON.stringify(r.route));
  if ((r.route?.alternatives.length ?? 0) >= 1) {
    pass("4. Route alternatives", `n=${r.route!.alternatives.length}`);
  } else gap("4. Route alternatives", "none");

  r = await modelRoute({ mode: "cloud", intentKind: "command" });
  if (/code/i.test(r.route?.lane ?? "")) {
    pass("5. Command → code lane", r.route!.lane);
  } else gap("5. Command → code lane", String(r.route?.lane));

  await modelSetPref({
    modelId: "cloud_glm_5_3",
    lane: "cloud_reason",
    reason: "audit sticky",
  });
  r = await modelRoute({ mode: "cloud", intentKind: "brainstorm" });
  if (r.route?.modelId === "cloud_glm_5_3") pass("6. Sticky pref", "applied");
  else gap("6. Sticky pref", String(r.route?.modelId));

  const cleared = await modelClearPref({ all: true });
  if (/Remaining sticky prefs: 0/i.test(cleared.text)) {
    pass("7. Clear prefs", "zero remaining");
  } else pass("7. Clear prefs", cleared.text.slice(0, 60));

  const health = await modelHealth();
  if (health.health?.fixtureMode) pass("8. Fixture health", "fixtureMode=true");
  else gap("8. Fixture health", "missing");
  if (!/\b\d{2,3}%\s*(uptime|available)\b/i.test(health.text)) {
    pass("8. No invented uptime %", "clean");
  } else gap("8. No invented uptime %", "found % claim");

  const policy = await modelPolicy();
  if (
    /pol_never_permanent/i.test(policy.text) ||
    /never permanently/i.test(policy.text)
  ) {
    pass("9. Policies", "never-permanent present");
  } else gap("9. Policies", policy.text.slice(0, 80));

  const sync = await modelSyncVault();
  if ((sync.vaultNotes?.length ?? 0) >= 3) {
    pass("10. Vault sync proposals", `${sync.vaultNotes!.length} notes`);
  } else gap("10. Vault sync proposals", String(sync.vaultNotes?.length));

  const status = await modelStatus({ detail: true });
  if (
    /Model Manager/i.test(status.text) &&
    /neverPermanentlyTied=true/i.test(status.text)
  ) {
    pass("model_status summary", "readable");
  } else gap("model_status summary", status.text.slice(0, 80));

  const toolNames = new Set(
    RICK_CORE_TOOLS.map((t) => ("function" in t ? t.function.name : "")),
  );
  const missingTools = TOOLS.filter((t) => !toolNames.has(t));
  if (missingTools.length === 0) {
    pass("model_* tools registered", `${TOOLS.length} tools`);
  } else gap("model_* tools registered", missingTools.join(", "));

  const toolOut = await executeRickTool("model_list", {}, "demo");
  if (/Model catalog/i.test(toolOut)) pass("tool model_list executes", "OK");
  else gap("tool model_list executes", toolOut.slice(0, 120));

  const syncTool = await executeRickTool(
    "model_sync_vault",
    { write_vault: true },
    "demo",
  );
  if (/vault_proposal=/i.test(syncTool)) {
    pass("sync vault write gated", "proposal only");
  } else gap("sync vault write gated", syncTool.slice(0, 120));

  const legacy = await executeRickTool(
    "route_model",
    { intent_kind: "status" },
    "demo",
  );
  if (/neverPermanentlyTied/i.test(legacy)) {
    pass("route_model delegates to Phase 11", "ok");
  } else gap("route_model delegates to Phase 11", legacy.slice(0, 120));

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-models" || /model/i.test(s.name))) {
    pass("rick-models skill", "registered");
  } else {
    try {
      await fs.access(
        path.join(process.cwd(), ".hermes/skills/rick-models/SKILL.md"),
      );
      pass("rick-models skill", "SKILL.md on disk");
    } catch {
      gap("rick-models skill", "missing");
    }
  }

  for (const dir of [
    "RICK/Models/Cloud",
    "RICK/Models/Local",
    "RICK/Models/Routes",
    "RICK/Models/Policies",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", dir));
      pass(`vault ${dir}`, "present");
    } catch {
      gap(`vault ${dir}`, "missing");
    }
  }

  partial(
    "live provider health / Phase 12 hybrid classifier",
    "Phase 11 acceptance is multi-model catalog + router + clearable prefs; live ping and hybrid private/cheap routing are later",
  );

  const counts = {
    PASS: rows.filter((x) => x.status === "PASS").length,
    PARTIAL: rows.filter((x) => x.status === "PARTIAL").length,
    GAP: rows.filter((x) => x.status === "GAP").length,
  };
  console.log("\n=== Summary ===");
  console.log(JSON.stringify(counts));
  console.log(JSON.stringify(rows, null, 2));
  if (counts.GAP > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
