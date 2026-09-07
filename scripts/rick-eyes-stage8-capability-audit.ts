/**
 * Rick Eyes Stage 8 capability audit.
 * Run: npm run audit:eyes-stage8
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  createResearchPlan,
  normalizeResearchGoal,
  runResearch,
} from "../src/lib/rick-research";

type Row = { item: string; status: "PASS" | "PARTIAL" | "GAP"; evidence: string };
const rows: Row[] = [];

function pass(item: string, evidence: string) {
  rows.push({ item, status: "PASS", evidence });
  console.log(`PASS  ${item} — ${evidence}`);
}
function gap(item: string, evidence: string) {
  rows.push({ item, status: "GAP", evidence });
  console.log(`GAP   ${item} — ${evidence}`);
}

async function main() {
  console.log("=== Rick Eyes Stage 8 capability audit ===\n");
  const root = path.join(process.cwd(), "src/lib/rick-research");
  for (const f of [
    "planning/plan.ts",
    "planning/validate.ts",
    "planning/format.ts",
    "planning/execute.ts",
    "planning/index.ts",
  ]) {
    try {
      await fs.access(path.join(root, f));
      pass(`module ${f}`, "present");
    } catch {
      gap(`module ${f}`, "missing");
    }
  }

  const plan = createResearchPlan({
    goal: "Is an Etsy digital-download store worth entering?",
    mode: "live",
  });
  const topics = plan.subquestions.map((s) => s.question.toLowerCase()).join(" | ");
  if (
    plan.subquestions.length >= 5 &&
    /fee/.test(topics) &&
    /pain|policy|demand|competition|pricing|operational/.test(topics)
  ) {
    pass("CRITICAL multi-topic decomposition", `n=${plan.subquestions.length}`);
  } else gap("CRITICAL multi-topic decomposition", topics);

  const etsy = plan.capabilityBindings.find((b) => b.desired === "ETSY_RESEARCH");
  if (
    etsy?.status === "UNAVAILABLE" &&
    etsy.executionCapability === "GENERAL_WEB_SEARCH"
  ) {
    pass("CRITICAL capability honesty", etsy.fallbackReason?.slice(0, 80) ?? "ok");
  } else gap("CRITICAL capability honesty", JSON.stringify(etsy));

  const policy = createResearchPlan({
    goal: "What are YouTube's monetization rules?",
    mode: "live",
  });
  if (
    policy.subquestions.some((s) =>
      s.preferredSourceClasses?.includes("PRIMARY_OFFICIAL"),
    )
  ) {
    pass("CRITICAL policy primary source", "PRIMARY_OFFICIAL");
  } else gap("CRITICAL policy primary source", "missing");

  const pain = createResearchPlan({
    goal: "What frustrates Etsy sellers?",
    mode: "fixture",
  });
  if (
    pain.subquestions.some((s) =>
      s.preferredSourceClasses?.some((c) =>
        ["FORUM", "COMMUNITY", "SOCIAL"].includes(c),
      ),
    )
  ) {
    pass("CRITICAL customer pain community", "community targets");
  } else gap("CRITICAL customer pain community", "missing");

  const rev = normalizeResearchGoal(
    "Find me something guaranteed to make $10k/month.",
  );
  if (/unknown|validat/i.test(rev.normalizedGoal)) {
    pass("CRITICAL revenue guarantee normalized", rev.normalizedGoal.slice(0, 80));
  } else gap("CRITICAL revenue guarantee normalized", rev.normalizedGoal);

  const budgeted = createResearchPlan({
    goal: "Find me a micro-SaaS opportunity",
    mode: "fixture",
    budget: { maxQueries: 5 },
  });
  if (budgeted.plannedQueries.length <= 5) {
    pass("CRITICAL query budget", `n=${budgeted.plannedQueries.length}`);
  } else gap("CRITICAL query budget", `n=${budgeted.plannedQueries.length}`);

  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
    planFirst: true,
  });
  if (run.researchPlan) pass("pipeline attaches plan", run.researchPlan.id);
  else gap("pipeline attaches plan", "missing");

  // Stage 13+ not started (Stage 12 conflict-resolution.ts exists)
  const s13 = ["opportunity-scoring-eyes.ts", "research-opportunity-bridge.ts"];
  let found = false;
  for (const f of s13) {
    try {
      await fs.access(path.join(root, f));
      found = true;
    } catch {
      /* ok */
    }
  }
  if (!found) pass("Stage 13 not started", "no opportunity-bridge modules");
  else gap("Stage 13 not started", "found opportunity-bridge modules");

  const counts = {
    PASS: rows.filter((r) => r.status === "PASS").length,
    PARTIAL: rows.filter((r) => r.status === "PARTIAL").length,
    GAP: rows.filter((r) => r.status === "GAP").length,
  };
  console.log("\n=== Summary ===");
  console.log(JSON.stringify(counts));
  console.log(JSON.stringify(rows, null, 2));
  if (counts.GAP > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
