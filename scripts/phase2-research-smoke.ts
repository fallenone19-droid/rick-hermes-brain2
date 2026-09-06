/**
 * Phase 2 Research Engine smoke — fixture mode, no API key.
 * Run: npm run smoke:phase2
 */
import {
  queueResearchQuestion,
  listResearchQueue,
} from "../src/lib/rick-core/research";
import {
  runResearch,
  promoteQueuedResearch,
  compareNiches,
  formatOpportunityCard,
} from "../src/lib/rick-research/pipeline";
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray } from "../src/lib/rick-core/intent";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 2 research smoke ===\n");

  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    lane: "books",
    mode: "fixture",
  });
  assert(run.docs.length >= 1, "collects fixture docs");
  assert(run.signals.length >= 1, "extracts signals");
  assert(run.card.dimensions.length === 8, "scores 8 dimensions");
  assert(run.card.longTermScore >= 0 && run.card.longTermScore <= 10, "long-term 0-10");
  assert(
    /does NOT start|STRAY guard/i.test(run.card.recommendation),
    "recommendation does not start factories",
  );
  const cardText = formatOpportunityCard(run.card);
  assert(/NICHE:/i.test(cardText), "card has NICHE");
  assert(/LONG TERM SCORE:/i.test(cardText), "card has LONG TERM SCORE");
  assert(/SOURCES:/i.test(cardText), "card cites sources");
  console.log(cardText.split("\n").slice(0, 12).join("\n"));
  console.log("...");

  // Low-credibility / fixture warnings present when fixture-only
  assert(
    run.card.warnings.some((w) => /fixture/i.test(w)),
    "fixture-only runs warn about confidence",
  );

  // Queue promotion: Phase 0 stub → Phase 2 run
  const queued = await queueResearchQuestion({
    question: "Compare robot bedtime stories demand",
    lane: "books",
  });
  const promoted = await promoteQueuedResearch({
    queueId: queued.id,
    mode: "fixture",
  });
  assert(!!promoted, "promote queue returns a run");
  const after = await listResearchQueue();
  const done = after.find((r) => r.id === queued.id);
  assert(done?.status === "done", "queued request marked done");

  const cmp = await compareNiches({
    nicheA: "Preschool educational stories",
    nicheB: "Generic adult productivity tips shorts",
    mode: "fixture",
  });
  assert(/COMPARE:/i.test(cmp.comparison), "compare output");
  assert(!isFactoryStray(cmp.comparison), "compare is not a factory stray");

  // Tool wiring
  const toolOut = await executeRickTool(
    "research_score",
    { niche: "Preschool educational stories", mode: "fixture" },
    "demo",
  );
  assert(/NICHE:/i.test(toolOut), "research_score tool works");

  const compareOut = await executeRickTool(
    "research_compare",
    {
      niche_a: "Preschool educational stories",
      niche_b: "Toddler counting songs",
      mode: "fixture",
    },
    "demo",
  );
  assert(/WINNER/i.test(compareOut), "research_compare tool works");

  // Propose vault write without approval
  const withProposal = await executeRickTool(
    "research_run",
    {
      question: "IP potential of preschool robot series",
      mode: "fixture",
      write_vault: true,
    },
    "demo",
  );
  assert(/vault_proposal=/i.test(withProposal), "vault write proposed not applied");
  assert(!/vault_write=\{"ok":true/i.test(withProposal), "vault not written without approval");

  console.log("\n=== Phase 2 research smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
