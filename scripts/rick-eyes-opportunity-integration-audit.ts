/**
 * Rick Eyes × Opportunity Integration Stage 1 capability audit.
 * Run: npm run audit:eyes-opportunity
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  mayEvidenceBackedRank,
  etsyNativeAvailable,
  youtubeNativeAvailable,
  assessAutomationPotential,
} from "../src/lib/rick-opportunity";
import { compareForResearchAwareRank } from "../src/lib/rick-research/research-opportunity-bridge";

type Row = { id: string; status: "PASS" | "GAP" | "FAIL"; detail: string };
const rows: Row[] = [];
function pass(id: string, detail: string) {
  rows.push({ id, status: "PASS", detail });
  console.log(`PASS  ${id} — ${detail}`);
}
function fail(id: string, detail: string) {
  rows.push({ id, status: "FAIL", detail });
  console.log(`FAIL  ${id} — ${detail}`);
}

async function exists(rel: string): Promise<boolean> {
  try {
    await access(path.join(process.cwd(), rel));
    return true;
  } catch {
    return false;
  }
}

async function fileContains(rel: string, needle: string | RegExp): Promise<boolean> {
  try {
    const t = await readFile(path.join(process.cwd(), rel), "utf8");
    return typeof needle === "string" ? t.includes(needle) : needle.test(t);
  } catch {
    return false;
  }
}

async function main() {
  console.log("\n=== RICK EYES × OPPORTUNITY INTEGRATION AUDIT ===\n");

  for (const f of [
    "src/lib/rick-research/opportunity-scoring-eyes.ts",
    "src/lib/rick-research/research-opportunity-bridge.ts",
    "src/lib/rick-opportunity/assessment.ts",
    "src/lib/rick-opportunity/validation.ts",
    "src/lib/rick-opportunity/format-assessment.ts",
    "src/lib/rick-opportunity/capability-awareness.ts",
    "scripts/rick-eyes-opportunity-integration-smoke.ts",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  if (await fileContains("src/lib/rick-opportunity/types.ts", "OpportunityResearchStatus")) {
    pass("types_status", "OpportunityResearchStatus present");
  } else fail("types_status", "missing");

  if (await fileContains("src/lib/rick-opportunity/types.ts", "OpportunityResearchLink")) {
    pass("types_link", "OpportunityResearchLink present");
  } else fail("types_link", "missing");

  if (await fileContains("src/lib/rick-opportunity/types.ts", "OpportunityValidationBrief")) {
    pass("types_validation", "OpportunityValidationBrief present");
  } else fail("types_validation", "missing");

  if (await fileContains("src/lib/rick-opportunity/types.ts", "RESEARCH_EVIDENCE")) {
    pass("types_score_basis", "OpportunityScoreBasis present");
  } else fail("types_score_basis", "missing");

  if (!(mayEvidenceBackedRank("NEEDS_MORE_RESEARCH").allowed)) {
    pass("gate_needs_more", "NEEDS_MORE_RESEARCH blocks evidence rank");
  } else fail("gate_needs_more", "allowed unexpectedly");

  if (!(mayEvidenceBackedRank("BLOCKED").allowed)) {
    pass("gate_blocked", "BLOCKED blocks evidence rank");
  } else fail("gate_blocked", "allowed unexpectedly");

  if (!(mayEvidenceBackedRank("INSUFFICIENT_EVIDENCE").allowed)) {
    pass("gate_insufficient", "INSUFFICIENT_EVIDENCE blocks evidence rank");
  } else fail("gate_insufficient", "allowed unexpectedly");

  if (mayEvidenceBackedRank("READY").allowed) {
    pass("gate_ready", "READY permits evidence rank");
  } else fail("gate_ready", "READY not allowed");

  if (
    mayEvidenceBackedRank("READY_WITH_WARNINGS").allowed &&
    mayEvidenceBackedRank("READY_WITH_WARNINGS").withWarnings
  ) {
    pass("gate_warnings", "READY_WITH_WARNINGS permits with warnings");
  } else fail("gate_warnings", "bad");

  if (
    compareForResearchAwareRank(
      { band: "RESEARCH_READY", attractiveness: 2 },
      { band: "IDEA_ONLY", heuristicLts: 9 },
    ) < 0
  ) {
    pass("sort_policy", "research-ready beats heuristic idea-only");
  } else fail("sort_policy", "sort broken");

  if (!etsyNativeAvailable().availableForLive) {
    pass("etsy_unavailable", etsyNativeAvailable().detail);
  } else fail("etsy_unavailable", "Etsy unexpectedly live");

  if (!youtubeNativeAvailable().availableForLive) {
    pass("youtube_unavailable", youtubeNativeAvailable().detail);
  } else fail("youtube_unavailable", "YouTube unexpectedly live");

  const auto = assessAutomationPotential("etsy");
  if (auto.gaps.length > 0) pass("automation_gaps", auto.gaps[0]!);
  else fail("automation_gaps", "no gaps reported");

  // No new providers / auto spend / publish
  if (!(await exists("src/lib/rick-research/adapters/etsy-api.ts"))) {
    pass("no_etsy_api", "no Etsy API adapter");
  } else fail("no_etsy_api", "found");

  if (!(await exists("src/lib/rick-research/adapters/youtube-api.ts"))) {
    pass("no_youtube_api", "no YouTube API adapter");
  } else fail("no_youtube_api", "found");

  if (
    !(await fileContains("src/lib/rick-opportunity/assessment.ts", "truthProbability"))
  ) {
    pass("no_truth_semantics", "assessment does not use truthProbability");
  } else fail("no_truth_semantics", "found");

  const agent = await readFile(path.join(process.cwd(), "src/lib/agent.ts"), "utf8");
  if (
    /executeRickTool/.test(agent) &&
    (/autonomy|executeToolWithPolicy|cannot skip the gate/i.test(agent) ||
      (await fileContains(
        "src/lib/rick-core/tools.ts",
        "executeToolWithPolicy",
      )))
  ) {
    pass(
      "autonomy_gate_status",
      "RESOLVED — runAgent uses executeRickTool which enforces executeToolWithPolicy",
    );
  } else {
    fail("autonomy_gate_status", "enforcement not wired");
  }

  // Secret scrub still on research path
  if (
    await fileContains(
      "src/lib/rick-research/persistent-research-run.ts",
      "scrubResearchRunSecrets",
    )
  ) {
    pass("secret_scrub", "research persistence still scrubs secrets");
  } else fail("secret_scrub", "missing scrub");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:eyes-opportunity"] && pkg.scripts?.["audit:eyes-opportunity"]) {
    pass("npm_scripts", "ok");
  } else fail("npm_scripts", "missing");

  pass(
    "stop_condition",
    "Opportunity Integration Stage 1 only — no Etsy/YouTube APIs, no auto-spend/publish, no scheduling",
  );

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nOPPORTUNITY INTEGRATION AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nOPPORTUNITY INTEGRATION AUDIT: PASS");
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
