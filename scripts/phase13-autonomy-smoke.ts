/**
 * Phase 13 Autonomy System smoke.
 * Run: npm run smoke:phase13
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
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

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 13 Autonomy System smoke ===\n");

  assert(isFactoryStray("start the book factory"), "book factory still STRAY");
  assert(isFactoryStray("lock rick to one model"), "forever lock still STRAY");
  assert(
    !isFactoryStray("run autonomy_set to level 2"),
    "autonomy_set ask is not STRAY",
  );
  assert(
    isFactoryStray("skip to phase 13"),
    "skip to phase 13 remains STRAY (skip-ahead lock)",
  );
  assert(
    /PHASE 15|Command Center/i.test(strayReply("start the book factory")),
    "stray names Phase 15",
  );

  const levels = await autonomyLevels();
  assert(/L0 — Advisor/i.test(levels.text), "levels list L0 Advisor");
  assert(
    /L5 — Autonomous business operator/i.test(levels.text),
    "levels list L5 operator",
  );

  const rec = await autonomyRecommend({
    task: "draft a proposal for Michael",
  });
  assert(
    rec.recommendation?.recommendedLevel === 1,
    "draft → recommend L1 Assisted",
  );

  const blocked = await autonomySet({ level: 5 });
  assert(/blocked|approved=true/i.test(blocked.text), "L5 needs approval");

  const set2 = await autonomySet({ level: 2 });
  assert(/Autonomy set → L2/i.test(set2.text), "set L2 Execute");

  const gateSpend = await autonomyGate({ action: "spend $500 on ads" });
  assert(/DENY|denied|false/i.test(gateSpend.text) || gateSpend.gate?.allowed === false, "spend denied at gate");
  assert(
    gateSpend.gate?.requiresEscalation === true,
    "spend requires escalation",
  );

  await autonomySet({ level: 5, approved: true });
  const gateL5 = await autonomyGate({ action: "deploy to production" });
  assert(
    gateL5.gate?.requiresEscalation === true,
    "L5 still escalates important deploy",
  );

  const esc = await autonomyEscalate({
    action: "publish listing publicly",
    reason: "public publish needs Michael",
  });
  assert(/OPEN/i.test(esc.text), "escalation opens");
  assert(
    !!esc.vaultNotes?.[0]?.relPath.includes("RICK/Autonomy/Escalations"),
    "escalation vault path",
  );

  const policy = await autonomyPolicy();
  assert(/escalate important|pol_escalate_important/i.test(policy.text), "policies present");

  const sync = await autonomySyncVault();
  assert((sync.vaultNotes?.length ?? 0) >= 3, "sync proposes vault notes");

  const status = await autonomyStatus({ detail: true });
  assert(/escalateImportantAtL5=true/i.test(status.text), "status L5 flag");

  const tool = await executeRickTool("autonomy_levels", {}, "demo");
  assert(/Advisor/i.test(tool), "tool autonomy_levels executes");

  const escalateTool = await executeRickTool(
    "autonomy_escalate",
    { action: "spend budget on ads", write_vault: true },
    "demo",
  );
  assert(
    /vault_proposal=|Await Michael approval/i.test(escalateTool),
    "escalate vault write gated",
  );

  console.log("\n=== Phase 13 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
