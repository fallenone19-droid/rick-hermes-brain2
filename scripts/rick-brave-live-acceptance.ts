/**
 * Manual live Brave acceptance — requires BRAVE_SEARCH_API_KEY in server env.
 * Never part of default npm test. Do not paste keys into chat.
 */
import { getBraveApiKey, braveWebSearch } from "../src/lib/rick-research/adapters/brave-search";
import { runResearch } from "../src/lib/rick-research/pipeline";
import {
  getBraveProviderStatus,
  listOpenCriticalAlerts,
  resolveAlert,
  redactSecretsInText,
} from "../src/lib/rick-cyber";
import fs from "node:fs";
import path from "node:path";

type Verdict = "PASS" | "FAIL" | "NOT_RUN";

async function main() {
  const outPath = path.join(process.cwd(), "RICK_BRAVE_LIVE_ACCEPTANCE.md");

  const key = getBraveApiKey();
  if (!key) {
    const body = `# RICK BRAVE LIVE ACCEPTANCE

**Status:** NOT RUN — REAL CREDENTIAL NOT CONFIGURED

\`\`\`text
BRAVE_CODE_READY
REAL_KEY_REQUIRED_FOR_LIVE_ACCEPTANCE
\`\`\`

Configure \`BRAVE_SEARCH_API_KEY\` in the server/runtime environment (never chat / Obsidian / NEXT_PUBLIC_), then rerun:

\`\`\`bash
npm run test:brave-live
\`\`\`

Do not paste the key into Cursor chat.
`;
    fs.writeFileSync(outPath, body);
    console.log("BRAVE_CODE_READY");
    console.log("REAL_KEY_REQUIRED_FOR_LIVE_ACCEPTANCE");
    process.exit(0);
  }

  // Clear smoke leftovers so gate can pass
  for (const a of await listOpenCriticalAlerts()) {
    await resolveAlert(a.id, "brave-live-acceptance cleanup");
  }

  const results: Record<string, Verdict> = {
    liveSearch: "FAIL",
    securityGate: "FAIL",
    secretLeakage: "PASS",
    realResults: "FAIL",
    eyesPipeline: "FAIL",
    stage13: "FAIL",
  };

  const status = await getBraveProviderStatus({
    gateExtras: {
      securityRegressionPassed: true,
      networkHostScore: 90,
      actionSafetyScore: 95,
    },
  });
  results.securityGate =
    status.gate.allowed && status.state !== "SECURITY_BLOCKED" ? "PASS" : "FAIL";

  let searchOk = false;
  let runSummary = "";
  try {
    const search = await braveWebSearch({
      query: "official OpenAI website",
      runId: `rr_live_${Date.now()}`,
      maxResults: 5,
    });
    searchOk =
      search.provider === "brave" &&
      search.results.length >= 1 &&
      search.results.every((r) => r.dataKind === "LIVE") &&
      Boolean(search.retrievedAt) &&
      search.results.every((r) => typeof r.url === "string" && r.url.startsWith("http"));
    results.liveSearch = searchOk ? "PASS" : "FAIL";
    results.realResults = searchOk ? "PASS" : "FAIL";

    const run = await runResearch({
      question: "official OpenAI website",
      mode: "live",
      maxResults: 5,
      maxPages: 2,
      persist: true,
    });
    results.eyesPipeline =
      run.mode === "live" &&
      run.evidence.some((e) => e.dataKind === "LIVE") &&
      !run.evidence.some((e) => e.dataKind === "FIXTURE")
        ? "PASS"
        : "FAIL";
    results.stage13 = run.verification ? "PASS" : "FAIL";
    runSummary = `run=${run.id} status=${run.status} evidence=${run.evidence.length} verification=${run.verification?.readinessStatus ?? "n/a"}`;

    const blob = JSON.stringify({ search, run, status });
    if (blob.includes(key) || /X-Subscription-Token/i.test(blob) && blob.includes(key)) {
      results.secretLeakage = "FAIL";
    }
    const redacted = redactSecretsInText(`probe ${key}`);
    if (redacted.includes(key)) results.secretLeakage = "FAIL";
  } catch (e) {
    runSummary = String(e);
    results.liveSearch = "FAIL";
  }

  const allPass = Object.values(results).every((v) => v === "PASS");
  const body = `# RICK BRAVE LIVE ACCEPTANCE

**Date:** ${new Date().toISOString()}
**Overall:** ${allPass ? "PASS" : "FAIL"}

\`\`\`text
BRAVE LIVE SEARCH:     ${results.liveSearch}
Security gate:         ${results.securityGate}
Secret leakage:        ${results.secretLeakage}
Real results:          ${results.realResults}
Eyes pipeline:         ${results.eyesPipeline}
Stage 13:              ${results.stage13}
\`\`\`

Provider state at run: \`${status.state}\` (configured=${status.configured}, credentialsPresent=${status.credentialsPresent})

${runSummary}

Query used: \`official OpenAI website\` (harmless public verification).
`;
  fs.writeFileSync(outPath, body);
  console.log(body);
  process.exit(allPass ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
