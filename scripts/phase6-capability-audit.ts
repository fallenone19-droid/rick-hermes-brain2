/**
 * Phase 6 Coding Engine capability audit — LOCKED-PLAN software manager loop.
 * Run: npx tsx scripts/phase6-capability-audit.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray } from "../src/lib/rick-core/intent";
import {
  executeRickTool,
  RICK_CORE_TOOLS,
} from "../src/lib/rick-core/tools";
import {
  codeStart,
  codeRequirements,
  codeMarket,
  codeCompetitors,
  codeSpec,
  codeUx,
  codeArchitecture,
  codeDb,
  codeBackend,
  codeFrontend,
  codeAi,
  codeTest,
  codeSecurity,
  codeDeploy,
  codeMonitor,
  codeLoop,
  codeStatus,
} from "../src/lib/rick-coding/pipeline";
import {
  proposeVaultWrite,
  applyVaultWrite,
} from "../src/lib/rick-core/obsidian";
import { listSkills } from "../src/lib/skills";

type Row = { item: string; status: "PASS" | "PARTIAL" | "GAP"; evidence: string };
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
  "code_start",
  "code_requirements",
  "code_market",
  "code_competitors",
  "code_spec",
  "code_ux",
  "code_architecture",
  "code_db",
  "code_backend",
  "code_frontend",
  "code_ai",
  "code_test",
  "code_security",
  "code_deploy",
  "code_monitor",
  "code_loop",
  "code_status",
] as const;

async function main() {
  console.log("=== Phase 6 capability audit ===\n");

  const modRoot = path.join(process.cwd(), "src/lib/rick-coding");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("coding modules on disk", MODULES.join(", "));
  else gap("coding modules on disk", missing.join(", "));

  if (isFactoryStray("start the coding factory")) pass("STRAY: coding factory", "blocked");
  else gap("STRAY: coding factory", "not blocked");
  if (!isFactoryStray("run code_start for kids habit tracker MVP")) {
    pass("code_start not STRAY", "allowed");
  } else gap("code_start not STRAY", "incorrectly blocked");

  let r = await codeStart({
    seedIdea: "p6-audit preschool calm habit tracker MVP",
    lane: "coding",
  });
  const id = r.project.id;
  if (r.project.stage === "idea") pass("1. Idea / discovery", "stage=idea");
  else gap("1. Idea / discovery", r.project.stage);

  r = await codeRequirements({ projectId: id });
  if (r.project.requirements.length >= 3) {
    pass("2. Requirements", `${r.project.requirements.length} items`);
  } else gap("2. Requirements", "too few");

  r = await codeMarket({ projectId: id });
  if ((r.project.longTermScore ?? 0) > 0) {
    pass("3. Market", `longTermScore=${r.project.longTermScore}`);
  } else gap("3. Market", "no score");

  r = await codeCompetitors({ projectId: id });
  if (r.project.competitors.length >= 2) {
    pass("4. Competitors", `${r.project.competitors.length}`);
  } else gap("4. Competitors", "too few");

  r = await codeSpec({ projectId: id });
  if (r.project.spec) pass("5. Spec", "built");
  else gap("5. Spec", "missing");
  if (r.vaultNote?.relPath.includes("CODING/Specifications")) {
    pass("5. Spec vault path", r.vaultNote.relPath);
  } else gap("5. Spec vault path", String(r.vaultNote?.relPath));

  r = await codeUx({ projectId: id });
  if ((r.project.ux?.primaryFlows.length ?? 0) >= 1) pass("6. UX", "flows present");
  else gap("6. UX", "missing");

  r = await codeArchitecture({ projectId: id });
  if (r.project.architecture) pass("7. Architecture", "built");
  else gap("7. Architecture", "missing");

  r = await codeDb({ projectId: id });
  if ((r.project.db?.entities.length ?? 0) >= 2) {
    pass("8. DB", `${r.project.db!.entities.length} entities`);
  } else gap("8. DB", "too few entities");

  r = await codeBackend({ projectId: id });
  if (r.project.backend) pass("9. Backend plan", "present");
  else gap("9. Backend plan", "missing");

  r = await codeFrontend({ projectId: id });
  if (r.project.frontend) pass("10. Frontend plan", "present");
  else gap("10. Frontend plan", "missing");

  r = await codeAi({ projectId: id });
  if (r.project.aiLayer) pass("11. AI layer plan", "present");
  else gap("11. AI layer plan", "missing");

  r = await codeTest({ projectId: id });
  if ((r.project.tests?.unit.length ?? 0) >= 1) pass("12. Test plan", "present");
  else gap("12. Test plan", "missing");

  r = await codeSecurity({ projectId: id });
  if (r.project.security && r.project.security.readyToShip === false) {
    pass("13. Security (not auto-ship)", "readyToShip=false");
  } else gap("13. Security (not auto-ship)", JSON.stringify(r.project.security));

  r = await codeDeploy({ projectId: id });
  if (r.project.deploy?.requiresMichaelL3 === true) {
    pass("14. Deploy plan (L3 gated)", "requiresMichaelL3=true");
  } else gap("14. Deploy plan (L3 gated)", JSON.stringify(r.project.deploy));

  r = await codeMonitor({ projectId: id });
  if ((r.project.monitor?.signals.length ?? 0) >= 1) pass("15. Monitor plan", "present");
  else gap("15. Monitor plan", "missing");

  r = await codeLoop({ projectId: id });
  if (r.project.loop?.ok === true) pass("16. Coding loop OK", "ok=true");
  else gap("16. Coding loop OK", JSON.stringify(r.project.loop));
  if ((r.project.loop?.cycles.length ?? 0) >= 1) {
    pass("16. write→run→test→inspect→fix→retest", `${r.project.loop!.cycles.length} cycles`);
  } else gap("16. write→run→test→inspect→fix→retest", "no cycles");
  if (r.vaultNote?.relPath.includes("CODING/Projects")) {
    pass("16. Loop vault path", r.vaultNote.relPath);
  } else gap("16. Loop vault path", String(r.vaultNote?.relPath));

  const statusText = await codeStatus({ projectId: id });
  if (/Stage:|Loop:|project/i.test(statusText) || /cp_/i.test(statusText)) {
    pass("code_status summary", "readable");
  } else gap("code_status summary", statusText.slice(0, 80));

  const names = new Set(
    RICK_CORE_TOOLS.map((t) => t.function?.name).filter(Boolean) as string[],
  );
  const missingTools = TOOLS.filter((t) => !names.has(t));
  if (missingTools.length === 0) pass("code_* tools registered", `${TOOLS.length} tools`);
  else gap("code_* tools registered", missingTools.join(", "));

  const toolStart = await executeRickTool(
    "code_start",
    { seed_idea: "p6-tool quiet bedtime checklist", lane: "coding" },
    "demo",
  );
  if (/project_id=cp_/i.test(toolStart)) pass("tool code_start executes", "OK");
  else gap("tool code_start executes", toolStart.slice(0, 120));

  const loop = await codeLoop({ projectId: id });
  const denied = await applyVaultWrite(
    proposeVaultWrite({
      relPath: loop.vaultNote?.relPath ?? "CODING/Projects/p6-capability-audit.md",
      content: loop.vaultNote?.content ?? `# Loop\nproject=${id}\n`,
      mode: "overwrite",
    }),
    { approved: false },
  );
  if (denied.ok === false) pass("loop vault write gated", denied.message);
  else gap("loop vault write gated", "wrote without approval");

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-coding")) pass("rick-coding skill", "registered");
  else gap("rick-coding skill", "missing");

  for (const d of [
    "CODING/Projects",
    "CODING/Specifications",
    "CODING/Architecture",
    "CODING/Tests",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", d));
      pass(`vault ${d}`, "present");
    } catch {
      gap(`vault ${d}`, "missing");
    }
  }

  partial(
    "live code execution / deploy",
    "Phase 6 acceptance is planning + coding-loop report; live runtime deploy remains Michael L3 / later gate",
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
