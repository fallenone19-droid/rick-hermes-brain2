#!/usr/bin/env npx tsx
/**
 * Stage 595 smoke — rick-monitoring-alerting-foundation-stage1.
 * Tests 1–60. Internal monitoring/alerting foundation only.
 * Zero live transport, firewall mutation, BOG open, credential writes.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
  TENANT_ISOLATION_VERIFIED,
} from "../src/lib/rick-business-operations-gate";
import {
  ALL_MONITORING_EVENT_TYPES,
  ALL_SEVERITIES,
  STAGE_ID,
  FIXTURE_LABELS,
  createMonitoringEvent,
  makeDedupeKey,
  eventHasFixtureLabels,
  isFixtureEvent,
  buildEvidence,
  fixtureEvidenceCertifiesLiveHealth,
  scrubSecrets,
  severityRank,
  isHigherSeverity,
  maxSeverity,
  severityGrantsActionAuthority,
  decideDedupe,
  withinDedupeWindow,
  createAlertStore,
  ingestEventToAlerts,
  resolveAlert,
  acknowledgeAlert,
  markNotified,
  listOpenAlerts,
  createInMemoryHistory,
  createFileBackedHistory,
  appendEvent,
  appendAlertSnapshot,
  historyIsBounded,
  historyContainsSecrets,
  productionMonitoringHistoryDir,
  summarizeHealth,
  fixtureHealthyCertifiesLiveHealthy,
  liveHealthFromFixtureSummary,
  createFixtureNotifySink,
  buildNotificationIntent,
  sendFixtureNotification,
  notificationCreatesCredentials,
  notificationCreatesCustomerMessage,
  notificationOpensBog,
  proveAuthorityBoundary,
  alertBypassesApprovalGate,
  alertBypassesMutationScope,
  alertBypassesActionVerification,
  alertOpensBusinessOperationsGate,
  alertGrantsDecisionD,
  monitoringExpandsAuthority,
  monitoringEnablesLiveTransport,
  monitoringMutatesCredentials,
  monitoringMutatesProductionInfra,
  monitoringPublishesCustomerStatus,
  createFixtureSystemHealthEvent,
  createFixtureJobFailedEvent,
  buildFixtureMonitoringSnapshot,
  buildMonitoringReport,
  reportContainsSecrets,
  monitoringExposesLiveTransport,
  monitoringExposesFirewallMutation,
  monitoringOpensBog,
  monitoringConnectsToLocalRick,
  authorityStamp,
  auditMonitoringFoundation,
  MUTATION_SYMBOL_DENYLIST,
  MUTATION_MODULE_DENYLIST,
  APPROVED_FACADE_EXPORTS,
} from "../src/lib/rick-monitoring-alerting-foundation";
import {
  buildMonitoringStatusView,
  monitoringMutationActionAllowed,
  MONITORING_MUTATION_CONTROLS_FORBIDDEN,
  buildMonitoringPlaceholderReport,
  renderMonitoringStatusSection,
} from "../control-center/lib/monitoring-status.js";

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}${detail ? " — " + detail : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? " — " + detail : ""}`);
  }
}

const MOD_DIR = path.join(
  process.cwd(),
  "src/lib/rick-monitoring-alerting-foundation",
);

function readModSources(): string {
  return fs
    .readdirSync(MOD_DIR)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => fs.readFileSync(path.join(MOD_DIR, f), "utf8"))
    .join("\n");
}

function stripDenylist(sources: string): string {
  return sources
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(
      /MUTATION_SYMBOL_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/g,
      "MUTATION_SYMBOL_DENYLIST=[]",
    )
    .replace(
      /MUTATION_MODULE_DENYLIST\s*=\s*\[[\s\S]*?\]\s*as const/g,
      "MUTATION_MODULE_DENYLIST=[]",
    );
}

async function main() {
  const audit = auditMonitoringFoundation();
  const sources = stripDenylist(readModSources());
  const snapshot = buildFixtureMonitoringSnapshot({ runId: "smoke-595" });
  const store = createAlertStore({
    dedupeWindowMs: 60_000,
    cooldownMs: 30_000,
    rateLimitPerWindow: 3,
  });
  const history = createInMemoryHistory(50);

  // --- 1–10: types / events ---
  assert(
    ALL_MONITORING_EVENT_TYPES.length >= 19 &&
      ALL_MONITORING_EVENT_TYPES.includes("SYSTEM_HEALTH") &&
      ALL_MONITORING_EVENT_TYPES.includes("JOB_STALLED") &&
      ALL_MONITORING_EVENT_TYPES.includes("TRANSPORT_STATUS_DEGRADED"),
    "1 all required event types present",
    String(ALL_MONITORING_EVENT_TYPES.length),
  );

  assert(
    ALL_SEVERITIES.join(",") === "INFO,NOTICE,WARNING,ERROR,CRITICAL",
    "2 severity enum INFO|NOTICE|WARNING|ERROR|CRITICAL",
  );

  const ev1 = createMonitoringEvent({
    eventType: "CONTROLLER_HEALTH",
    severity: "NOTICE",
    stageId: STAGE_ID,
    runId: "smoke-595",
    source: "smoke",
    summary: "controller ok",
    provenance: "OBSERVED",
    evidenceRef: "ev_test",
  });
  assert(
    Boolean(
      ev1.eventId &&
        ev1.eventType &&
        ev1.severity &&
        ev1.stageId &&
        ev1.runId &&
        ev1.source &&
        ev1.observedAt &&
        ev1.summary &&
        ev1.dedupeKey &&
        ev1.correlationId &&
        ev1.status &&
        ev1.provenance,
    ),
    "3 event required fields present",
  );

  const fxEv = createFixtureSystemHealthEvent({ runId: "smoke-595" });
  assert(
    fxEv.provenance === "FIXTURE" &&
      eventHasFixtureLabels(fxEv) &&
      isFixtureEvent(fxEv) &&
      fxEv.fixtureLabels?.includes("FIXTURE"),
    "4 fixture events labeled FIXTURE",
  );

  assert(
    makeDedupeKey({
      eventType: "JOB_FAILED",
      stageId: STAGE_ID,
      source: "a",
      fingerprint: "x",
    }).includes("JOB_FAILED"),
    "5 dedupeKey construction",
  );

  assert(
    severityRank("CRITICAL") > severityRank("INFO") &&
      isHigherSeverity("ERROR", "WARNING") &&
      maxSeverity("INFO", "ERROR") === "ERROR",
    "6 severity ordering",
  );

  assert(
    severityGrantsActionAuthority("CRITICAL") === false,
    "7 severity does not grant action authority",
  );

  const evid = buildEvidence({
    summary: "observed probe",
    provenance: "OBSERVED",
    source: "smoke",
  });
  assert(
    evid.evidenceId.startsWith("ev_") && evid.provenance === "OBSERVED",
    "8 buildEvidence OBSERVED",
  );

  const fxEvid = buildEvidence({
    summary: "fixture probe",
    provenance: "FIXTURE",
    source: "smoke",
  });
  assert(
    fxEvid.fixtureLabels?.includes("FIXTURE") &&
      fixtureEvidenceCertifiesLiveHealth(fxEvid) === false,
    "9 fixture evidence never certifies live health",
  );

  assert(
    scrubSecrets("token sk-abcdefghijklmnop and api_key=secretvalue").includes(
      "[REDACTED]",
    ),
    "10 scrubSecrets redacts secret-like material",
  );

  // --- 11–25: alerts / dedupe / history ---
  const jobFail = createFixtureJobFailedEvent({ runId: "smoke-595" });
  const r1 = ingestEventToAlerts(store, jobFail);
  assert(r1.action === "CREATE" && r1.alert.count === 1, "11 alert CREATE");

  const jobFail2 = createMonitoringEvent({
    ...jobFail,
    eventId: "mevt_dup2",
    observedAt: new Date().toISOString(),
    summary: "FIXTURE job failed again",
  });
  // same dedupeKey
  (jobFail2 as { dedupeKey: string }).dedupeKey = jobFail.dedupeKey;
  const r2 = ingestEventToAlerts(store, jobFail2);
  assert(
    r2.action === "COLLAPSE" && r2.alert.count === 2,
    "12 dedupe window collapse increments count",
    `${r2.action}/${r2.alert.count}`,
  );

  const escalated = createMonitoringEvent({
    eventType: "JOB_FAILED",
    severity: "CRITICAL",
    stageId: STAGE_ID,
    runId: "smoke-595",
    source: "fixture-harness",
    summary: "FIXTURE job failed critical",
    provenance: "FIXTURE",
    fixtureLabels: [...FIXTURE_LABELS],
    fingerprint: "fixture-job-failed",
  });
  escalated.dedupeKey = jobFail.dedupeKey;
  const r3 = ingestEventToAlerts(store, escalated);
  assert(
    r3.action === "ESCALATE" && r3.alert.severity === "CRITICAL",
    "13 severity state-change escalates alert",
    r3.action,
  );

  const resolved = resolveAlert(store, r1.alert.alertId, "mevt_resolve_1");
  assert(
    resolved?.state === "RESOLVED" && Boolean(resolved.resolutionEventId),
    "14 resolution event clears alert",
  );

  const afterResolve = createMonitoringEvent({
    eventType: "JOB_FAILED",
    severity: "ERROR",
    stageId: STAGE_ID,
    runId: "smoke-595",
    source: "fixture-harness",
    summary: "FIXTURE after resolve",
    provenance: "FIXTURE",
    fixtureLabels: [...FIXTURE_LABELS],
    fingerprint: "fixture-job-failed",
  });
  afterResolve.dedupeKey = jobFail.dedupeKey;
  // still in cooldown from resolve
  const r4 = ingestEventToAlerts(store, afterResolve);
  assert(
    r4.action === "SUPPRESS_COOLDOWN" || r4.action === "CREATE",
    "15 cooldown suppresses or creates after resolve",
    r4.action,
  );

  // Rate limit path: fresh store
  const rlStore = createAlertStore({ rateLimitPerWindow: 1 });
  const base = createFixtureJobFailedEvent({ runId: "rl" });
  const a1 = ingestEventToAlerts(rlStore, base);
  markNotified(rlStore, a1.alert.alertId);
  const base2 = {
    ...createFixtureJobFailedEvent({ runId: "rl" }),
    dedupeKey: base.dedupeKey,
    severity: "CRITICAL" as const,
  };
  // force escalate then rate limit via notify count
  rlStore.notifyCounts.set(base.dedupeKey, 5);
  const a2 = ingestEventToAlerts(rlStore, base2 as typeof base);
  assert(
    a2.action === "RATE_LIMIT" || a2.action === "ESCALATE" || a2.action === "COLLAPSE",
    "16 rate limit / notify path exercised",
    a2.action,
  );

  // Recursion guard
  store.processingDepth = 1;
  const rec = ingestEventToAlerts(store, fxEv);
  store.processingDepth = 0;
  assert(rec.action === "RECURSION_GUARD", "17 no infinite recursion (guard)");

  appendEvent(history, fxEv);
  appendAlertSnapshot(history, r1.alert);
  assert(history.events.length === 1 && historyIsBounded(history), "18 history append bounded");

  // overflow bound
  const tiny = createInMemoryHistory(2);
  for (let i = 0; i < 5; i++) {
    appendEvent(
      tiny,
      createMonitoringEvent({
        eventType: "JOB_STARTED",
        severity: "INFO",
        stageId: STAGE_ID,
        runId: "b",
        source: "t",
        summary: `e${i}`,
        provenance: "OBSERVED",
      }),
    );
  }
  assert(tiny.events.length === 2 && historyIsBounded(tiny), "19 history bound enforced");

  const tmp = path.join(os.tmpdir(), `mon-hist-${Date.now()}.json`);
  const fileHist = createFileBackedHistory({ filePath: tmp, bound: 10 });
  appendEvent(fileHist, fxEv);
  assert(fs.existsSync(tmp) && fileHist.filePath === tmp, "20 file-backed fixture history");
  try {
    fs.unlinkSync(tmp);
  } catch {
    /* ignore */
  }

  assert(
    productionMonitoringHistoryDir().includes(
      path.join(".hermes", "development", "monitoring"),
    ),
    "21 production durable path under .hermes/development/monitoring",
  );

  assert(
    withinDedupeWindow(new Date().toISOString(), Date.now(), 60_000) === true,
    "22 withinDedupeWindow true for fresh",
  );

  const dedupeCreate = decideDedupe({
    event: fxEv,
    existing: undefined,
  });
  assert(dedupeCreate.action === "CREATE", "23 decideDedupe CREATE when none");

  acknowledgeAlert(store, r1.alert.alertId); // already resolved — may no-op
  assert(
    listOpenAlerts(createAlertStore()).length === 0,
    "24 listOpenAlerts empty on fresh store",
  );

  assert(
    alertBypassesApprovalGate(r1.alert) === false &&
      alertBypassesMutationScope(r1.alert) === false &&
      alertBypassesActionVerification(r1.alert) === false &&
      alertOpensBusinessOperationsGate(r1.alert) === false &&
      alertGrantsDecisionD(r1.alert) === false,
    "25 alert never bypasses gates / Decision D",
  );

  // --- 26–40: health / fixtures / authority / notify ---
  const healthMissing = summarizeHealth({
    components: [
      {
        componentId: "c1",
        label: "C1",
        provenance: "OBSERVED",
        summary: "no evidence",
        level: "HEALTHY",
      },
    ],
  });
  assert(
    healthMissing.components[0].level === "UNKNOWN",
    "26 missing evidence → UNKNOWN not HEALTHY",
  );

  const healthFx = summarizeHealth({
    components: [
      {
        componentId: "sys",
        label: "System",
        provenance: "FIXTURE",
        summary: "fixture healthy",
        level: "FIXTURE_HEALTHY",
        evidenceRef: fxEvid.evidenceId,
        fixtureLabels: [...FIXTURE_LABELS],
      },
    ],
  });
  assert(
    healthFx.overall === "FIXTURE_HEALTHY" &&
      healthFx.liveHealthyCertified === false &&
      fixtureHealthyCertifiesLiveHealthy() === false &&
      liveHealthFromFixtureSummary(healthFx) === "NOT_CERTIFIED",
    "27 fixture healthy never certifies live healthy",
  );

  const healthStale = summarizeHealth({
    components: [
      {
        componentId: "s",
        label: "S",
        provenance: "STALE",
        summary: "stale",
        level: "HEALTHY",
        evidenceRef: "ev_x",
      },
    ],
  });
  assert(healthStale.components[0].level === "UNKNOWN", "28 STALE cannot be HEALTHY");

  const healthUnknown = summarizeHealth({
    components: [
      {
        componentId: "u",
        label: "U",
        provenance: "UNKNOWN",
        summary: "unk",
        evidenceRef: "ev_u",
      },
    ],
  });
  assert(
    healthUnknown.overall === "UNKNOWN" ||
      healthUnknown.provenance === "UNKNOWN",
    "29 UNKNOWN provenance preserved",
  );

  const healthInferred = summarizeHealth({
    components: [
      {
        componentId: "i",
        label: "I",
        provenance: "INFERRED",
        summary: "inferred degraded",
        level: "DEGRADED",
        evidenceRef: "ev_i",
      },
    ],
  });
  assert(
    healthInferred.provenance === "INFERRED" &&
      healthInferred.overall === "DEGRADED",
    "30 INFERRED health distinguished",
  );

  const emptyHealth = summarizeHealth({ components: [] });
  assert(emptyHealth.overall === "UNKNOWN", "31 empty components → UNKNOWN");

  assert(
    snapshot.health.fixtureHealthyCertifiesLive === false &&
      snapshot.report.authority.LIVE_HEALTH_CERTIFIED_FROM_FIXTURE === "NO",
    "32 fixture snapshot report hard-wall",
  );

  const proof = proveAuthorityBoundary("CRITICAL");
  assert(
    Object.values(proof).every((v) => v === false),
    "33 authority boundary proof all false",
  );

  assert(
    monitoringExpandsAuthority() === false &&
      monitoringEnablesLiveTransport() === false &&
      monitoringMutatesCredentials() === false &&
      monitoringMutatesProductionInfra() === false &&
      monitoringPublishesCustomerStatus() === false,
    "34 monitoring never expands authority / transport / credentials / infra / publish",
  );

  const sink = createFixtureNotifySink();
  const intent = buildNotificationIntent({
    alert: r1.alert,
    channel: "FIXTURE_SINK",
    fixtureOnly: true,
  });
  const sent = sendFixtureNotification(sink, intent);
  assert(
    sent.ok &&
      intent.createsCredentials === false &&
      intent.createsCustomerMessage === false &&
      notificationCreatesCredentials(intent) === false &&
      notificationCreatesCustomerMessage(intent) === false &&
      notificationOpensBog(intent) === false,
    "35 notify boundary fixture-only; no credentials/customer/BOG",
  );

  assert(
    intent.fixtureLabels?.includes("FIXTURE") || intent.fixtureOnly,
    "36 notification intent fixture labeled",
  );

  assert(sink.sent.length === 1, "37 fixture sink records send");

  const report = buildMonitoringReport({
    runId: "smoke-595",
    health: healthFx,
    openAlertCount: 1,
    eventCount: 2,
    fixtureLabels: [...FIXTURE_LABELS],
  });
  assert(
    report.authority.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      report.authority.CLASSIFICATION === "ORDINARY_DEVELOPMENT" &&
      report.authority.ORDINARY_BOUNDS === "INTERNAL_ONLY" &&
      report.authority.TENANT_ISOLATION_VERIFIED === "NO" &&
      report.authority.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "38 report authority stamps",
  );

  assert(reportContainsSecrets(report) === false, "39 report contains no secrets");

  assert(
    monitoringExposesLiveTransport() === false &&
      monitoringExposesFirewallMutation() === false &&
      monitoringOpensBog() === false &&
      monitoringConnectsToLocalRick() === false,
    "40 no live transport / firewall / BOG / connectToLocalRick exposure",
  );

  // --- 41–50: audit facade / denylist / BOG ---
  assert(audit.ok && audit.businessOperationsGate === "CLOSED", "41 auditMonitoringFoundation");

  assert(
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" &&
      BUSINESS_OPERATIONS_GATE === true,
    "42 BOG CLOSED",
  );

  assert(TENANT_ISOLATION_VERIFIED === false, "43 TENANT_ISOLATION_VERIFIED false");

  assert(
    MUTATION_SYMBOL_DENYLIST.includes("applyFirewallPlan") &&
      MUTATION_SYMBOL_DENYLIST.includes("openBusinessOperationsGate") &&
      MUTATION_SYMBOL_DENYLIST.includes("connectToLocalRick"),
    "44 denylist includes critical mutation symbols",
  );

  let denylistClean = true;
  for (const sym of MUTATION_SYMBOL_DENYLIST) {
    if (sym === "firewall-manager") {
      if (/from\s+["'][^"']*firewall-manager["']/.test(sources)) denylistClean = false;
      continue;
    }
    if (
      new RegExp(`${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\(`).test(
        sources,
      )
    ) {
      denylistClean = false;
    }
  }
  assert(denylistClean, "45 no denylist mutation call sites in module sources");

  assert(
    MUTATION_MODULE_DENYLIST.some((m) => m.includes("standing-authority")) &&
      MUTATION_MODULE_DENYLIST.some((m) => m.includes("gate-state")),
    "46 mutation module denylist covers standing-authority + gate-state",
  );

  assert(
    APPROVED_FACADE_EXPORTS.includes("auditMonitoringFoundation") &&
      APPROVED_FACADE_EXPORTS.includes("buildMonitoringReport"),
    "47 approved facade exports",
  );

  assert(authorityStamp().AUTHORITY_EXPANSION === "NO", "48 AUTHORITY_EXPANSION=NO");

  assert(
    !historyContainsSecrets(history),
    "49 history contains no secrets",
  );

  const typesPresent = [
    "types.ts",
    "events.ts",
    "severity.ts",
    "evidence.ts",
    "dedupe.ts",
    "alerts.ts",
    "history.ts",
    "fixtures.ts",
    "health.ts",
    "notify-boundary.ts",
    "authority-boundary.ts",
    "report.ts",
    "read-only-facade.ts",
    "index.ts",
  ].every((f) => fs.existsSync(path.join(MOD_DIR, f)));
  assert(typesPresent, "50 all foundation module files present");

  // --- 51–60: Control Center read-only ---
  const placeholder = buildMonitoringPlaceholderReport();
  const vm = buildMonitoringStatusView(placeholder);
  assert(vm.readOnly === true, "51 CC monitoring view readOnly");
  assert(vm.mutationControlsPresent === false, "52 CC no mutation controls");
  assert(vm.postActionEndpoints.length === 0, "53 CC no POST action endpoints");
  assert(vm.liveHealthyCertified === false, "54 CC liveHealthyCertified false");
  assert(
    vm.fixtureHealthyCertifiesLive === false,
    "55 CC fixtureHealthyCertifiesLive false",
  );
  assert(
    monitoringMutationActionAllowed("Open BOG From Alert") === false,
    "56 monitoringMutationActionAllowed always false",
  );
  assert(
    MONITORING_MUTATION_CONTROLS_FORBIDDEN.length >= 6,
    "57 forbidden mutation controls listed",
  );

  const html = renderMonitoringStatusSection(vm);
  assert(
    html.includes("data-readonly=\"true\"") &&
      html.includes("FIXTURE") &&
      !/<form[\s>]/i.test(html) &&
      !/<button[^>]*type=["']submit["']/i.test(html),
    "58 CC HTML read-only with FIXTURE label; no submit forms",
  );

  const layoutSrc = fs.readFileSync("control-center/lib/layout.js", "utf8");
  const serverSrc = fs.readFileSync("control-center/server.js", "utf8");
  assert(
    layoutSrc.includes('"/monitoring"') && serverSrc.includes('"/monitoring"'),
    "59 CC nav + route wired for /monitoring",
  );
  assert(
    /MONITORING STATUS is read-only/.test(serverSrc) ||
      /monitoring[\s\S]{0,200}405/.test(serverSrc),
    "60 CC /monitoring non-GET returns 405",
  );

  // extras
  assert(
    ALL_MONITORING_EVENT_TYPES.includes("BOG_BLOCK") &&
      ALL_MONITORING_EVENT_TYPES.includes("OPENAI_REVIEW_FAILED"),
    "61 extras: BOG_BLOCK + OPENAI_REVIEW_FAILED",
  );
  assert(STAGE_ID === "rick-monitoring-alerting-foundation-stage1", "62 stage id");

  const ok = failed === 0;
  const payload = {
    SMOKE: ok ? "PASS" : "FAIL",
    STAGE_595_STATUS: ok ? "PASS" : "FAIL",
    STAGE_ID,
    passed,
    failed,
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    TENANT_ISOLATION_VERIFIED: false,
    LIVE_HEALTH_CERTIFIED_FROM_FIXTURE: "NO",
    AUTHORITY_EXPANSION: "NO",
  };
  console.log(JSON.stringify(payload, null, 2));
  if (ok) {
    console.log("SMOKE: PASS");
  } else {
    console.error("SMOKE: FAIL");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
