/**
 * Phase 6 Coding Engine smoke — fixture mode, no API key.
 * Run: npm run smoke:phase6
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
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
} from "../src/lib/rick-coding/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 6 coding engine smoke ===\n");

  assert(isFactoryStray("start the coding factory"), "coding factory still STRAY");
  assert(isFactoryStray("start the etsy factory"), "etsy factory still STRAY");
  assert(
    isFactoryStray("one-shot a 30-minute video render"),
    "one-shot 30-min still STRAY",
  );
  assert(
    !isFactoryStray("run code_start for a kids habit tracker MVP"),
    "code_start ask is not STRAY",
  );
  assert(
    /PHASE 9|Opportunity Engine|PHASE 8|Etsy Business Engine|PHASE 7|Website Intelligence|Coding Engine/i.test(strayReply("etsy factory")),
    "stray names Phase 6",
  );

  let r = await codeStart({
    seedIdea: "preschool calm habit tracker MVP",
    lane: "coding",
  });
  const id = r.project.id;
  assert(r.project.stage === "idea", "starts in idea");

  r = await codeRequirements({ projectId: id });
  assert(r.project.requirements.length >= 3, "requirements present");

  r = await codeMarket({ projectId: id });
  assert((r.project.longTermScore ?? 0) > 0, "market score attached");

  r = await codeCompetitors({ projectId: id });
  assert(r.project.competitors.length >= 2, "competitors noted");

  r = await codeSpec({ projectId: id });
  assert(!!r.project.spec, "spec built");
  assert(
    !!r.vaultNote?.relPath.includes("CODING/Specifications"),
    "spec vault path",
  );

  r = await codeUx({ projectId: id });
  assert((r.project.ux?.primaryFlows.length ?? 0) >= 1, "ux flows");

  r = await codeArchitecture({ projectId: id });
  assert(!!r.project.architecture, "architecture built");

  r = await codeDb({ projectId: id });
  assert((r.project.db?.entities.length ?? 0) >= 2, "db entities");

  r = await codeBackend({ projectId: id });
  assert(!!r.project.backend, "backend plan");

  r = await codeFrontend({ projectId: id });
  assert(!!r.project.frontend, "frontend plan");

  r = await codeAi({ projectId: id });
  assert(!!r.project.aiLayer, "ai layer plan");

  r = await codeTest({ projectId: id });
  assert((r.project.tests?.unit.length ?? 0) >= 1, "test plan");

  r = await codeSecurity({ projectId: id });
  assert(
    r.project.security?.readyToShip === false,
    "not auto-ready to ship",
  );

  r = await codeDeploy({ projectId: id });
  assert(r.project.deploy?.requiresMichaelL3 === true, "deploy gated by L3");

  r = await codeMonitor({ projectId: id });
  assert((r.project.monitor?.signals.length ?? 0) >= 1, "monitor plan");

  r = await codeLoop({ projectId: id });
  assert(r.project.loop?.ok === true, "coding loop OK");
  assert(
    (r.project.loop?.cycles.length ?? 0) >= 1,
    "loop has write→run→test→inspect→fix→retest cycles",
  );
  assert(
    !!r.vaultNote?.relPath.includes("CODING/Projects"),
    "loop vault project path",
  );

  const toolStart = await executeRickTool(
    "code_start",
    { seed_idea: "quiet bedtime checklist app", lane: "coding" },
    "demo",
  );
  assert(/project_id=cp_/i.test(toolStart), "code_start tool works");

  const toolLoop = await executeRickTool(
    "code_loop",
    { project_id: id, write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(toolLoop), "loop vault write proposed");
  assert(
    !/vault_write=\{"ok":true/i.test(toolLoop),
    "loop not written without approval",
  );
  assert(/write|run|test|inspect|fix|retest/i.test(toolLoop), "loop text names invariant");

  console.log("\n=== Phase 6 coding engine smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
