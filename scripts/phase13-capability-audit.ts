/**
 * Phase 13 Autonomy System capability audit.
 * Run: npm run audit:phase13
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import { executeRickTool, RICK_CORE_TOOLS } from "../src/lib/rick-core/tools";
import { readFoundationGate } from "../src/lib/rick-core/foundation-gate";
import {
  autonomyLevels,
  autonomyRecommend,
  autonomySet,
  autonomyGate,
  autonomyEscalate,
  autonomyPolicy,
  autonomySyncVault,
  autonomyStatus,
} from "../src/lib/rick-autonomy/pipeline";
import { AUTONOMY_LEVELS } from "../src/lib/rick-autonomy/workflow";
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
  "autonomy_levels",
  "autonomy_recommend",
  "autonomy_set",
  "autonomy_gate",
  "autonomy_escalate",
  "autonomy_policy",
  "autonomy_sync_vault",
  "autonomy_status",
] as const;

async function main() {
  console.log("=== Phase 13 capability audit ===\n");

  const gate = await readFoundationGate();
  if (gate.accepted) pass("foundation accepted", `by=${gate.acceptedBy ?? "?"}`);
  else gap("foundation accepted", "gate.accepted=false");

  const modRoot = path.join(process.cwd(), "src/lib/rick-autonomy");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("rick-autonomy modules on disk", MODULES.join(", "));
  else gap("rick-autonomy modules on disk", missing.join(", "));

  if (isFactoryStray("skip to phase 14")) pass("STRAY: skip to phase 14", "blocked");
  else gap("STRAY: skip to phase 14", "not blocked");
  if (!isFactoryStray("run autonomy_gate for spend")) {
    pass("autonomy_gate not STRAY", "allowed");
  } else gap("autonomy_gate not STRAY", "incorrectly blocked");
  if (/PHASE 13|Autonomy/i.test(strayReply("phase 15 command center"))) {
    pass("strayReply names Phase 13", "ok");
  } else gap("strayReply names Phase 13", "wrong active phase");

  if (AUTONOMY_LEVELS.length === 6 && AUTONOMY_LEVELS[0]?.level === 0) {
    pass("1. Levels 0→5 defined", AUTONOMY_LEVELS.map((l) => l.name).join(" → "));
  } else gap("1. Levels 0→5 defined", String(AUTONOMY_LEVELS.length));

  const levels = await autonomyLevels();
  if (/Advisor/i.test(levels.text) && /Autonomous business operator/i.test(levels.text)) {
    pass("2. autonomy_levels lists ladder", "L0..L5");
  } else gap("2. autonomy_levels lists ladder", levels.text.slice(0, 80));

  const draft = await autonomyRecommend({ task: "draft a proposal" });
  if (draft.recommendation?.recommendedLevel === 1) {
    pass("3. Recommend draft → L1 Assisted", "ok");
  } else gap("3. Recommend draft → L1 Assisted", JSON.stringify(draft.recommendation));

  const blocked = await autonomySet({ level: 4 });
  if (/blocked|approved/i.test(blocked.text)) {
    pass("4. L4+ requires Michael approval", "fail closed");
  } else gap("4. L4+ requires Michael approval", blocked.text.slice(0, 80));

  await autonomySet({ level: 2 });
  const spend = await autonomyGate({ action: "spend $200 on ads" });
  if (spend.gate?.allowed === false && spend.gate.requiresEscalation) {
    pass("5. Important spend denied + escalate", "ok");
  } else gap("5. Important spend denied + escalate", JSON.stringify(spend.gate));

  await autonomySet({ level: 5, approved: true });
  const deploy = await autonomyGate({ action: "deploy to production" });
  if (deploy.gate?.requiresEscalation === true) {
    pass("6. L5 still escalates important", "deploy");
  } else gap("6. L5 still escalates important", JSON.stringify(deploy.gate));

  const esc = await autonomyEscalate({ action: "publish listing publicly" });
  if (/OPEN/i.test(esc.text) && esc.vaultNotes?.[0]?.relPath.includes("Escalations")) {
    pass("7. Escalation vault path", esc.vaultNotes[0].relPath);
  } else gap("7. Escalation vault path", String(esc.vaultNotes?.[0]?.relPath));

  const policy = await autonomyPolicy();
  if (/pol_escalate_important|Escalate important/i.test(policy.text)) {
    pass("8. Policies", "present");
  } else gap("8. Policies", policy.text.slice(0, 80));

  const sync = await autonomySyncVault();
  if ((sync.vaultNotes?.length ?? 0) >= 3) {
    pass("9. Vault sync proposals", `${sync.vaultNotes!.length} notes`);
  } else gap("9. Vault sync proposals", String(sync.vaultNotes?.length));

  const status = await autonomyStatus({ detail: true });
  if (/Autonomy System status/i.test(status.text) && /escalateImportantAtL5=true/i.test(status.text)) {
    pass("10. autonomy_status summary", "readable");
  } else gap("10. autonomy_status summary", status.text.slice(0, 80));

  const toolNames = new Set(
    RICK_CORE_TOOLS.map((t: any) => t.function?.name ?? ""),
  );
  const missingTools = TOOLS.filter((t) => !toolNames.has(t));
  if (missingTools.length === 0) {
    pass("autonomy_* tools registered", `${TOOLS.length} tools`);
  } else gap("autonomy_* tools registered", missingTools.join(", "));

  const toolOut = await executeRickTool("autonomy_levels", {}, "demo");
  if (/Advisor|Autonomy levels/i.test(toolOut)) pass("tool autonomy_levels executes", "OK");
  else gap("tool autonomy_levels executes", toolOut.slice(0, 120));

  const escTool = await executeRickTool(
    "autonomy_escalate",
    { action: "spend budget", write_vault: true },
    "demo",
  );
  if (/vault_proposal=|Await Michael approval/i.test(escTool)) {
    pass("escalate vault write gated", "proposal only");
  } else gap("escalate vault write gated", escTool.slice(0, 120));

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-autonomy" || /autonomy/i.test(s.name))) {
    pass("rick-autonomy skill", "registered");
  } else {
    try {
      await fs.access(path.join(process.cwd(), ".hermes/skills/rick-autonomy/SKILL.md"));
      pass("rick-autonomy skill", "SKILL.md on disk");
    } catch {
      gap("rick-autonomy skill", "missing");
    }
  }

  for (const dir of [
    "RICK/Autonomy/Levels",
    "RICK/Autonomy/Decisions",
    "RICK/Autonomy/Escalations",
    "RICK/Autonomy/Policies",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", dir));
      pass(`vault ${dir}`, "present");
    } catch {
      gap(`vault ${dir}`, "missing");
    }
  }

  partial(
    "live unsupervised overnight business operator / Phase 14 learn loop",
    "Phase 13 acceptance is levels ladder + gate + escalate-important + shared-vault landing; live overnight unsupervised operator and learn-from-results are later",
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
