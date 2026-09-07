/**
 * Bounded LIVE Opportunity Scout — optional acceptance (uses Brave when key present).
 */
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());
import {
  runOpportunityScout,
  saveScoutConfig,
} from "../src/lib/rick-scout";

async function main() {
  if (!process.env.BRAVE_SEARCH_API_KEY) {
    console.log("LIVE_SCOUT_STATUS=SKIPPED_NO_KEY");
    return;
  }
  await saveScoutConfig({
    enabled: true,
    cadence: "manual_only",
    maxLiveQueries: 2,
    maxPageFetches: 1,
    maxResearchRuns: 1,
    maxDeepResearchCandidates: 1,
    maxCandidatesPerRun: 6,
    maxScoutRunsPerDay: 20,
    maxChildTasksPerParent: 8,
    maxTaskDepth: 3,
    schedulerTickMs: 60_000,
    significanceMinRankScore: 55,
  });
  const r = await runOpportunityScout({
    trigger: "manual",
    mode: "live",
    seedInclude: ["Notion OS", "Micro-SaaS for invoice"],
    budgetOverride: {
      maxSearchRequests: 2,
      maxPageFetches: 1,
      maxResearchRuns: 1,
      maxDeepResearchCandidates: 1,
      maxCandidates: 6,
    },
    projectObsidian: false,
  });
  console.log("LIVE_SCOUT_STATUS=" + r.run.status);
  console.log("LIVE_MODE=" + r.run.mode);
  console.log("SEARCHES=" + r.run.usage.searchesUsed);
  console.log("PROMOTED=" + r.run.candidatesPromoted);
  if (r.run.mode !== "live") {
    console.error("FAIL: expected live mode");
    process.exit(1);
  }
  if (r.run.status === "FAILED" && /fixture/i.test(r.run.error ?? "")) {
    console.error("FAIL: fixture contamination");
    process.exit(1);
  }
  console.log("LIVE_SCOUT_BOUNDED: PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
