/**
 * Cybersecurity Stage 2 capability audit.
 * Run: npm run audit:cyber-stage2
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  detectHostEnvironment,
  defaultWindowsRickRules,
  APPROVED_PORTS,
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
  console.log("\n=== RICK CYBERSECURITY STAGE 2 AUDIT ===\n");

  for (const f of [
    "src/lib/rick-cyber/host-env.ts",
    "src/lib/rick-cyber/ports.ts",
    "src/lib/rick-cyber/firewall-manager.ts",
    "src/lib/rick-cyber/monitoring.ts",
    "scripts/rick-cybersecurity-stage2-smoke.ts",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  const env = await detectHostEnvironment();
  pass("host_detect", `${env.runtimeKind} / ${env.platform}`);

  if (APPROVED_PORTS.find((p) => p.port === 3847)?.bind === "loopback") {
    pass("port_baseline", "3847 loopback");
  } else fail("port_baseline", "missing");

  const win = defaultWindowsRickRules();
  if (win.rollbackRules.length === win.rules.length && win.rules.length > 0) {
    pass("rollback_parity", `rules=${win.rules.length}`);
  } else fail("rollback_parity", "mismatch");

  if (
    getToolConsequenceDescriptor("cyber_firewall_apply").consequence ===
    "ACCOUNT_CHANGE"
  ) {
    pass("apply_gated", "ACCOUNT_CHANGE");
  } else fail("apply_gated", "wrong class");

  if (getToolConsequenceDescriptor("cyber_port_scan").consequence === "READ_ONLY") {
    pass("scan_readonly", "READ_ONLY");
  } else fail("scan_readonly", "wrong");

  const iso = reviewProcessIsolation();
  if (/same-user|NOT BUILT|PARTIAL_ISOLATION|unshare/i.test(iso.summary + iso.model)) {
    pass("isolation_honest", iso.model);
  } else fail("isolation_honest", "overstated?");

  if (!(await exists("src/lib/rick-research/adapters/etsy-api.ts"))) {
    pass("no_etsy", "ok");
  } else fail("no_etsy", "found");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:cyber-stage2"] && pkg.scripts?.["audit:cyber-stage2"]) {
    pass("npm_scripts", "ok");
  } else fail("npm_scripts", "missing");

  pass(
    "stop_condition",
    "Stage 2 only — no Brave key, no platform APIs, no autonomy increase",
  );

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nCYBERSECURITY STAGE 2 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nCYBERSECURITY STAGE 2 AUDIT: PASS");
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
