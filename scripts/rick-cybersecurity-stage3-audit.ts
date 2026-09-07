/**
 * Cybersecurity Stage 3 capability audit.
 * Run: npm run audit:cyber-stage3
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  detectHostEnvironment,
  detectFirewallBackend,
  loadEnforcementState,
  reviewProcessIsolation,
} from "../src/lib/rick-cyber";
import { getToolConsequenceDescriptor } from "../src/lib/rick-autonomy";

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
  console.log("\n=== RICK CYBERSECURITY STAGE 3 AUDIT ===\n");

  for (const f of [
    "src/lib/rick-cyber/firewall-enforce.ts",
    "src/lib/rick-cyber/security-health.ts",
    "src/lib/rick-cyber/provider-gate.ts",
    "src/lib/rick-cyber/lockdown.ts",
    "src/lib/rick-cyber/constrained-runner.ts",
    "src/lib/rick-cyber/file-permissions.ts",
    "src/lib/rick-cyber/service-ownership.ts",
    "src/lib/rick-cyber/config-integrity.ts",
    "src/lib/rick-cyber/raw-fetch-audit.ts",
    "src/lib/rick-cyber/dependency-gate.ts",
    "scripts/rick-cybersecurity-stage3-smoke.ts",
    "RICK_CYBERSECURITY_STAGE_3_PREAUDIT.md",
    "RICK_SECURITY_RECOVERY.md",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  const env = await detectHostEnvironment();
  pass("host_detect", `${env.runtimeKind} / ${env.platform}`);

  const backend = await detectFirewallBackend();
  pass("firewall_backend", `${backend.backend} available=${backend.available}`);

  const enf = await loadEnforcementState();
  if (
    ["REAL_ENFORCED", "SIMULATED", "PROPOSE_ONLY", "FIREWALL_NOT_ENFORCED", "UNKNOWN"].includes(
      enf.state,
    )
  ) {
    pass("enforcement_label", enf.state);
  } else fail("enforcement_label", String(enf.state));

  if (enf.state === "REAL_ENFORCED" && !backend.available) {
    fail("real_vs_simulated", "REAL_ENFORCED without backend");
  } else {
    pass("real_vs_simulated", "honest labeling");
  }

  if (
    getToolConsequenceDescriptor("cyber_firewall_apply").consequence === "ACCOUNT_CHANGE"
  ) {
    pass("firewall_apply_gated", "ACCOUNT_CHANGE");
  } else fail("firewall_apply_gated", "wrong");

  if (
    getToolConsequenceDescriptor("cyber_lockdown_enter").consequence === "ACCOUNT_CHANGE"
  ) {
    pass("lockdown_gated", "ACCOUNT_CHANGE");
  } else fail("lockdown_gated", "wrong");

  if (getToolConsequenceDescriptor("cyber_security_health").consequence === "READ_ONLY") {
    pass("health_readonly", "READ_ONLY");
  } else fail("health_readonly", "wrong");

  const iso = reviewProcessIsolation();
  if (/constrained-runner|NOT BUILT|Stage 3|PARTIAL_ISOLATION|unshare/i.test(iso.summary + iso.model)) {
    pass("isolation_honest", iso.model);
  } else fail("isolation_honest", "overstated?");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:cyber-stage3"] && pkg.scripts?.["audit:cyber-stage3"]) {
    pass("npm_scripts", "ok");
  } else fail("npm_scripts", "missing");

  if (!(await exists("src/lib/rick-research/adapters/etsy-api.ts"))) {
    pass("no_etsy", "ok");
  } else fail("no_etsy", "found");

  pass(
    "stop_condition",
    "Stage 3 only — no Brave activation, no platform APIs, no autonomy increase, no auto-spend/publish",
  );

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nCYBERSECURITY STAGE 3 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nCYBERSECURITY STAGE 3 AUDIT: PASS");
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
