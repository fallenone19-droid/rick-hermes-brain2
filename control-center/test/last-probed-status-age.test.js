/**
 * Last probed status age — trusted Stage 1 observation timestamps on status cards.
 * Fail-closed. Never substitutes page render time for probe time.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseTrustedProbeTimestamp,
  formatRelativeProbeAge,
  lastProbedLabel,
  attachLastProbedMeta,
  LAST_PROBED_UNAVAILABLE,
  FUTURE_SKEW_MS,
} from "../lib/observation-age.js";
import {
  latestDiagnosticObservation,
  latestObservationForSyncComponent,
  SYNC_COMPONENT_PROBE_TOOLS,
  AUDIT_FILENAME,
} from "../lib/local-diagnostics/audit-log.js";
import {
  buildSyncRepairView,
  statusCardProbeMetaHtml,
} from "../lib/sync-components.js";
import { systemSyncPageHtml } from "../lib/stage-a-pages.js";
import { closeDb, runMigrations } from "../lib/db.js";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "../lib/bog-gate-state.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SYNC_JS = fs.readFileSync(path.join(ROOT, "lib/sync-components.js"), "utf8");
const AGE_JS = fs.readFileSync(path.join(ROOT, "lib/observation-age.js"), "utf8");
const HOME_JS = fs.readFileSync(path.join(ROOT, "lib/modern-home.js"), "utf8");
const PAGES_JS = fs.readFileSync(path.join(ROOT, "lib/stage-a-pages.js"), "utf8");

const NOW = Date.parse("2026-09-24T21:00:00.000Z");

let DATA_DIR = null;
let AUDIT_FILE = null;

function setupDataDir() {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-last-probed-"));
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  AUDIT_FILE = path.join(DATA_DIR, AUDIT_FILENAME);
  closeDb();
  runMigrations();
}

function teardownDataDir() {
  closeDb();
  if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  DATA_DIR = null;
  AUDIT_FILE = null;
}

function writeAuditEntry(partial) {
  const entry = {
    timestamp: partial.timestamp,
    requestId: partial.requestId || `ldiag_test_${Math.random().toString(16).slice(2, 10)}`,
    toolName: partial.toolName,
    targetAlias: partial.targetAlias || null,
    resultStatus: partial.resultStatus || "OBSERVED",
    durationMs: 1,
    bytesReturned: 0,
    redactionApplied: "NO",
    errorCode: null,
  };
  fs.mkdirSync(path.dirname(AUDIT_FILE), { recursive: true });
  fs.appendFileSync(AUDIT_FILE, JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

describe("observation-age formatter (class)", () => {
  it("1. trusted recent timestamp → just now", () => {
    const iso = new Date(NOW - 2000).toISOString();
    assert.equal(formatRelativeProbeAge(iso, { now: NOW }), "just now");
    assert.equal(lastProbedLabel(iso, { now: NOW }), "Last probed: just now");
  });

  it("2. minutes-old timestamp → N min ago", () => {
    const iso = new Date(NOW - 8 * 60 * 1000).toISOString();
    assert.equal(formatRelativeProbeAge(iso, { now: NOW }), "8 min ago");
    assert.equal(lastProbedLabel(iso, { now: NOW }), "Last probed: 8 min ago");
  });

  it("3. hours-old timestamp → N hr ago", () => {
    const iso = new Date(NOW - 2 * 60 * 60 * 1000).toISOString();
    assert.equal(formatRelativeProbeAge(iso, { now: NOW }), "2 hr ago");
  });

  it("3b. seconds-old (not just now) → N sec ago", () => {
    const iso = new Date(NOW - 42 * 1000).toISOString();
    assert.equal(formatRelativeProbeAge(iso, { now: NOW }), "42 sec ago");
  });

  it("4. missing timestamp → unavailable", () => {
    assert.equal(formatRelativeProbeAge(undefined, { now: NOW }), LAST_PROBED_UNAVAILABLE);
    assert.equal(lastProbedLabel(undefined, { now: NOW }), "Last probed: unavailable");
  });

  it("5. null timestamp → unavailable", () => {
    assert.equal(formatRelativeProbeAge(null, { now: NOW }), LAST_PROBED_UNAVAILABLE);
    assert.equal(parseTrustedProbeTimestamp(null, { now: NOW }), null);
  });

  it("6. malformed timestamp → unavailable", () => {
    assert.equal(formatRelativeProbeAge("not-a-date", { now: NOW }), LAST_PROBED_UNAVAILABLE);
    assert.equal(formatRelativeProbeAge("", { now: NOW }), LAST_PROBED_UNAVAILABLE);
    assert.equal(formatRelativeProbeAge("2026-99-99", { now: NOW }), LAST_PROBED_UNAVAILABLE);
    assert.equal(parseTrustedProbeTimestamp("bogus", { now: NOW }), null);
  });

  it("7. future timestamp → unavailable (no misleading fresh)", () => {
    const future = new Date(NOW + FUTURE_SKEW_MS + 60_000).toISOString();
    assert.equal(formatRelativeProbeAge(future, { now: NOW }), LAST_PROBED_UNAVAILABLE);
    assert.equal(parseTrustedProbeTimestamp(future, { now: NOW }), null);
    assert.doesNotMatch(lastProbedLabel(future, { now: NOW }), /just now|sec ago|min ago/);
  });
});

describe("audit observation metadata → status cards", () => {
  beforeEach(() => setupDataDir());
  afterEach(() => teardownDataDir());

  it("8. evidence metadata reaches the appropriate card", () => {
    const gitTs = new Date(NOW - 3 * 60 * 1000).toISOString();
    const manTs = new Date(NOW - 10 * 60 * 1000).toISOString();
    writeAuditEntry({
      timestamp: gitTs,
      toolName: "git.head",
      requestId: "ldiag_head_aabbccddeeff",
    });
    writeAuditEntry({
      timestamp: manTs,
      toolName: "runtime.manifests",
      requestId: "ldiag_man_112233445566",
    });

    const head = latestDiagnosticObservation({
      toolName: "git.head",
      auditFile: AUDIT_FILE,
      now: NOW,
    });
    assert.ok(head);
    assert.equal(head.timestamp, gitTs);
    assert.equal(head.requestId, "ldiag_head_aabbccddeeff");

    const canon = latestObservationForSyncComponent("canonical_repo", {
      auditFile: AUDIT_FILE,
      now: NOW,
    });
    assert.ok(canon);
    assert.equal(canon.timestamp, gitTs);

    const win = latestObservationForSyncComponent("windows_runtime", {
      auditFile: AUDIT_FILE,
      now: NOW,
    });
    assert.ok(win);
    assert.equal(win.timestamp, manTs);

    const view = buildSyncRepairView({ auditFile: AUDIT_FILE, now: NOW });
    const cRepo = view.components.find((c) => c.id === "canonical_repo");
    const cWin = view.components.find((c) => c.id === "windows_runtime");
    assert.equal(cRepo.lastProbedAt, gitTs);
    assert.equal(cRepo.lastProbedLabel, "Last probed: 3 min ago");
    assert.equal(cRepo.lastProbeRequestId, "ldiag_head_aabbccddeeff");
    assert.equal(cWin.lastProbedAt, manTs);
    assert.equal(cWin.lastProbedLabel, "Last probed: 10 min ago");
    assert.equal(view.lastProbedAt, gitTs); // newest among section tools
    assert.equal(view.lastProbedLabel, "Last probed: 3 min ago");
  });

  it("9. card render does not substitute render time for probe time", () => {
    assert.doesNotMatch(AGE_JS, /new Date\(\)\.toISOString\(\)/);
    assert.match(PAGES_JS, /Last probed/);
    assert.doesNotMatch(PAGES_JS, /Last checked:/);
    assert.match(HOME_JS, /Last probed|lastProbedLabel|probe-age/);
    assert.doesNotMatch(HOME_JS, /Checked \$\{escapeHtml\(checkTs\)\}/);

    const beforeRender = Date.now();
    const view = buildSyncRepairView({ auditFile: AUDIT_FILE, now: NOW });
    const html = systemSyncPageHtml();
    const afterRender = Date.now();
    void beforeRender;
    void afterRender;

    assert.match(html, /Last probed: unavailable/);
    assert.doesNotMatch(html, /Last checked:/);
    // Must not embed "now" as a probed ISO in data-last-probed-at when unavailable.
    for (const c of view.components) {
      assert.equal(c.lastProbedAt, null);
      assert.equal(c.lastProbedLabel, "Last probed: unavailable");
    }
    const meta = statusCardProbeMetaHtml(view.components[0]);
    assert.match(meta, /data-last-probed-at=""/);
    assert.match(meta, /Last probed: unavailable/);
  });

  it("10. existing cards still render when metadata is unavailable", () => {
    const view = buildSyncRepairView({ auditFile: AUDIT_FILE, now: NOW });
    assert.ok(view.components.length >= 5);
    for (const c of view.components) {
      assert.ok(c.label);
      assert.ok(c.state);
      assert.equal(c.lastProbedLabel, "Last probed: unavailable");
    }
    const html = systemSyncPageHtml();
    assert.match(html, /Canonical Repo/);
    assert.match(html, /Windows Runtime/);
    assert.match(html, /Hermes/);
    assert.match(html, /Control Center/);
    assert.match(html, /Discord Rick/);
    assert.match(html, /Last probed: unavailable/);
    assert.equal(view.mutationAllowed, false);
  });

  it("11. no Stage 2A action invoked by the feature", () => {
    assert.doesNotMatch(SYNC_JS, /executeLocalAction|tryLocalActionChatAnswer|laev_/);
    assert.doesNotMatch(AGE_JS, /executeLocalAction|spawn|PowerShell/);
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
    const view = buildSyncRepairView({ auditFile: AUDIT_FILE, now: NOW });
    assert.equal(view.mutationAllowed, false);
  });

  it("attachLastProbedMeta rejects malformed observation timestamps", () => {
    const c = attachLastProbedMeta(
      { id: "x", label: "X" },
      { timestamp: "nope", requestId: "ldiag_x" },
      { now: NOW },
    );
    assert.equal(c.lastProbedAt, null);
    assert.equal(c.lastProbedLabel, "Last probed: unavailable");
    assert.equal(c.lastProbeRequestId, null);
  });

  it("latestDiagnosticObservation ignores non-ldiag and parse errors", () => {
    fs.appendFileSync(
      AUDIT_FILE,
      JSON.stringify({
        timestamp: new Date(NOW - 1000).toISOString(),
        requestId: "fake_not_ldiag",
        toolName: "git.head",
      }) + "\n",
    );
    fs.appendFileSync(AUDIT_FILE, "{not json\n");
    writeAuditEntry({
      timestamp: new Date(NOW - 30_000).toISOString(),
      toolName: "git.status",
      requestId: "ldiag_status_ok123456",
    });
    const obs = latestDiagnosticObservation({
      toolNames: ["git.head", "git.status"],
      auditFile: AUDIT_FILE,
      now: NOW,
    });
    assert.ok(obs);
    assert.equal(obs.toolName, "git.status");
    assert.match(obs.requestId, /^ldiag_/);
  });

  it("SYNC_COMPONENT_PROBE_TOOLS maps acceptance set tools", () => {
    assert.deepEqual(SYNC_COMPONENT_PROBE_TOOLS.canonical_repo, [
      "git.head",
      "git.origin_main",
      "git.status",
    ]);
    assert.deepEqual(SYNC_COMPONENT_PROBE_TOOLS.windows_runtime, [
      "runtime.manifests",
    ]);
  });
});

describe("Last probed HTTP + walls", () => {
  it("home and /system/sync show Last probed (not Last checked render ISO)", async () => {
    await withTestServer(async ({ base, dataDir }) => {
      const { cookie } = await login(base);
      const headers = { cookie };
      const auditFile = path.join(dataDir, AUDIT_FILENAME);
      const probeTs = new Date(Date.now() - 120_000).toISOString();
      fs.mkdirSync(path.dirname(auditFile), { recursive: true });
      fs.appendFileSync(
        auditFile,
        JSON.stringify({
          timestamp: probeTs,
          requestId: "ldiag_http_aabbccddeeff",
          toolName: "git.head",
          resultStatus: "OBSERVED",
          durationMs: 1,
          bytesReturned: 0,
          redactionApplied: "NO",
          errorCode: null,
        }) + "\n",
      );

      const sync = await httpRequest(base, "GET", "/system/sync", { headers });
      assert.equal(sync.status, 200);
      assert.match(sync.body, /Last probed:/);
      assert.doesNotMatch(sync.body, /Last checked:/);
      assert.match(sync.body, /probe-age/);
      assert.match(sync.body, /data-last-probed-at=/);
      // Exact probe ISO may appear as title/data attr — must not invent a newer one.
      assert.match(sync.body, new RegExp(probeTs.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.match(home.body, /Last probed:/);
      assert.doesNotMatch(home.body, /Last checked:/);
    });
  });

  it("12. PR #364 session-open behavior remains intact (endpoint + cooldown wiring)", () => {
    const ux = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
    const server = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
    assert.match(ux, /\/api\/chat\/session-open/);
    assert.match(ux, /rick\.cc\.chatSessionOpenDiag\.v1/);
    assert.match(server, /runChatSessionOpenDiagnostics/);
    assert.match(server, /\/api\/chat\/session-open/);
    // This feature must not add a second auto-probe mechanism or timer.
    assert.doesNotMatch(AGE_JS, /setInterval|HOURLY_UNATTENDED/);
    assert.doesNotMatch(SYNC_JS, /runCanonicalRepoAcceptanceProbe|runChatSessionOpenDiagnostics/);
  });
});

describe("walls / authority for last-probed feature", () => {
  it("read-only walls unchanged", () => {
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
    assert.match(AGE_JS, /Fail-closed|unavailable/);
    assert.doesNotMatch(AGE_JS, /BUSINESS_OPERATIONS_GATE\s*=\s*OPEN/);
  });

  it("13. manual Stage 1 diagnostic intent path still present", async () => {
    const { isLocalDiagnosticIntent } = await import(
      "../lib/local-diagnostics/chat.js"
    );
    assert.equal(
      isLocalDiagnosticIntent(
        "Use only your Stage 1 read-only local diagnostics. Report HEAD.",
      ),
      true,
    );
    // Last-probed feature must not route through Stage 2A or spawn probes on view build.
    assert.doesNotMatch(SYNC_JS, /isLocalActionIntent|executeLocalAction/);
  });
});
