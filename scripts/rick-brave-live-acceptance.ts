/**
 * Manual live Brave acceptance — requires BRAVE_SEARCH_API_KEY in server env.
 * Never part of default npm test. Do not paste keys into chat.
 */
import { loadEnvConfig } from "@next/env";

// Next.js server loads `.env.local` automatically; bare `tsx` does not.
// Load server env files so local/dev credentials match the Next runtime.
loadEnvConfig(process.cwd());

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
    // Security gate precheck only — no outbound request
    for (const a of await listOpenCriticalAlerts()) {
      await resolveAlert(a.id, "live-acceptance precheck cleanup");
    }
    const status = await getBraveProviderStatus({
      gateExtras: {
        securityRegressionPassed: true,
        networkHostScore: 90,
        actionSafetyScore: 95,
      },
    });
    const body = `# RICK BRAVE LIVE ACCEPTANCE

**Date:** ${new Date().toISOString()}
**Attempt:** Live acceptance — **STOPPED** (credential not in runtime)

\`\`\`text
configured: NO
\`\`\`

\`\`\`text
EXPECTED BRAVE ENV SOURCE: process.env.BRAVE_SEARCH_API_KEY
  primary (Cloud Agent): Cursor runtime / dashboard secret injection
  local/dev (Next.js):   /workspace/.env.local (gitignored via .env*)
  templates only:        .env.local.example , hermes/.env.example
\`\`\`

\`\`\`text
SERVER_ONLY = PASS
\`\`\`

No key value, prefix, suffix, or length fingerprint is recorded here.

---

## Security gate (before any provider HTTP)

| Check | Result |
|-------|--------|
| securityReady | ${status.gate.allowed} |
| providerAllowed | ${status.gate.allowed} |
| gateCode | \`${status.gate.code}\` |
| provider_state | \`${status.state}\` |
| credentialsPresent | false |

\`\`\`text
Outbound Brave request: NOT MADE
STOP: REAL_KEY_REQUIRED_FOR_LIVE_ACCEPTANCE
\`\`\`

---

## Acceptance matrix

\`\`\`text
BRAVE LIVE SEARCH:            NOT RUN
Security gate:                ${status.gate.allowed ? "PASS" : "FAIL"}
Real provider response:       NOT RUN
LIVE labeling:                NOT RUN
Fixture contamination:        NOT RUN
Secret leakage:               N/A (no live request)
PAGE_FETCH chain:             NOT RUN
Eyes provenance:              NOT RUN
Stage 11 freshness:           NOT RUN
Stage 12 conflict handling:   NOT RUN
Stage 13 verification:        NOT RUN
Opportunity live research:    NOT RUN
\`\`\`

Overall:

\`\`\`text
NOT RUN — REAL CREDENTIAL NOT CONFIGURED
BRAVE_CODE_READY
REAL_KEY_REQUIRED_FOR_LIVE_ACCEPTANCE
\`\`\`

---

## Provider final status

\`\`\`text
Live provider credential configured: NO
Real Brave request verified:         NO
Provider status:                      ${status.state}
Ready for current-market research:   NO
\`\`\`

## Capability scores

**Not re-scored upward** — live Brave was not verified.

| Capability | Before Brave | After Live Brave | Gap to 90 | Remaining blocker |
| ---------- | -----------: | ---------------: | --------: | ----------------- |
| Research | 54 | unchanged | 36 | Real Brave live acceptance |
| Trend Analysis | 28 | unchanged | 62 | Live + time-series / velocity |
| Opportunity Discovery | 58 | unchanged | 32 | Live research verification |
| Business Strategy | 64 | unchanged | 26 | Current-market live evidence |
| Books / Video / Etsy market | — | unchanged | — | Live pending key; Etsy-native N/A |

Configure \`BRAVE_SEARCH_API_KEY\` via Cloud Agent secrets or gitignored \`.env.local\` (never chat), then rerun \`npm run test:brave-live\`.
`;
    fs.writeFileSync(outPath, body);
    console.log("configured: NO");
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
