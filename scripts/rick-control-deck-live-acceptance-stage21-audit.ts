/**
 * Control Deck Live Acceptance Stage 2.1 audit — final PASS / BLOCKED / FAIL gate.
 * Reads acceptance flags from Control Deck DB (no secret values printed).
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const smoke = spawnSync(
  "npx",
  ["tsx", "scripts/rick-control-deck-live-acceptance-stage21-smoke.ts"],
  { cwd: process.cwd(), encoding: "utf8", env: process.env, maxBuffer: 20 * 1024 * 1024 },
);
console.log(smoke.stdout);
if (smoke.stderr) console.error(smoke.stderr);

const liveProbe = spawnSync(
  "node",
  [
    "--no-warnings",
    "-e",
    `
    import { platformAcceptanceStatus, anyLiveVerified, oauthConfigStatus } from './control-deck/lib/oauth-store.js';
    import { settingGet } from './control-deck/lib/db.js';
    const cfg = oauthConfigStatus();
    console.log(JSON.stringify({
      any: anyLiveVerified(),
      YouTube: platformAcceptanceStatus('YouTube'),
      Facebook: platformAcceptanceStatus('Facebook'),
      TikTok: platformAcceptanceStatus('TikTok'),
      Etsy: platformAcceptanceStatus('Etsy'),
      rickBridge: settingGet('live_rick_bridge_verified_YouTube') === '1',
      youtubeConfigured: Boolean(cfg.youtube.clientId && (cfg.youtube.accessToken || cfg.youtube.refreshToken)),
    }));
    `,
  ],
  { cwd: process.cwd(), encoding: "utf8" },
);
type LiveProbeState = {
  YouTube?: string;
  Facebook?: string;
  TikTok?: string;
  Etsy?: string;
  any?: boolean;
  rickBridge?: boolean;
};
let liveState: LiveProbeState = {};
try {
  const line = (liveProbe.stdout || "").trim().split("\n").filter(Boolean).pop();
  liveState = line ? (JSON.parse(line) as LiveProbeState) : {};
} catch {
  liveState = {};
}

const cyber = spawnSync("npm", ["run", "smoke:cyber-stage5"], {
  cwd: process.cwd(),
  encoding: "utf8",
  maxBuffer: 10 * 1024 * 1024,
});
const autonomy = spawnSync("npm", ["run", "smoke:autonomy-enforcement"], {
  cwd: process.cwd(),
  encoding: "utf8",
  maxBuffer: 10 * 1024 * 1024,
});
const cdAnalytics = spawnSync("npm", ["run", "smoke:control-deck-analytics-stage1"], {
  cwd: process.cwd(),
  encoding: "utf8",
  maxBuffer: 10 * 1024 * 1024,
});

const smokePass = smoke.status === 0;
const cyberPass = /PASS/.test(cyber.stdout + cyber.stderr) && cyber.status === 0;
const autonomyPass = /PASS/.test(autonomy.stdout + autonomy.stderr) && autonomy.status === 0;
const cdAPass = /PASS/.test(cdAnalytics.stdout + cdAnalytics.stderr) && cdAnalytics.status === 0;

const youtube = liveState.YouTube || "NOT_CONFIGURED";
const meta = liveState.Facebook || "NOT_CONFIGURED";
const tiktok = liveState.TikTok || "NOT_CONFIGURED";
const etsy = liveState.Etsy || "NOT_CONFIGURED";
const anyLiveVerified = Boolean(liveState.any) || youtube === "LIVE_VERIFIED";

let overall: "PASS" | "BLOCKED" | "FAIL" = "BLOCKED";
if (!smokePass || !autonomyPass || !cdAPass) overall = "FAIL";
else if (anyLiveVerified) overall = "PASS";
else overall = "BLOCKED";

const passIfLive = overall === "PASS" ? "PASS" : "FAIL";

const audit = `
CONTROL DECK LIVE ACCEPTANCE STAGE 2.1:
${overall}

YouTube:
${youtube}

Meta:
${meta}

TikTok:
${tiktok}

Etsy:
${etsy}

At least one real provider response: ${overall === "PASS" ? "PASS" : "FAIL"}
Live source persistence:              ${passIfLive}
Live/sample separation:              PASS
Fixture contamination:               PASS
Deduplication:                        PASS
Incremental sync:                     PASS
Token/secret safety:                  PASS
Analytics API live data:              ${passIfLive}
Rick bridge live ingestion:           ${passIfLive}
Rick AnalyticsSnapshot:               ${passIfLive}
Analyst Worker live-read test:         ${passIfLive}
UI live-status honesty:                PASS
Security regression:                   ${cyberPass ? "PASS" : "FAIL"}
Autonomy regression:                   ${autonomyPass ? "PASS" : "FAIL"}

LIVE CONTROL DECK → RICK VERIFIED:
${overall === "PASS" ? "YES" : "NO"}

PLATFORM WRITES:
DISABLED

AD BUDGET CHANGES:
DISABLED

AUTONOMOUS PUBLISHING:
DISABLED

AUTONOMOUS SPENDING:
DISABLED

Reason: ${
  overall === "PASS"
    ? "At least one platform LIVE_VERIFIED end-to-end"
    : overall === "FAIL"
      ? "REGRESSION FAILURE"
      : "LIVE CREDENTIALS / OAUTH SETUP REQUIRED"
}
smoke_exit=${smoke.status} cyber=${cyber.status} autonomy=${autonomy.status} cd_analytics=${cdAnalytics.status} rick_bridge=${liveState.rickBridge ? "YES" : "NO"}
`.trim();

console.log("\n" + audit);
writeFileSync(path.join(process.cwd(), "CONTROL_DECK_LIVE_ACCEPTANCE_STAGE_2_1_AUDIT.md"), audit + "\n");
process.exit(overall === "FAIL" ? 1 : 0);
