/**
 * Cybersecurity Stage 2 smoke — host hardening / firewall plans / exposure scan.
 * Run: npm run smoke:cyber-stage2
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  detectHostEnvironment,
  parseSsListen,
  analyzeSockets,
  proposeFirewallPlan,
  validateFirewallPlan,
  approveFirewallPlan,
  applyFirewallPlan,
  verifyFirewallPlan,
  rollbackFirewallPlan,
  clearFirewallPlansForTests,
  defaultWindowsRickRules,
  reviewProcessIsolation,
  clearSecurityEventsForTests,
  APPROVED_PORTS,
} from "../src/lib/rick-cyber";
import {
  clearEnforcementRecordsForTests,
  executeToolWithPolicy,
  grantToolApproval,
} from "../src/lib/rick-autonomy";
import { executeRickTool as execTool } from "../src/lib/rick-core/tools";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Cybersecurity Stage 2 smoke ===\n");
  await clearFirewallPlansForTests();
  await clearSecurityEventsForTests();
  await clearEnforcementRecordsForTests();

  const env = await detectHostEnvironment();
  assert(!!env.runtimeKind, "Test 1: host environment detected");
  assert(
    env.platform === "linux" ||
      env.platform === "windows" ||
      env.platform === "darwin",
    `Test 1b: platform=${env.platform}`,
  );
  console.log(
    `    detected runtimeKind=${env.runtimeKind} os=${env.osRelease ?? "?"}`,
  );

  // Approved ports baseline
  assert(
    APPROVED_PORTS.some((p) => p.port === 3847 && p.bind === "loopback"),
    "Test 2: Rick port 3847 loopback baseline",
  );
  assert(
    APPROVED_PORTS.some((p) => p.port === 11434),
    "Test 3: Ollama port baseline",
  );

  // Parse ss sample — wildcard bind critical
  const sample = `
State  Recv-Q Send-Q Local Address:Port  Peer Address:PortProcess
LISTEN 0      511        127.0.0.1:3847       0.0.0.0:*    users:(("next-server",pid=9,fd=22))
LISTEN 0      511          0.0.0.0:9999       0.0.0.0:*    users:(("node",pid=10,fd=1))
LISTEN 0      511          0.0.0.0:3847       0.0.0.0:*    users:(("next-server",pid=11,fd=1))
`;
  const socks = parseSsListen(sample);
  assert(socks.some((s) => s.port === 3847), "Test 4: parse listening sockets");
  const findings = analyzeSockets(socks);
  assert(
    findings.some((f) => f.code === "UNEXPECTED_PUBLIC_BIND" && f.severity === "critical"),
    "Test 5 CRITICAL: 0.0.0.0:3847 flagged",
  );
  assert(
    findings.some((f) => f.code === "OK_LOOPBACK"),
    "Test 6: loopback 3847 OK",
  );

  // Firewall propose → validate (windows plan even on linux — Michael primary)
  const plan = await proposeFirewallPlan({ platform: "windows" });
  assert(plan.status === "PROPOSED", "Test 7: firewall plan proposed");
  assert(plan.rollbackRules.length > 0, "Test 8: rollback rules present");
  const win = defaultWindowsRickRules();
  assert(
    win.rules.some((r) => r.profile === "Public" && r.action === "Block"),
    "Test 9: Public profile block present",
  );

  const validated = await validateFirewallPlan(plan.id);
  assert(validated.status === "VALIDATED", "Test 10: plan validated");

  // Apply without autonomy approval must deny at tool gate
  let applyCalls = 0;
  const denied = await executeToolWithPolicy({
    toolName: "cyber_firewall_apply",
    args: { plan_id: plan.id, action: "firewall_apply" },
    invoke: async () => {
      applyCalls += 1;
      return "SHOULD_NOT";
    },
  });
  assert(applyCalls === 0, "Test 11 CRITICAL: apply handler not invoked without approval");
  assert(/APPROVAL_REQUIRED/i.test(denied.output), "Test 12: APPROVAL_REQUIRED");

  // Grant + apply via executeRickTool (full path)
  await grantToolApproval({
    toolName: "cyber_firewall_apply",
    consequence: "ACCOUNT_CHANGE",
    args: { plan_id: plan.id, action: "firewall_apply" },
    actionSummary: `Apply firewall ${plan.id}`,
  });
  // Note: executeRickTool gates with args as passed — must match hash
  const appliedOut = await execTool(
    "cyber_firewall_apply",
    { plan_id: plan.id, action: "firewall_apply" },
    "demo",
  );
  assert(
    /SIMULATED|APPLIED|script=/i.test(appliedOut),
    `Test 13: apply simulated/script_only (${appliedOut.slice(0, 120)})`,
  );
  assert(
    !/SHOULD_NOT/.test(appliedOut),
    "Test 13b: apply produced real output",
  );

  // Script generated
  const genDir = path.join(process.cwd(), "scripts/cybersecurity/generated");
  const files = await fs.readdir(genDir).catch(() => [] as string[]);
  assert(
    files.some((f) => f.includes(plan.id) && f.endsWith(".ps1")),
    "Test 14: Windows apply script generated",
  );
  assert(
    files.some((f) => f.includes(plan.id) && f.includes("rollback")),
    "Test 15: rollback script generated",
  );

  const verified = await verifyFirewallPlan(plan.id);
  assert(verified.verify.notes.length > 0, "Test 16: verify produced notes");

  const rolled = await rollbackFirewallPlan(plan.id);
  assert(rolled.status === "ROLLED_BACK", "Test 17: rollback recorded");

  // Lockout validation — block without loopback allow fails
  await clearFirewallPlansForTests();
  const bad = await proposeFirewallPlan({ platform: "windows" });
  // Mutate store via validate after stripping loopback — use validate on surgically broken plan
  const storePath = path.join(
    process.cwd(),
    ".hermes/memory/rick-firewall-plans.json",
  );
  const store = JSON.parse(await fs.readFile(storePath, "utf8")) as {
    plans: Array<{ id: string; rules: Array<{ action: string; remoteAddress?: string; localPort?: number }> }>;
  };
  const p0 = store.plans[0]!;
  p0.rules = p0.rules.filter(
    (r) => !(r.action === "Allow" && r.remoteAddress === "127.0.0.1"),
  );
  await fs.writeFile(storePath, JSON.stringify(store, null, 2));
  const failed = await validateFirewallPlan(bad.id);
  assert(failed.status === "FAILED", "Test 18: lockout-risk plan rejected");

  // Tools readable
  const hostOut = await execTool("cyber_host_env", {}, "demo");
  assert(/runtimeKind/i.test(hostOut), "Test 19: cyber_host_env tool works");
  const scanOut = await execTool("cyber_port_scan", {}, "demo");
  assert(/Approved baseline|exposure/i.test(scanOut), "Test 20: cyber_port_scan tool");

  const iso = reviewProcessIsolation();
  assert(/same-user|isolation/i.test(iso.summary), "Test 21: isolation review honest");

  // No Brave / platform APIs
  assert(
    !(await fs
      .access("src/lib/rick-research/adapters/etsy-api.ts")
      .then(() => true)
      .catch(() => false)),
    "Test 22: no Etsy API",
  );

  // package bind still localhost
  const pkg = await fs.readFile("package.json", "utf8");
  assert(/hostname 127\.0\.0\.1/.test(pkg), "Test 23: Rick still binds 127.0.0.1");

  // Cloud refuse live apply without flag
  assert(
    process.env.RICK_FIREWALL_APPLY !== "1" || env.runtimeKind !== "cloud_linux",
    "Test 24: live apply not forced on cloud",
  );

  console.log("\n=== Cybersecurity Stage 2 smoke PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
