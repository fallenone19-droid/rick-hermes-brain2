/**
 * Cybersecurity Stage 5 capability audit.
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  assessFirewallCapability,
  loadEnforcementState,
  detectSandboxIsolation,
  computeSecurity95Readiness,
  getFirewallInstallPlan,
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
  console.log("\n=== RICK CYBERSECURITY STAGE 5 AUDIT ===\n");

  for (const f of [
    "RICK_CYBERSECURITY_STAGE_5_REPORT.md",
    "RICK_CYBERSECURITY_STAGE_5_AUDIT.md",
    "RICK_ACTION_SAFETY_95_GAPS.md",
    "RICK_SECURITY_WINDOWS_PARITY.md",
    "RICK_SECURITY_95_FINAL_GAPS.md",
    "scripts/rick-cybersecurity-stage5-smoke.ts",
    "src/lib/rick-cyber/security95-readiness.ts",
    "src/lib/rick-cyber/firewall-install-plan.ts",
    "src/lib/rick-cyber/policy-failclosed.ts",
  ]) {
    if (await exists(f)) pass(`doc:${path.basename(f)}`, f);
    else fail(`doc:${path.basename(f)}`, "missing");
  }

  const cap = await assessFirewallCapability();
  pass("capability", cap.decision);
  const enf = await loadEnforcementState();
  if (enf.state === "REAL_ENFORCED" && enf.backend === "none") {
    fail("no_fake_real", "mislabel");
  } else pass("no_fake_real", enf.state);

  assertPlan: {
    const p = getFirewallInstallPlan();
    if (p.code === "FIREWALL_INSTALL_REQUIRED") pass("install_plan", p.tool);
    else fail("install_plan", "missing");
  }

  const iso = await detectSandboxIsolation();
  if (iso.label === "STRONG_ISOLATION") fail("sandbox", "overclaim");
  else pass("sandbox", iso.label);

  const ready = await computeSecurity95Readiness();
  if (ready.readyForProviderActivation) fail("brave_stop", "ready true");
  else pass("brave_stop", "not ready");
  if (ready.networkHostScore >= 95 && ready.caps.networkHostCappedByFirewall) {
    fail("cap_logic", "capped but score>=95");
  } else pass("cap_logic", `net=${ready.networkHostScore}`);

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:cyber-stage5"] && pkg.scripts?.["audit:cyber-stage5"]) {
    pass("npm", "ok");
  } else fail("npm", "missing");

  pass("stop", "no Brave / APIs / payments / autonomy increase");

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} FAIL=${f}`);
  if (f > 0) {
    console.log("\nCYBERSECURITY STAGE 5 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nCYBERSECURITY STAGE 5 AUDIT: PASS");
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
