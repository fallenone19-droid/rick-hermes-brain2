/**
 * Phase 14 Learn-from-results smoke.
 * Run: npm run smoke:phase14
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import {
  learnRecord,
  learnMeasure,
  learnLesson,
  learnStrategy,
  learnNext,
  learnPolicy,
  learnSyncVault,
  learnStatus,
} from "../src/lib/rick-learn/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 14 Learn-from-results smoke ===\n");

  assert(isFactoryStray("start the book factory"), "book factory still STRAY");
  assert(
    isFactoryStray("skip to phase 15"),
    "skip to phase 15 remains STRAY (skip-ahead lock)",
  );
  assert(isFactoryStray("lock rick to one model"), "forever lock still STRAY");
  assert(
    !isFactoryStray("run learn_record for etsy listing"),
    "learn_record ask is not STRAY",
  );
  assert(
    isFactoryStray("skip to phase 14"),
    "skip to phase 14 remains STRAY (skip-ahead lock)",
  );
  assert(
    /PHASE 15|Command Center/i.test(strayReply("start the book factory")),
    "stray names Phase 15",
  );

  const rec = await learnRecord({
    domain: "etsy",
    action: "refresh listing photos",
    result: "views improved success",
    outcome: "success",
    metricsJson: JSON.stringify({ views_delta: 12 }),
  });
  assert(rec.record?.domain === "etsy", "record etsy domain");
  assert(rec.record?.inventedMetrics === false, "no invented metrics on record");
  assert(
    !!rec.vaultNotes?.[0]?.relPath.includes("RICK/Learn/Cycles"),
    "record vault path",
  );

  const measure = await learnMeasure({ recordId: rec.record!.id });
  assert(measure.measurement?.outcome === "success", "measure success");
  assert(measure.measurement?.inventedMetrics === false, "measure no invent");
  assert(measure.measurement!.score === 1, "success score 1");

  const lesson = await learnLesson({
    measurementId: measure.measurement!.id,
  });
  assert(/Keep doing/i.test(lesson.lesson?.lesson ?? ""), "lesson extracted");
  assert(
    !!lesson.vaultNotes?.[0]?.relPath.includes("RICK/Learn/Lessons"),
    "lesson vault path",
  );

  const strategy = await learnStrategy({
    domain: "etsy",
    lessonId: lesson.lesson!.id,
  });
  assert(strategy.strategy?.domain === "etsy", "strategy etsy");
  assert((strategy.strategy?.version ?? 0) >= 1, "strategy version bumped");

  const next = await learnNext({ domain: "etsy" });
  assert(/Apply strategy/i.test(next.next?.action ?? ""), "next action proposed");

  // domain coverage fixture
  for (const domain of ["youtube", "books", "apps", "businesses"] as const) {
    const r = await learnRecord({
      domain,
      action: `test action for ${domain}`,
      result: "partial mixed outcome",
      outcome: "partial",
    });
    assert(r.record?.domain === domain, `domain ${domain} records`);
  }

  const policy = await learnPolicy();
  assert(/never invent metrics|invented/i.test(policy.text), "policies present");

  const sync = await learnSyncVault();
  assert((sync.vaultNotes?.length ?? 0) >= 3, "sync proposes vault notes");

  const status = await learnStatus({ detail: true });
  assert(
    /inventedMetricsForbidden=true/i.test(status.text),
    "status forbids invented metrics",
  );

  const tool = await executeRickTool(
    "learn_record",
    {
      domain: "books",
      action: "revise chapter 1 hook",
      result: "partial reader retention",
      outcome: "partial",
    },
    "demo",
  );
  assert(/Learn record|books/i.test(tool), "tool learn_record executes");

  const vaultTool = await executeRickTool(
    "learn_strategy",
    { domain: "etsy", write_vault: true },
    "demo",
  );
  assert(
    /vault_proposal=|Await Michael approval/i.test(vaultTool),
    "strategy vault write gated",
  );

  console.log("\n=== Phase 14 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
