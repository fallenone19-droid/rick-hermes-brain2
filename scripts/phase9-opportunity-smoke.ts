/**
 * Phase 9 Opportunity Engine smoke — fixture mode, no API key.
 * Run: npm run smoke:phase9
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import {
  oppStart,
  oppScan,
  oppCollect,
  oppScore,
  oppRank,
  oppChallenge,
  oppExperiment,
  oppDashboard,
  oppTrack,
} from "../src/lib/rick-opportunity/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 9 opportunity engine smoke ===\n");

  assert(isFactoryStray("start the opportunity factory"), "opportunity factory still STRAY");
  assert(isFactoryStray("start the etsy factory"), "etsy factory still STRAY");
  assert(isFactoryStray("make money online list"), "MMO list still STRAY");
  assert(isFactoryStray("skip to phase 11"), "phase 11 skip still STRAY");
  assert(
    !isFactoryStray("run opp_start for preschool calm content ideas"),
    "opp_start ask is not STRAY",
  );
  assert(
    /PHASE 10|AI Lab|PHASE 9|Opportunity/i.test(strayReply("ai lab factory")),
    "stray names active phase",
  );

  let r = await oppStart({
    seedQuestion: "preschool calm content that can become etsy + youtube + books",
    lane: "opportunities",
  });
  const id = r.project.id;
  assert(r.project.stage === "scan", "starts in scan");
  assert(/^op_/.test(id), "id prefix op_");

  r = await oppScan({ projectId: id });
  assert((r.project.candidates?.length ?? 0) >= 3, "candidates scanned");

  r = await oppCollect({ projectId: id });
  assert((r.project.evidence?.length ?? 0) >= 2, "evidence collected");
  assert(!!r.vaultNote?.relPath.includes("BUSINESS/Research"), "collect vault path");

  r = await oppScore({ projectId: id });
  assert(!!r.project.scoresByCandidate, "scores present");

  r = await oppRank({ projectId: id });
  assert((r.project.ranked?.length ?? 0) >= 3, "ranked list");
  assert(r.project.ranked![0].rank === 1, "top rank is 1");
  assert(!!r.vaultNote?.relPath.includes("BUSINESS/Opportunities"), "rank vault path");

  r = await oppChallenge({ projectId: id });
  assert((r.project.challenge?.killCriteria.length ?? 0) >= 1, "kill criteria");

  r = await oppExperiment({ projectId: id });
  assert(r.project.experiment?.requiresMichaelL3 === true, "experiment gated by L3");

  r = await oppDashboard({ projectId: id });
  assert((r.project.dashboard?.topIds.length ?? 0) >= 1, "dashboard top ids");
  assert(!/revenue \$|made \$/i.test(r.text), "no invented revenue copy");

  r = await oppTrack({ projectId: id });
  assert(!!r.project.track?.cadence, "track cadence");

  const toolStart = await executeRickTool(
    "opp_start",
    { seed_question: "calm kids printable + short video wedge", lane: "opportunities" },
    "demo",
  );
  assert(/project_id=op_/i.test(toolStart), "opp_start tool works");

  const toolDash = await executeRickTool(
    "opp_dashboard",
    { project_id: id, write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(toolDash), "dashboard vault write proposed");
  assert(
    !/vault_write=\{"ok":true/i.test(toolDash),
    "dashboard not written without approval",
  );

  console.log("\n=== Phase 9 opportunity engine smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
