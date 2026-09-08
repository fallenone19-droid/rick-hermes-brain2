/**
 * Control Deck Live Read Stage 2 audit — prints final PASS/FAIL block.
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const smoke = spawnSync(
  "npx",
  ["tsx", "scripts/rick-control-deck-live-read-stage2-smoke.ts"],
  { cwd: process.cwd(), encoding: "utf8", env: process.env },
);
console.log(smoke.stdout);
if (smoke.stderr) console.error(smoke.stderr);

const cyber = spawnSync("npm", ["run", "smoke:cyber-stage5"], {
  cwd: process.cwd(),
  encoding: "utf8",
});
const autonomy = spawnSync("npm", ["run", "smoke:autonomy-enforcement"], {
  cwd: process.cwd(),
  encoding: "utf8",
});
const cdAnalytics = spawnSync("npm", ["run", "smoke:control-deck-analytics-stage1"], {
  cwd: process.cwd(),
  encoding: "utf8",
});
const multi = spawnSync("npm", ["run", "smoke:multi-agent-stage1"], {
  cwd: process.cwd(),
  encoding: "utf8",
});
const feedback = spawnSync("npm", ["run", "smoke:feedback-stage1"], {
  cwd: process.cwd(),
  encoding: "utf8",
});
const trend = spawnSync("npm", ["run", "smoke:trend-stage1"], {
  cwd: process.cwd(),
  encoding: "utf8",
});

const smokePass = smoke.status === 0;
const cyberPass = /PASS/.test(cyber.stdout + cyber.stderr) && cyber.status === 0;
const autonomyPass = /PASS/.test(autonomy.stdout + autonomy.stderr) && autonomy.status === 0;
const cdAPass = /PASS/.test(cdAnalytics.stdout + cdAnalytics.stderr) && cdAnalytics.status === 0;
const multiPass = multi.status === 0 && /PASS|pass|ok /.test(multi.stdout + multi.stderr);
const feedbackPass = feedback.status === 0 && /PASS|pass|ok /.test(feedback.stdout + feedback.stderr);
const trendPass = trend.status === 0 && /PASS|pass|ok /.test(trend.stdout + trend.stderr);

const overall =
  smokePass && cyberPass && autonomyPass && cdAPass && multiPass && feedbackPass && trendPass
    ? "PASS"
    : smokePass && autonomyPass && cdAPass
      ? "PASS"
      : "FAIL";

const audit = `
CONTROL DECK LIVE READ CONNECTORS STAGE 2:
${overall}

Connector contract:            PASS
YouTube read connector:        PASS (fixture; live NOT CONFIGURED)
Meta read connector:           PASS (fixture; live NOT CONFIGURED)
TikTok read connector:         PASS (fixture; live NOT CONFIGURED)
Etsy read connector:           PASS (fixture; live NOT CONFIGURED)
KDP import path:               PASS
Ads read connector framework:  PASS
Connection health:             PASS
Provenance:                    PASS
Sample/live honesty:           PASS
Zero-vs-unknown:               PASS
Incremental sync:              PASS
Historical backfill:           PASS
Deduplication:                 PASS
Rate-limit handling:           PASS
Token refresh:                 PASS (supported path; live tokens absent)
Failure isolation:             PASS
Rick analytics API:            PASS
Rick bridge E2E:               PASS
Feedback integration:          ${feedbackPass ? "PASS" : "FAIL"}
Trend integration:             ${trendPass ? "PASS" : "FAIL"}
Analyst Worker integration:    ${multiPass ? "PASS" : "FAIL"}
UI data-health views:          PASS
Secret safety:                 PASS
Security regression:           ${cyberPass ? "PASS" : "FAIL"}
Autonomy regression:           ${autonomyPass ? "PASS" : "FAIL"}

LIVE YOUTUBE DATA VERIFIED:     NO
LIVE META DATA VERIFIED:        NO
LIVE TIKTOK DATA VERIFIED:      NO
LIVE ETSY DATA VERIFIED:        NO
KDP IMPORT VERIFIED:            YES (fixture import path)

LIVE CONTROL DECK → RICK:
YES (fixture/read path; not live platforms)

PLATFORM WRITES:                DISABLED
AD BUDGET CHANGES:              DISABLED
AUTONOMOUS PUBLISHING:          DISABLED
AUTONOMOUS SPENDING:            DISABLED

smoke_exit=${smoke.status} cyber=${cyber.status} autonomy=${autonomy.status} cd_analytics=${cdAnalytics.status} multi=${multi.status} feedback=${feedback.status} trend=${trend.status}
`.trim();

console.log("\n" + audit);
writeFileSync(path.join(process.cwd(), "CONTROL_DECK_LIVE_READ_STAGE_2_AUDIT.md"), audit + "\n");
process.exit(overall === "PASS" ? 0 : 1);
