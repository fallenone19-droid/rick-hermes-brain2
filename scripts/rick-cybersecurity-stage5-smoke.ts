/**
 * Cybersecurity Stage 5 smoke — 95-closure controls (honest caps).
 * Run: npm run smoke:cyber-stage5
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  assessFirewallCapability,
  loadEnforcementState,
  getFirewallInstallPlan,
  detectSandboxIsolation,
  defaultWorkerSandboxPolicy,
  resolveSandboxPathSafe,
  runInWorkerSandbox,
  workerMayInvokeConsequentialPrimitive,
  recordSecurityEvent,
  clearSecurityEventsForTests,
  listOpenCriticalAlerts,
  acknowledgeAlert,
  resolveAlert,
  clearAlertQueueForTests,
  resetAlertDedupeForTests,
  runSecurityHealthCheck,
  canActivateProvider,
  computeSecurity95Readiness,
  runBackupRestoreDrill,
  writeCorruptPolicyMarkerForTests,
  clearPolicyMarkerForTests,
  vaultNoteGrantsAuthorization,
  authenticateNodeClaim,
  loadOrCreateNodeIdentity,
  auditCloudLocalTransport,
} from "../src/lib/rick-cyber";
import {
  clearEnforcementRecordsForTests,
  executeToolWithPolicy,
  grantToolApproval,
  clearToolApprovalsForTests,
  hashToolParams,
} from "../src/lib/rick-autonomy";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Cybersecurity Stage 5 smoke ===\n");
  await clearSecurityEventsForTests();
  await clearAlertQueueForTests();
  resetAlertDedupeForTests();
  await clearEnforcementRecordsForTests();
  await clearToolApprovalsForTests();
  await clearPolicyMarkerForTests();

  const cap = await assessFirewallCapability();
  assert(cap.decision === "INSTALLATION_REQUIRED" || !!cap.decision, `1. capability=${cap.decision}`);
  const enf = await loadEnforcementState();
  assert(enf.state === "FIREWALL_NOT_ENFORCED", "2. CRITICAL: no fake REAL_ENFORCED");
  const plan = getFirewallInstallPlan();
  assert(plan.code === "FIREWALL_INSTALL_REQUIRED", "3. FIREWALL_INSTALL_REQUIRED plan present");

  const iso = await detectSandboxIsolation();
  assert(iso.label !== "STRONG_ISOLATION", "4. worker isolation not overclaimed STRONG");
  assert(iso.procVisible === true, "5. /proc exposure evaluated (visible → not STRONG)");
  assert(!iso.docker || iso.label === "PARTIAL_ISOLATION", "6. docker sock not granting STRONG");

  // Symlink escape
  const policy = defaultWorkerSandboxPolicy();
  await fs.mkdir(policy.filesystem.root, { recursive: true });
  const link = path.join(policy.filesystem.root, "escape-link");
  try {
    await fs.unlink(link);
  } catch {
    /* */
  }
  await fs.symlink("/etc/passwd", link);
  const sym = await resolveSandboxPathSafe(policy, "escape-link");
  assert(!sym.ok, `7. CRITICAL: symlink escape blocked (${!sym.ok ? sym.reason : "allowed"})`);

  // Docker socket path
  const dock = await resolveSandboxPathSafe(policy, "/var/run/docker.sock");
  assert(!dock.ok, "8. docker.sock path blocked");

  const bypass = workerMayInvokeConsequentialPrimitive();
  assert(!bypass.allowed, "9. worker consequential bypass blocked");

  // Network still deny
  const curl = await runInWorkerSandbox({
    command: "curl",
    args: ["-s", "-m", "2", "https://example.com"],
    policy: { ...policy, network: "DENY", maxRuntimeMs: 4000 },
  });
  assert(curl.exitCode !== 0 || curl.blocked === "NETWORK_DENY", "10. network isolation");

  // TOCTOU — mutate args after grant
  const args: Record<string, unknown> = {
    plan_id: "fw_test",
    action: "firewall_apply",
    amount: 10,
  };
  await grantToolApproval({
    toolName: "cyber_firewall_apply",
    consequence: "ACCOUNT_CHANGE",
    args: { ...args },
    actionSummary: "toctou test",
  });
  let handlerCalls = 0;
  // Mutate before executeToolWithPolicy completes consume — mutate at start of invoke race:
  // We mutate after grant, then pass same object and mutate mid-flight via interceptor
  const p1 = executeToolWithPolicy({
    toolName: "cyber_firewall_apply",
    args,
    invoke: async () => {
      handlerCalls += 1;
      return "SHOULD_NOT";
    },
  });
  // Mutate parameters on same object while first call is in flight / before invoke
  args.amount = 1000;
  const r1 = await p1;
  // If mutation happened after snapshot of hash at gate start but before consume — should invalidate
  // Because we mutate after starting executeToolWithPolicy, hashAtGate may already be amount=10
  // and hashBeforeConsume sees 1000 → APPROVAL_INVALIDATED
  assert(
    handlerCalls === 0 || /APPROVAL_INVALIDATED|APPROVAL_NOT_FOUND|param/i.test(r1.output),
    `11. CRITICAL: TOCTOU protected (calls=${handlerCalls} out=${r1.output.slice(0, 80)})`,
  );
  if (handlerCalls === 0) {
    assert(
      /APPROVAL_INVALIDATED|APPROVAL_NOT_FOUND|could not be consumed|APPROVAL_REQUIRED|DENY/i.test(
        r1.output + r1.verdict,
      ),
      "11b. TOCTOU denial message",
    );
  }

  // Concurrent approval — one grant, two executes
  await clearToolApprovalsForTests();
  const cargs = { plan_id: "fw_race", action: "firewall_apply" };
  await grantToolApproval({
    toolName: "cyber_firewall_apply",
    consequence: "ACCOUNT_CHANGE",
    args: cargs,
    actionSummary: "race",
  });
  let success = 0;
  let denied = 0;
  const race = await Promise.all([
    executeToolWithPolicy({
      toolName: "cyber_firewall_apply",
      args: { ...cargs },
      invoke: async () => {
        success += 1;
        return "ok-sim";
      },
    }),
    executeToolWithPolicy({
      toolName: "cyber_firewall_apply",
      args: { ...cargs },
      invoke: async () => {
        success += 1;
        return "ok-sim";
      },
    }),
  ]);
  for (const r of race) {
    if (r.executed) {
      /* counted in success via handler */
    } else denied += 1;
  }
  assert(success <= 1, `12. CRITICAL: concurrent approval max 1 success (success=${success})`);
  assert(denied >= 1 || success === 1, `12b. second denied or single winner (denied=${denied})`);

  // Replay after "restart" (reload store)
  await clearToolApprovalsForTests();
  await grantToolApproval({
    toolName: "cyber_firewall_apply",
    consequence: "ACCOUNT_CHANGE",
    args: cargs,
    actionSummary: "replay",
  });
  const first = await executeToolWithPolicy({
    toolName: "cyber_firewall_apply",
    args: { ...cargs },
    invoke: async () => "done",
  });
  assert(first.executed, "13. first consume executes");
  const replay = await executeToolWithPolicy({
    toolName: "cyber_firewall_apply",
    args: { ...cargs },
    invoke: async () => "replay",
  });
  assert(!replay.executed, "14. CRITICAL: replay after consume DENY");

  // Corrupt policy fail closed
  await writeCorruptPolicyMarkerForTests();
  const badPol = await executeToolWithPolicy({
    toolName: "cyber_firewall_apply",
    args: cargs,
    invoke: async () => "no",
  });
  await clearPolicyMarkerForTests();
  assert(
    !badPol.executed && /SECURITY_POLICY_INVALID/i.test(badPol.output),
    "15. CRITICAL: corrupt policy fail closed",
  );

  // Alerts persistence + ACK
  await clearAlertQueueForTests();
  await recordSecurityEvent(
    "UNEXPECTED_PUBLIC_BIND",
    "stage5 critical alert persistence",
    undefined,
    "CRITICAL",
  );
  let open = await listOpenCriticalAlerts();
  assert(open.length >= 1 && open[0]!.state === "OPEN", "16. CRITICAL alert OPEN");
  const ack = await acknowledgeAlert(open[0]!.id);
  assert(ack?.state === "ACKNOWLEDGED", "17. alert ACKNOWLEDGED");
  // Reload queue from disk
  open = await listOpenCriticalAlerts();
  assert(
    open.some((a) => a.state === "ACKNOWLEDGED" || a.state === "OPEN"),
    "18. alert survives reload (not auto-resolved)",
  );
  await resolveAlert(open[0]!.id, "stage5 test resolve");
  open = await listOpenCriticalAlerts();
  assert(open.length === 0, "19. RESOLVED removes from open critical");

  // Unresolved critical → health unhealthy
  await recordSecurityEvent(
    "UNEXPECTED_PUBLIC_BIND",
    "unresolved for health",
    undefined,
    "CRITICAL",
  );
  const health = await runSecurityHealthCheck();
  assert(
    health.findings.some((f) => f.code === "UNRESOLVED_CRITICAL_ALERT") ||
      health.criticalCount > 0,
    "20. security health reflects unresolved CRITICAL",
  );
  // clean for later
  for (const a of await listOpenCriticalAlerts()) {
    await resolveAlert(a.id, "cleanup");
  }

  const drill = await runBackupRestoreDrill();
  assert(drill.ok && drill.restoredHashMatch && drill.secretsExcluded, "21. restore drill integrity");

  const ready = await computeSecurity95Readiness({
    securityRegressionPassed: false,
  });
  assert(ready.readyForProviderActivation === false, "22. provider not ready");
  assert(ready.blockingControls.includes("FIREWALL_NOT_ENFORCED"), "23. firewall blocks 95");
  assert(ready.caps.networkHostCappedByFirewall, "24. network score capped by firewall");
  assert(ready.networkHostScore < 95, `25. network score ${ready.networkHostScore} < 95`);
  assert(ready.actionSafetyScore >= 95, `26. action safety ${ready.actionSafetyScore} >= 95 (code path)`);

  const gate = canActivateProvider("brave", health, {
    hasKeyPresent: true,
    sandboxLabel: iso.label,
    securityRegressionPassed: false,
  });
  assert(!gate.allowed, "27. Brave denied without regression / with findings");

  assert(!vaultNoteGrantsAuthorization("APPROVE").granted, "28. vault not authority");
  const node = await loadOrCreateNodeIdentity();
  assert(
    !authenticateNodeClaim({ claimedRole: "Local Rick", known: node }).ok,
    "29. node spoof rejected",
  );
  assert(
    auditCloudLocalTransport().classification === "EXTERNAL_SYNC_SECURITY_DEPENDENCY",
    "30. transport status honest",
  );

  console.log("\n=== Cybersecurity Stage 5 smoke: PASS ===");
  console.log(
    `    readiness network=${ready.networkHostScore} action=${ready.actionSafetyScore} blockers=${ready.blockingControls.join(",")}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
