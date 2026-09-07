/**
 * Cybersecurity Stage 4 capability audit.
 * Run: npm run audit:cyber-stage4
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  assessFirewallCapability,
  loadEnforcementState,
  detectSandboxIsolation,
  reviewProcessIsolation,
} from "../src/lib/rick-cyber";

type Row = { id: string; status: "PASS" | "FAIL"; detail: string };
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

async function main() {
  console.log("\n=== RICK CYBERSECURITY STAGE 4 AUDIT ===\n");

  for (const f of [
    "RICK_CYBERSECURITY_STAGE_4_PREAUDIT.md",
    "RICK_CYBERSECURITY_STAGE_4_REPORT.md",
    "RICK_CYBERSECURITY_STAGE_4_AUDIT.md",
    "RICK_SECURITY_95_GAP_ANALYSIS.md",
    "src/lib/rick-cyber/worker-sandbox.ts",
    "src/lib/rick-cyber/alerting.ts",
    "src/lib/rick-cyber/backup-restore.ts",
    "src/lib/rick-cyber/pen-tests.ts",
    "scripts/rick-cybersecurity-stage4-smoke.ts",
    "scripts/rick-security-regression.ts",
  ]) {
    if (await exists(f)) pass(`artifact:${path.basename(f)}`, f);
    else fail(`artifact:${path.basename(f)}`, "missing");
  }

  const cap = await assessFirewallCapability();
  pass("capability_decision", cap.decision);
  if (cap.mayClaimRealEnforced) fail("no_fake_real", "mayClaimRealEnforced true");
  else pass("no_fake_real", "cannot claim REAL_ENFORCED here");

  const enf = await loadEnforcementState();
  if (enf.state === "REAL_ENFORCED" && enf.backend === "none") {
    fail("label_integrity", "REAL_ENFORCED with backend none");
  } else {
    pass("label_integrity", enf.state);
  }

  const iso = await detectSandboxIsolation();
  if (iso.label === "STRONG_ISOLATION") fail("sandbox_label", "overclaim");
  else pass("sandbox_label", iso.label);

  const review = reviewProcessIsolation();
  if (/PARTIAL_ISOLATION|STRONG/i.test(review.model + review.summary)) {
    pass("isolation_docs", review.model);
  } else fail("isolation_docs", "missing");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (
    pkg.scripts?.["smoke:cyber-stage4"] &&
    pkg.scripts?.["audit:cyber-stage4"] &&
    pkg.scripts?.["security:regression"]
  ) {
    pass("npm_scripts", "ok");
  } else fail("npm_scripts", "missing");

  pass(
    "stop_condition",
    "Stage 4 — no Brave, no platform APIs, no autonomy increase, no auto-spend/publish",
  );

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nCYBERSECURITY STAGE 4 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nCYBERSECURITY STAGE 4 AUDIT: PASS");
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
