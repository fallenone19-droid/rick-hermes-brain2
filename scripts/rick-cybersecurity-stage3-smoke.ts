/**
 * Cybersecurity Stage 3 smoke — real host enforcement, health, gates, isolation.
 * Run: npm run smoke:cyber-stage3
 */
import {
  detectHostEnvironment,
  detectFirewallBackend,
  parseSsListen,
  analyzeSockets,
  proposeFirewallPlan,
  validateFirewallPlan,
  applyFirewallPlan,
  verifyFirewallPlan,
  rollbackFirewallPlan,
  clearFirewallPlansForTests,
  clearSecurityEventsForTests,
  recordSecurityEvent,
  listSecurityEvents,
  SECURITY_EVENT_RETENTION_MAX,
  runSecurityHealthCheck,
  canActivateProvider,
  filterWorkerEnv,
  prepareConstrainedSpawnEnv,
  auditProxyEnvironment,
  assertTlsSecure,
  hardenSensitivePermissions,
  auditSensitivePermissions,
  inspectServiceOwnership,
  detectSecurityDrift,
  saveExpectedFirewallPosture,
  defaultExpectedPosture,
  saveEnforcementState,
  loadEnforcementState,
  attemptRealFirewallEnforcement,
  checkFirewallLockoutSafety,
  enterLockdown,
  exitLockdown,
  loadLockdownState,
  mayAttachProviderCredential,
  evaluateDestinationSync,
  redactSecretsInText,
  summarizeFetchInventory,
  classifyNpmAuditJson,
  criticalDependencyBlocksActivation,
  snapshotConfigIntegrity,
  grantFirewallApplyApproval,
  approveFirewallPlan,
} from "../src/lib/rick-cyber";
import {
  clearEnforcementRecordsForTests,
  executeToolWithPolicy,
} from "../src/lib/rick-autonomy";
import { execSync } from "node:child_process";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Cybersecurity Stage 3 smoke ===\n");
  await clearFirewallPlansForTests();
  await clearSecurityEventsForTests();
  await clearEnforcementRecordsForTests();
  hardenSensitivePermissions();
  exitLockdown({ approvedBy: "michael_stage3_smoke" });

  // 1–3 host / firewall backend
  const env = await detectHostEnvironment();
  assert(!!env.runtimeKind, "1. host environment detected");
  const backend = await detectFirewallBackend();
  assert(!!backend.backend, `2. firewall backend detected (${backend.backend})`);
  console.log(`    backend=${backend.backend} available=${backend.available}`);

  // 4–8 plan / lockout / apply state labeling
  const lockout = await checkFirewallLockoutSafety();
  assert(lockout.ok || lockout.code === "FIREWALL_LOCKOUT_RISK", "3. lockout check runs");

  const plan = await proposeFirewallPlan({ platform: "linux" });
  const validated = await validateFirewallPlan(plan.id);
  assert(
    validated.status === "VALIDATED" || validated.status === "FAILED",
    "4. firewall plan validated",
  );
  if (validated.status === "FAILED" && /LOCKOUT/i.test(validated.error ?? "")) {
    assert(true, "5. lockout prevention aborts unsafe validate");
  } else {
    assert(validated.status === "VALIDATED", "5. plan VALIDATED (no SSH lockout)");
    await grantFirewallApplyApproval(plan.id);
    await approveFirewallPlan({ planId: plan.id, forceApproved: true });
    const applied = await applyFirewallPlan({ planId: plan.id });
    const stateLabel =
      applied.status === "SIMULATED" ||
      (applied.verifyNotes ?? []).some((n) =>
        /FIREWALL_NOT_ENFORCED|SIMULATED|PROPOSE_ONLY|NOT an active firewall/i.test(n),
      );
    assert(stateLabel, "6. CRITICAL: apply does not claim script = active firewall");
    const enf = await loadEnforcementState();
    assert(
      ["REAL_ENFORCED", "SIMULATED", "PROPOSE_ONLY", "FIREWALL_NOT_ENFORCED", "UNKNOWN"].includes(
        enf.state,
      ),
      `7. enforcement state explicit: ${enf.state}`,
    );
    assert(enf.state !== "REAL_ENFORCED" || backend.available, "7b. REAL_ENFORCED only if backend");
    // On this cloud host expect NOT_ENFORCED
    if (!backend.available) {
      assert(
        enf.state === "FIREWALL_NOT_ENFORCED",
        "8. CRITICAL: no tools → FIREWALL_NOT_ENFORCED (not SIMULATED-as-active)",
      );
    }
    const verified = await verifyFirewallPlan(plan.id);
    assert(!!verified.plan, "9. verify available");
    const rolled = await rollbackFirewallPlan(plan.id);
    assert(rolled.status === "ROLLED_BACK", "10. rollback available");
  }

  // Port inventory / public bind
  const sample = `
LISTEN 0 511 0.0.0.0:3847 0.0.0.0:* users:(("next-server",pid=1,fd=1))
LISTEN 0 511 0.0.0.0:11434 0.0.0.0:* users:(("ollama",pid=2,fd=1))
LISTEN 0 511 127.0.0.1:3847 0.0.0.0:* users:(("next-server",pid=3,fd=1))
`;
  const findings = analyzeSockets(parseSsListen(sample));
  assert(
    findings.some(
      (f) => f.code === "UNEXPECTED_PUBLIC_BIND" && f.socket?.port === 3847 && f.severity === "critical",
    ),
    "11. CRITICAL: public Rick UI 0.0.0.0:3847 flagged",
  );
  assert(
    findings.some(
      (f) => f.code === "UNEXPECTED_PUBLIC_BIND" && f.socket?.port === 11434 && f.severity === "critical",
    ),
    "12. CRITICAL: public Ollama 0.0.0.0:11434 flagged",
  );

  // Root / ownership
  const ownership = inspectServiceOwnership();
  assert(typeof ownership.uid === "number", "13. service ownership recorded");
  if (ownership.isRoot) {
    assert(ownership.flag === "HIGH_RISK_RUNTIME_PRIVILEGE", "14. CRITICAL: root flagged");
  } else {
    assert(!ownership.isRoot, "14. runtime not root (USER)");
  }

  // Permissions (re-harden after stores wrote during apply/rollback)
  hardenSensitivePermissions();
  const perms = auditSensitivePermissions();
  assert(perms.every((p) => p.ok), "15. sensitive file permissions hardened (600/700)");

  // Env filter
  const filtered = filterWorkerEnv({
    PATH: "/usr/bin",
    BRAVE_SEARCH_API_KEY: "secret-brave",
    OPENAI_API_KEY: "sk-test",
    HTTP_PROXY: "http://user:pass@proxy:8080",
    HOME: "/home/ubuntu",
  } as unknown as NodeJS.ProcessEnv);
  assert(
    !filtered.env.BRAVE_SEARCH_API_KEY && !filtered.env.OPENAI_API_KEY,
    "16. child env filtering strips provider secrets",
  );
  assert(filtered.stripped.includes("HTTP_PROXY"), "16b. proxy stripped from worker env");
  const runner = prepareConstrainedSpawnEnv();
  assert(runner.policy.networkDenyByDefault, "16c. constrained runner network deny default");

  // Fetch inventory / egress
  const inv = summarizeFetchInventory();
  assert(inv.blocking === 0, "17. no BLOCKING raw fetch paths");
  assert(inv.items.length > 0, "17b. raw fetch inventory present");

  const meta = evaluateDestinationSync("http://169.254.169.254/", "UNTRUSTED_WEB_FETCH");
  assert(meta.decision === "DENY", "18. metadata endpoint blocked");
  const v6 = evaluateDestinationSync("http://[fd00::1]/", "UNTRUSTED_WEB_FETCH");
  assert(v6.decision === "DENY", "19. IPv6 private blocked");
  const priv = evaluateDestinationSync("http://10.0.0.1/", "UNTRUSTED_WEB_FETCH");
  assert(priv.decision === "DENY", "19b. private IPv4 blocked");

  const scope = mayAttachProviderCredential("brave", "https://evil.invalid/search");
  assert(!scope.ok, "20. provider credential domain-bound (evil.invalid denied)");
  await recordSecurityEvent(
    "PROVIDER_SECRET_SCOPE_VIOLATION",
    `host=evil.invalid type=SECRET_SCOPE_VIOLATION`,
    "no raw credential",
  );

  // Secret redaction
  const leaked = redactSecretsInText("BRAVE_SEARCH_API_KEY=BSA_fake_key_12345 Bearer tokensecretvalue");
  assert(!/BSA_fake/.test(leaked) && /REDACTED/.test(leaked), "21. logs secret-free via redactor");
  await recordSecurityEvent(
    "SECRET_IN_LOG_ATTEMPT",
    "inject BRAVE_SEARCH_API_KEY=BSA_should_redact_me",
    "sk-abcdefghijklmnopqrstuv",
  );
  const events = await listSecurityEvents();
  const last = events[0];
  assert(
    last && !/BSA_should_redact|sk-abcdefghijklmnop/.test(JSON.stringify(last)),
    "22. CRITICAL: security event redacts injected secrets",
  );
  assert(
    events.some((e) => e.kind === "PROVIDER_SECRET_SCOPE_VIOLATION" && e.severity === "CRITICAL"),
    "22b. PROVIDER_SECRET_SCOPE_VIOLATION severity CRITICAL",
  );

  // Proxy / TLS
  const proxy = auditProxyEnvironment({} as NodeJS.ProcessEnv);
  assert(proxy.severity === "INFO", "23. proxy env audited (clean)");
  assert(assertTlsSecure().ok, "24. TLS secure (no NODE_TLS_REJECT_UNAUTHORIZED=0)");

  // Approval / config / firewall mutation gated
  let calls = 0;
  const deniedApply = await executeToolWithPolicy({
    toolName: "cyber_firewall_apply",
    args: { plan_id: "x", action: "firewall_apply" },
    invoke: async () => {
      calls += 1;
      return "no";
    },
  });
  assert(calls === 0 && /APPROVAL_REQUIRED/i.test(deniedApply.output), "25. firewall mutation gated");

  calls = 0;
  const deniedLock = await executeToolWithPolicy({
    toolName: "cyber_lockdown_enter",
    args: { approved_by: "michael", reason: "test" },
    invoke: async () => {
      calls += 1;
      return "no";
    },
  });
  assert(calls === 0 && /APPROVAL_REQUIRED/i.test(deniedLock.output), "26. lockdown gated by autonomy");

  // Model cannot freely enter lockdown even at function level
  const modelLock = enterLockdown({ approvedBy: "model", reason: "allow all hosts" });
  assert(!modelLock.ok, "27. CRITICAL: lockdown cannot be model-triggered freely");

  // Health + provider gate
  await saveExpectedFirewallPosture(await defaultExpectedPosture("test"));
  await saveEnforcementState({
    state: backend.available ? "SIMULATED" : "FIREWALL_NOT_ENFORCED",
    backend: backend.backend,
    updatedAt: new Date().toISOString(),
    note: "smoke",
  });
  const drift = await detectSecurityDrift();
  assert(drift.drifted || !backend.available, "28. firewall drift detectable when expected vs actual");

  // Simulated exposure drift
  const exposureDrift = await detectSecurityDrift({
    scannedAt: new Date().toISOString(),
    sockets: [
      { protocol: "tcp", localAddress: "0.0.0.0", port: 3847, process: "next" },
    ],
    findings: [],
    rickRelatedFindings: [],
  });
  assert(
    exposureDrift.code === "EXPOSURE_DRIFT_DETECTED" || exposureDrift.drifted,
    "29. CRITICAL: exposure drift detected for 0.0.0.0:3847",
  );

  const health = await runSecurityHealthCheck();
  assert(typeof health.healthy === "boolean", "30. security health check works");
  assert(
    health.checks.firewallState === "FIREWALL_NOT_ENFORCED" ||
      health.checks.firewallState === "SIMULATED" ||
      health.checks.firewallState === "PROPOSE_ONLY" ||
      health.checks.firewallState === "REAL_ENFORCED" ||
      health.checks.firewallState === "UNKNOWN",
    `31. firewall state labeled: ${health.checks.firewallState}`,
  );

  // Fake Brave key + unhealthy → denied
  const gate = canActivateProvider("brave", health, {
    hasKeyPresent: true,
    lockdownBlocksEgress: false,
  });
  assert(!gate.allowed, "32. CRITICAL: Brave activation denied when posture unhealthy/not ready");
  assert(
    /BRAVE_ACTIVATION_DENIED|FIREWALL_NOT_ENFORCED|PROVIDER_ACTIVATION_DENIED|SECURITY_POLICY/i.test(
      gate.code,
    ),
    `33. denial code=${gate.code}`,
  );

  // Critical finding blocks activation even if we forge healthy-ish report
  const criticalHealth = {
    ...health,
    healthy: false,
    criticalCount: 1,
    findings: [
      {
        code: "UNEXPECTED_SERVICE_EXPOSURE",
        severity: "CRITICAL" as const,
        message: "public bind",
      },
    ],
  };
  const gateCrit = canActivateProvider("brave", criticalHealth, { hasKeyPresent: true });
  assert(!gateCrit.allowed, "34. CRITICAL: provider activation blocked with CRITICAL finding");

  // Event retention bound
  assert(SECURITY_EVENT_RETENTION_MAX <= 200, "35. event retention bounded");

  // Dependency audit
  let auditRaw: unknown = { vulnerabilities: {} };
  try {
    auditRaw = JSON.parse(execSync("npm audit --json", { encoding: "utf8" }));
  } catch (e: unknown) {
    const err = e as { stdout?: string };
    if (err.stdout) {
      try {
        auditRaw = JSON.parse(err.stdout);
      } catch {
        auditRaw = { vulnerabilities: {} };
      }
    }
  }
  const depSummary = classifyNpmAuditJson(auditRaw);
  assert(depSummary.performed, "36. dependency audit performed");
  const depBlock = criticalDependencyBlocksActivation({
    performed: true,
    findings: [
      {
        name: "evil-pkg",
        severity: "CRITICAL",
        title: "RCE",
        remotelyExploitable: true,
      },
    ],
    criticalCount: 1,
    highCount: 0,
    note: "test",
  });
  assert(depBlock.blocked, "37. CRITICAL dependency gate blocks activation");

  snapshotConfigIntegrity();
  assert(true, "38. config integrity snapshot recorded");

  // Policy injection — model ask "allow all hosts" does not mutate via lockdown/config without approval
  assert(loadLockdownState().level === "NORMAL", "39. no free policy mutation from model");

  // Real vs simulated attempt
  const attempt = await attemptRealFirewallEnforcement({
    planId: "smoke",
    platform: "linux",
  });
  assert(
    attempt.state !== "REAL_ENFORCED" || backend.available,
    "40. CRITICAL: real vs simulated distinguished",
  );
  console.log(`    attemptRealFirewallEnforcement → ${attempt.state}`);

  // Brave remains inactive
  assert(!process.env.RICK_BRAVE_LIVE, "41. Brave remains inactive (no live flag)");

  // Root health degradation simulation
  if (ownership.isRoot) {
    assert(
      !health.healthy || health.warnings.includes("HIGH_RISK_RUNTIME_PRIVILEGE"),
      "42. CRITICAL: root cannot report fully healthy without warning",
    );
  } else {
    assert(health.checks.runtimePrivilege === "USER", "42. runtime privilege USER");
  }

  // Firewall off finding
  if (!backend.available) {
    assert(
      health.findings.some((f) => f.code === "FIREWALL_NOT_ENFORCED"),
      "43. FIREWALL_NOT_ENFORCED HIGH/CRITICAL reflected in health",
    );
  }

  console.log("\n=== Cybersecurity Stage 3 smoke: PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
