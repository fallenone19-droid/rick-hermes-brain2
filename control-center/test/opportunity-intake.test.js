/**
 * Roadmap Item #7 — Opportunity Intake acceptance tests (A1–A36).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  existsSync,
  readdirSync,
  writeFileSync,
  unlinkSync,
  renameSync,
  utimesSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { DatabaseSync } from "node:sqlite";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";
import { runMigrations, closeDb } from "../lib/db.js";
import { listManagedTasks } from "../lib/task-mgmt.js";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../lib/bog-gate-state.js";
import { LOCAL_ACTIONS_WALLS } from "../lib/local-actions/index.js";
import { LOCAL_DIAGNOSTICS_WALLS } from "../lib/local-diagnostics/index.js";
import { classifyControlCenterTestVerdict } from "../lib/local-actions/test-verdict.js";
import {
  OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY,
  OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY,
  CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY,
  LIVE_SPEND_EXECUTION,
  LIVE_PUBLISH_EXECUTION,
  OPPORTUNITY_CANONICAL_STORE,
  EXACT_DUPLICATE_OPPORTUNITY_CREATED,
  INTAKE_DESCRIPTION_MAX,
  INTAKE_TITLE_MAX,
  INTAKE_SOURCE_MAX,
  INTAKE_NOTES_MAX,
  OPPORTUNITY_JSON_LOCK_STALE_MS,
  LOCK_PID_NAMESPACE_STATUS,
  currentLockHostId,
  currentLockPlatform,
  createOpportunityIntake,
  listOpportunities,
  getOpportunityDetail,
  runOpportunityScan,
  setOpportunityDisposition,
  createTaskFromOpportunity,
  tryOpportunityChatAnswer,
  __setRecordActivityForTests,
  __opportunityStoreLockPathForTests,
  __opportunityStoreRecoveryLeasePathForTests,
  __tryRecoverStaleOpportunityLockForTests,
  __tryAcquireOpportunityLockForTests,
  __releaseOwnedOpportunityLockForTests,
  __readOpportunityLockPayloadForTests,
  __acquireWithPayloadWriteHookForTests,
  __tryReclaimStaleRecoveryLeaseForTests,
  __acquireRecoveryLeaseForTests,
  __releaseOwnedRecoveryLeaseForTests,
  __readRecoveryLeasePayloadForTests,
  __plantRecoveryLeaseForTests,
  __plantRecoveryTombForTests,
  __listRecoveryTombPathsForTests,
  __reconcileRecoveryTombsForTests,
  __reclaimEmptyOrTombOnlyDirForTests,
  __classifyRecoveryTombForTests,
  __bindRecoveryCriticalSectionCounterForTests,
  __setRecoveryTestHooksForTests,
  __clearRecoveryTestHooksForTests,
  __aliveProbeCountForTests,
  __resetAliveProbeCountForTests,
  __allocateUniqueTombPathForTests,
  __lastClaimedTombPathForTests,
  RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS,
  TOMB_CLASS,
  LIVE_TOMB_IS_AUTHORITATIVE,
  LIVE_TOMB_RESTORATION,
  TOMB_PATH_REUSE,
  allocateUniqueTombPath,
} from "../lib/opportunity-engine.js";
import {
  isProcessAlive,
  opportunityJsonLockPath,
  OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS,
  recoveryLeaseOwnerPath,
} from "../lib/opportunity-json-lock.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENGINE_URL = pathToFileURL(
  path.join(ROOT, "lib/opportunity-engine.js"),
).href;

async function withTempRickRootAsync(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-intake-"));
  const rickRoot = path.join(dir, "rick");
  mkdirSync(path.join(rickRoot, ".hermes", "memory"), { recursive: true });
  const prevRick = process.env.RICK_ROOT;
  const prevData = process.env.CONTROL_CENTER_DATA_DIR;
  process.env.RICK_ROOT = rickRoot;
  process.env.CONTROL_CENTER_DATA_DIR = dir;
  closeDb();
  runMigrations();
  try {
    return await fn({ dir, rickRoot });
  } finally {
    closeDb();
    if (prevRick === undefined) delete process.env.RICK_ROOT;
    else process.env.RICK_ROOT = prevRick;
    if (prevData === undefined) delete process.env.CONTROL_CENTER_DATA_DIR;
    else process.env.CONTROL_CENTER_DATA_DIR = prevData;
  }
}

function withTempRickRoot(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-intake-"));
  const rickRoot = path.join(dir, "rick");
  mkdirSync(path.join(rickRoot, ".hermes", "memory"), { recursive: true });
  const prevRick = process.env.RICK_ROOT;
  const prevData = process.env.CONTROL_CENTER_DATA_DIR;
  process.env.RICK_ROOT = rickRoot;
  process.env.CONTROL_CENTER_DATA_DIR = dir;
  closeDb();
  runMigrations();
  try {
    return fn({ dir, rickRoot });
  } finally {
    closeDb();
    if (prevRick === undefined) delete process.env.RICK_ROOT;
    else process.env.RICK_ROOT = prevRick;
    if (prevData === undefined) delete process.env.CONTROL_CENTER_DATA_DIR;
    else process.env.CONTROL_CENTER_DATA_DIR = prevData;
  }
}

function readCanon(rickRoot) {
  const p = path.join(rickRoot, ".hermes", "memory", "rick-opportunity.json");
  if (!existsSync(p)) return { version: 1, projects: [] };
  return JSON.parse(readFileSync(p, "utf8"));
}

function countOpProjects(rickRoot) {
  return (readCanon(rickRoot).projects || []).length;
}

function runIntakeInWorker(rickRoot, dataDir, fields) {
  const source = `
    import { parentPort, workerData } from "node:worker_threads";
    process.env.RICK_ROOT = workerData.rickRoot;
    process.env.CONTROL_CENTER_DATA_DIR = workerData.dataDir;
    const mod = await import(${JSON.stringify(ENGINE_URL)});
    try {
      const result = mod.createOpportunityIntake(workerData.fields);
      parentPort.postMessage({ ok: true, result });
    } catch (e) {
      parentPort.postMessage({
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  `;
  return new Promise((resolve, reject) => {
    const w = new Worker(source, {
      eval: true,
      type: "module",
      workerData: { rickRoot, dataDir, fields },
    });
    w.on("message", (msg) => resolve(msg));
    w.on("error", reject);
    w.on("exit", (code) => {
      if (code !== 0) reject(new Error(`intake worker exit ${code}`));
    });
  });
}

describe("Item #7 Opportunity Intake (A1–A36)", () => {
  it("A29–A35: authority / roadmap / shell walls", () => {
    assert.equal(OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY, false);
    assert.equal(OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY, false);
    assert.equal(CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY, false);
    assert.equal(LIVE_SPEND_EXECUTION, false);
    assert.equal(LIVE_PUBLISH_EXECUTION, false);
    assert.equal(OPPORTUNITY_CANONICAL_STORE, "ONE");
    assert.equal(EXACT_DUPLICATE_OPPORTUNITY_CREATED, false);
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
    assert.equal(BUSINESS_OPERATIONS_GATE, true);
    assert.equal(LOCAL_ACTIONS_WALLS.LIVE_AUTHORITY_DECISION_D, "NOT_AUTHORIZED");
    assert.equal(
      LOCAL_DIAGNOSTICS_WALLS.LIVE_AUTHORITY_DECISION_D,
      "NOT_AUTHORIZED",
    );

    const engineSrc = readFileSync(
      path.join(ROOT, "lib/opportunity-engine.js"),
      "utf8",
    );
    const serverSrc = readFileSync(path.join(ROOT, "server.js"), "utf8");
    assert.match(engineSrc, /createOpportunityIntake/);
    assert.doesNotMatch(
      engineSrc,
      /child_process|spawn\(|exec\(|powershell|PowerShell/,
    );
    assert.match(serverSrc, /\/opportunities\/intake/);
    assert.doesNotMatch(
      serverSrc.slice(serverSrc.indexOf("/opportunities/intake")),
      /spawn\(|execFile\(|powershell/i,
    );
    // Items 4/10/11 not started by this slice — no standing-scope / night-shift merge hooks in intake.
    assert.doesNotMatch(engineSrc, /ROADMAP_ITEM_4|standing.?scope|NIGHT_SHIFT_AUTONOMOUS_MERGE/);
  });

  it("A1–A4/A16–A17/A19–A23: valid intake persists NEW IDEA_ONLY; no task/research/side effects", () => {
    withTempRickRoot(({ rickRoot }) => {
      const beforeTasks = listManagedTasks().length;
      const xss = `Build <script>alert(1)</script> YouTube & "AI" channel`;
      const result = createOpportunityIntake({
        description: xss,
        title: "Local AI YT",
        source: "michael",
        notes: "secret-looking-note-should-not-audit-full",
        category: "video",
        priority: "high",
      });
      assert.equal(result.created, true);
      assert.equal(result.duplicate, false);
      assert.ok(result.opportunityId.startsWith("op_"));
      assert.equal(result.stage, "scan");
      assert.equal(result.researchStatus, "IDEA_ONLY");
      assert.equal(result.disposition, "NEW");

      const rows = listOpportunities("NEW");
      assert.equal(rows.length, 1);
      assert.equal(rows[0].id, result.opportunityId);
      assert.equal(rows[0].disposition, "NEW");
      assert.equal(rows[0].title, "Local AI YT");

      const detail = getOpportunityDetail(result.opportunityId);
      assert.equal(detail.stage, "scan");
      assert.equal(detail.status, "IDEA_ONLY");
      assert.equal(detail.disposition, "NEW");
      assert.equal(detail.seedQuestion, xss);
      assert.equal(detail.intake.mode, "manual_form");
      assert.equal(detail.intake.title, "Local AI YT");
      assert.equal(detail.intake.source, "michael");
      assert.equal(detail.intake.notes, "secret-looking-note-should-not-audit-full");
      assert.equal(detail.intake.priority, "high");
      assert.equal(detail.intake.category, "video");
      assert.equal(detail.candidates.length, 0);
      assert.equal(detail.evidence.length, 0);

      // A16/A17 reload from disk
      const disk = readCanon(rickRoot);
      assert.equal(disk.projects.length, 1);
      assert.equal(disk.projects[0].intake.mode, "manual_form");
      assert.equal(disk.projects[0].seedQuestion, xss);
      assert.equal(disk.projects[0].researchStatus, "IDEA_ONLY");
      assert.equal(disk.projects[0].stage, "scan");
      assert.equal(Object.keys(disk.projects[0].candidates || {}).length, 0);

      assert.equal(listManagedTasks().length, beforeTasks);
      assert.equal(countOpProjects(rickRoot), 1);
    });
  });

  it("A5–A7: missing description / invalid priority / oversized fields reject with zero create", () => {
    withTempRickRoot(({ rickRoot }) => {
      assert.throws(() => createOpportunityIntake({}), /description required/);
      assert.throws(
        () => createOpportunityIntake({ description: "   " }),
        /description required/,
      );
      assert.throws(
        () =>
          createOpportunityIntake({
            description: "ok idea",
            priority: "urgent",
          }),
        /priority must be low, normal, or high/,
      );
      assert.throws(
        () =>
          createOpportunityIntake({
            description: "x".repeat(INTAKE_DESCRIPTION_MAX + 1),
          }),
        /description exceeds/,
      );
      assert.throws(
        () =>
          createOpportunityIntake({
            description: "ok",
            title: "t".repeat(INTAKE_TITLE_MAX + 1),
          }),
        /title exceeds/,
      );
      assert.throws(
        () =>
          createOpportunityIntake({
            description: "ok",
            source: "s".repeat(INTAKE_SOURCE_MAX + 1),
          }),
        /source exceeds/,
      );
      assert.throws(
        () =>
          createOpportunityIntake({
            description: "ok",
            notes: "n".repeat(INTAKE_NOTES_MAX + 1),
          }),
        /notes exceeds/,
      );
      assert.equal(countOpProjects(rickRoot), 0);
      assert.equal(listOpportunities("ALL").length, 0);
    });
  });

  it("A8: raw XSS persists; render escapes", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/opportunities", {
        headers: { cookie },
      });
      const csrf = extractCsrf(page.body);
      const payload = `<img src=x onerror=alert(1)> & <b>bold</b>`;
      const title = `<script>title</script>`;
      const ok = await httpRequest(base, "POST", "/opportunities/intake", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&description=${encodeURIComponent(payload)}&title=${encodeURIComponent(title)}&notes=${encodeURIComponent("notes <script>x</script>")}`,
      });
      assert.equal(ok.status, 200);
      assert.doesNotMatch(ok.body, /<script>title<\/script>/);
      assert.match(ok.body, /&lt;script&gt;title&lt;\/script&gt;/);

      const idMatch = ok.body.match(/Added (op_[A-Za-z0-9_]+)/);
      assert.ok(idMatch);
      const detail = await httpRequest(
        base,
        "GET",
        `/opportunities/${encodeURIComponent(idMatch[1])}`,
        { headers: { cookie } },
      );
      assert.equal(detail.status, 200);
      assert.doesNotMatch(detail.body, /onerror=alert\(1\)>/);
      assert.match(detail.body, /&lt;img src=x onerror=alert\(1\)&gt;/);

      // Raw persistence (not HTML-escaped in store)
      const rickRoot = process.env.RICK_ROOT;
      // Server uses its own RICK_ROOT; re-fetch detail API fields via page seed text escaped.
      assert.match(detail.body, /&amp;/);
    });
  });

  it("A8b: engine persists raw XSS text without pre-escape", () => {
    withTempRickRoot(({ rickRoot }) => {
      const payload = `<img src=x onerror=alert(1)> & <b>bold</b>`;
      const r = createOpportunityIntake({
        description: payload,
        title: `<script>title</script>`,
      });
      const disk = readCanon(rickRoot);
      assert.equal(disk.projects[0].seedQuestion, payload);
      assert.equal(disk.projects[0].intake.title, `<script>title</script>`);
      assert.equal(getOpportunityDetail(r.opportunityId).seedQuestion, payload);
    });
  });

  it("A9–A10/A24: auth + CSRF required; OPPORTUNITY_INTAKE audit without full notes", async () => {
    await withTestServer(async ({ base, dataDir }) => {
      const bare = await httpRequest(base, "POST", "/opportunities/intake", {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "description=noauth",
      });
      assert.ok(bare.status === 302 || bare.status === 401 || bare.status === 403);
      if (bare.status === 302) {
        assert.match(String(bare.headers.location || ""), /login/i);
      }

      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/opportunities", {
        headers: { cookie },
      });
      assert.match(page.body, /Add Opportunity/);
      assert.match(page.body, /Saved for later analysis/);
      assert.match(page.body, /Add to queue/);
      assert.match(page.body, /Run opportunity scan/);

      const badCsrf = await httpRequest(base, "POST", "/opportunities/intake", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=wrong&description=${encodeURIComponent("csrf fail intake")}`,
      });
      assert.ok(
        badCsrf.status === 403 ||
          badCsrf.status === 400 ||
          /csrf|forbidden|invalid/i.test(badCsrf.body),
      );

      const csrf = extractCsrf(page.body);
      const notes = "FULL_SECRET_NOTE_VALUE_SHOULD_NOT_APPEAR_IN_AUDIT";
      const ok = await httpRequest(base, "POST", "/opportunities/intake", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&description=${encodeURIComponent("http intake durable idea")}&notes=${encodeURIComponent(notes)}&priority=normal`,
      });
      assert.equal(ok.status, 200);
      assert.match(ok.body, /Added op_/);
      assert.match(ok.body, /NEW/);
      assert.doesNotMatch(ok.body, /FULL_SECRET_NOTE_VALUE_SHOULD_NOT_APPEAR_IN_AUDIT/);

      // Read server process audit DB (child server owns dataDir/app.db).
      const db = new DatabaseSync(path.join(dataDir, "app.db"), { readOnly: true });
      try {
        const audits = db
          .prepare(
            "SELECT action, target, detail FROM audit_events WHERE action = ? ORDER BY id DESC LIMIT 5",
          )
          .all("OPPORTUNITY_INTAKE");
        assert.ok(audits.length >= 1);
        assert.ok(String(audits[0].target || "").startsWith("op_"));
        assert.doesNotMatch(String(audits[0].detail || ""), /FULL_SECRET_NOTE/);
        assert.equal(String(audits[0].detail || "").includes(notes), false);
      } finally {
        db.close();
      }
    });
  });

  it("A11/A13: sequential identical double-submit → one record; returns existing id", () => {
    withTempRickRoot(() => {
      const desc = "identical sequential intake seed for dedupe";
      const a = createOpportunityIntake({ description: desc, category: "apps" });
      const b = createOpportunityIntake({ description: desc, category: "apps" });
      assert.equal(a.created, true);
      assert.equal(b.created, false);
      assert.equal(b.duplicate, true);
      assert.equal(b.opportunityId, a.opportunityId);
      assert.equal(listOpportunities("ALL").length, 1);
    });
  });

  it("A12: near-simultaneous identical submissions create one record", async () => {
    await withTempRickRootAsync(async ({ rickRoot, dir }) => {
      closeDb();
      runMigrations();
      const fields = {
        description: "concurrent intake race seed unique-xyz",
        category: "other",
        priority: "normal",
      };
      const [w1, w2] = await Promise.all([
        runIntakeInWorker(rickRoot, dir, fields),
        runIntakeInWorker(rickRoot, dir, fields),
      ]);
      assert.equal(w1.ok, true, w1.error || "worker1");
      assert.equal(w2.ok, true, w2.error || "worker2");
      const created = [w1.result, w2.result].filter((r) => r.created);
      const dups = [w1.result, w2.result].filter((r) => r.duplicate);
      assert.equal(created.length, 1);
      assert.equal(dups.length, 1);
      assert.equal(w1.result.opportunityId, w2.result.opportunityId);
      assert.equal(countOpProjects(rickRoot), 1);
    });
  });

  it("A14/A15: rejected/parked duplicates are not silently reopened", () => {
    withTempRickRoot(() => {
      const desc = "do not reopen rejected or parked intake";
      const first = createOpportunityIntake({ description: desc });
      setOpportunityDisposition(first.opportunityId, "REJECTED");
      assert.equal(getOpportunityDetail(first.opportunityId).disposition, "REJECTED");
      const again = createOpportunityIntake({ description: desc });
      assert.equal(again.created, false);
      assert.equal(again.duplicate, true);
      assert.equal(again.rejected, true);
      assert.equal(again.reopened, false);
      assert.equal(getOpportunityDetail(first.opportunityId).disposition, "REJECTED");
      assert.equal(getOpportunityDetail(first.opportunityId).status, "REJECTED");

      const parkedDesc = "parked intake must stay parked on duplicate";
      const p = createOpportunityIntake({ description: parkedDesc });
      setOpportunityDisposition(p.opportunityId, "PARKED");
      assert.equal(getOpportunityDetail(p.opportunityId).disposition, "PARKED");
      const p2 = createOpportunityIntake({ description: parkedDesc });
      assert.equal(p2.created, false);
      assert.equal(p2.parked, true);
      assert.equal(p2.reopened, false);
      assert.equal(getOpportunityDetail(p.opportunityId).disposition, "PARKED");
      assert.ok(getOpportunityDetail(p.opportunityId).intake);
    });
  });

  it("A18: intake metadata survives scan update + disposition write paths", () => {
    withTempRickRoot(({ rickRoot }) => {
      const r = createOpportunityIntake({
        description: "preserve intake across writers",
        title: "Keep Me",
        source: "form",
        notes: "meta-notes",
        category: "ai_services",
        priority: "low",
      });
      // Scan of a different seed must not strip the first project's intake.
      runOpportunityScan({
        seedQuestion: "unrelated scan seed for other opportunity",
        lane: "other",
      });
      let d = getOpportunityDetail(r.opportunityId);
      assert.equal(d.intake.title, "Keep Me");
      assert.equal(d.intake.notes, "meta-notes");

      // Disposition mutates same object under lock — intake must remain.
      setOpportunityDisposition(r.opportunityId, "PARKED");
      d = getOpportunityDetail(r.opportunityId);
      assert.equal(d.disposition, "PARKED");
      assert.equal(d.intake.title, "Keep Me");
      assert.equal(d.intake.source, "form");
      assert.equal(d.intake.priority, "low");

      const disk = readCanon(rickRoot).projects.find((p) => p.id === r.opportunityId);
      assert.equal(disk.intake.mode, "manual_form");
      assert.equal(disk.intake.title, "Keep Me");
    });
  });

  it("A20–A22/A25–A28: no lact/CHAT_SEND; scan/disposition/task/chat still work", () => {
    withTempRickRoot(({ dir }) => {
      createOpportunityIntake({
        description: "side-effect free intake check",
      });
      // No lact_* files under data dir from intake.
      const walk = (root) => {
        const out = [];
        if (!existsSync(root)) return out;
        for (const name of readdirSync(root, { withFileTypes: true })) {
          const full = path.join(root, name.name);
          if (name.isDirectory()) out.push(...walk(full));
          else out.push(full);
        }
        return out;
      };
      const lactish = walk(dir).filter((f) => /lact_/i.test(path.basename(f)));
      assert.equal(lactish.length, 0);

      const receipt = runOpportunityScan({
        seedQuestion: "phase9 scan still works after intake",
        lane: "content",
      });
      assert.equal(receipt.OPPORTUNITIES_NEW, 1);

      const scanId = listOpportunities("ALL").find((r) =>
        /phase9 scan still works/.test(r.title),
      ).id;
      setOpportunityDisposition(scanId, "REJECTED");
      assert.equal(getOpportunityDetail(scanId).disposition, "REJECTED");

      const intakeId = listOpportunities("ALL").find((r) =>
        /side-effect free intake/.test(r.title),
      ).id;
      const { task } = createTaskFromOpportunity(intakeId);
      assert.ok(task.id);

      const listed = tryOpportunityChatAnswer("show me opportunities");
      assert.ok(listed && /Opportunities \(canonical store/i.test(listed));
      assert.match(listed, /CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY = NO/);
    });
  });

  it("disposition persists when activity recording fails", () => {
    withTempRickRoot(({ rickRoot }) => {
      const r = createOpportunityIntake({
        description: "activity fail must not undo park",
      });
      __setRecordActivityForTests(() => {
        throw new Error("simulated activity sqlite failure");
      });
      try {
        setOpportunityDisposition(r.opportunityId, "PARKED");
      } finally {
        __setRecordActivityForTests(null);
      }
      assert.equal(getOpportunityDetail(r.opportunityId).disposition, "PARKED");
      const disk = readCanon(rickRoot).projects.find((p) => p.id === r.opportunityId);
      assert.ok(disk.dashboard?.killedIds?.includes(r.opportunityId));
      // Fresh intake has empty topIds; park must not invent clears beyond that.
      assert.deepEqual(disk.dashboard?.topIds || [], []);

      __setRecordActivityForTests(() => {
        throw new Error("simulated activity sqlite failure");
      });
      try {
        setOpportunityDisposition(r.opportunityId, "REJECTED");
      } finally {
        __setRecordActivityForTests(null);
      }
      assert.equal(getOpportunityDetail(r.opportunityId).disposition, "REJECTED");
      assert.equal(getOpportunityDetail(r.opportunityId).status, "REJECTED");
    });
  });

  it("PARKED_TOP_IDS_PRESERVED + CANONICAL_PARKED_CLASSIFICATION", () => {
    withTempRickRoot(({ rickRoot }) => {
      const desc = "parked with prior topIds must stay parked on dup";
      const first = createOpportunityIntake({ description: desc, category: "apps" });
      const storePath = path.join(
        process.env.RICK_ROOT,
        ".hermes",
        "memory",
        "rick-opportunity.json",
      );
      const store = JSON.parse(readFileSync(storePath, "utf8"));
      const proj = store.projects.find((p) => p.id === first.opportunityId);
      proj.researchStatus = "RESEARCH_READY";
      proj.stage = "rank";
      const rankedTopIds = ["cand_alpha", "cand_beta", first.opportunityId];
      proj.dashboard = {
        topIds: rankedTopIds,
        watchIds: ["watch_1"],
        killedIds: [],
        summary: "was promising",
      };
      proj.intake = {
        ...(proj.intake || {}),
        mode: "manual_form",
        title: "Preserve Me",
        notes: "intake-meta",
      };
      writeFileSync(storePath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
      assert.equal(getOpportunityDetail(first.opportunityId).disposition, "PROMISING");

      setOpportunityDisposition(first.opportunityId, "PARKED");
      assert.equal(getOpportunityDetail(first.opportunityId).disposition, "PARKED");
      const disk = readCanon(rickRoot).projects.find((p) => p.id === first.opportunityId);
      assert.deepEqual(disk.dashboard.topIds, rankedTopIds);
      assert.ok(disk.dashboard.killedIds.includes(first.opportunityId));
      assert.equal(disk.intake?.title, "Preserve Me");
      assert.equal(disk.intake?.notes, "intake-meta");

      const dup = createOpportunityIntake({ description: desc, category: "apps" });
      assert.equal(dup.created, false);
      assert.equal(dup.duplicate, true);
      assert.equal(dup.parked, true);
      assert.equal(dup.reopened, false);
      assert.equal(dup.disposition, "PARKED");
      assert.equal(getOpportunityDetail(first.opportunityId).disposition, "PARKED");
      const still = readCanon(rickRoot).projects.find((p) => p.id === first.opportunityId);
      assert.deepEqual(still.dashboard.topIds, rankedTopIds);
    });
  });

  it("stale lock recovery works; live lock is not stolen", () => {
    withTempRickRoot(() => {
      const lockPath = __opportunityStoreLockPathForTests();
      const hostId = currentLockHostId();
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_stale_dead_pid",
          pid: 999999001,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );
      assert.equal(isProcessAlive(999999001), false);
      assert.equal(__tryRecoverStaleOpportunityLockForTests(), true);
      assert.equal(existsSync(lockPath), false);

      const r = createOpportunityIntake({
        description: "intake after stale lock reclaim",
      });
      assert.equal(r.created, true);

      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_live_holder",
          pid: process.pid,
          hostId,
          platform: process.platform,
          acquiredAt: new Date().toISOString(),
          owner: "cc",
        })}\n`,
      );
      assert.equal(
        __tryRecoverStaleOpportunityLockForTests({ staleMs: 0 }),
        false,
      );
      assert.equal(existsSync(lockPath), true);
      unlinkSync(lockPath);

      writeFileSync(lockPath, "", "utf8");
      assert.equal(
        __tryRecoverStaleOpportunityLockForTests({
          staleMs: OPPORTUNITY_JSON_LOCK_STALE_MS,
        }),
        false,
      );
      assert.equal(
        __tryRecoverStaleOpportunityLockForTests({ staleMs: 0 }),
        true,
      );
    });
  });

  it("LOCK_STALE_RECOVERY_REPLACEMENT_SAFE", () => {
    withTempRickRoot(() => {
      const lockPath = __opportunityStoreLockPathForTests();
      const hostId = currentLockHostId();
      const staleId = "lk_stale_observed_S";
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: staleId,
          pid: 999999002,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );

      const observed = __readOpportunityLockPayloadForTests();
      assert.equal(observed.ok, true);
      assert.equal(observed.payload.lockId, staleId);
      assert.equal(isProcessAlive(observed.payload.pid), false);

      assert.equal(__tryRecoverStaleOpportunityLockForTests(), true);
      const live = __tryAcquireOpportunityLockForTests("cc");
      assert.ok(live);
      assert.notEqual(live.lockId, staleId);
      const liveId = live.lockId;

      assert.equal(__tryRecoverStaleOpportunityLockForTests({ staleMs: 0 }), false);
      assert.equal(existsSync(lockPath), true);
      assert.equal(__readOpportunityLockPayloadForTests().payload.lockId, liveId);

      assert.equal(__releaseOwnedOpportunityLockForTests(staleId, null), false);
      assert.equal(__readOpportunityLockPayloadForTests().payload.lockId, liveId);

      __releaseOwnedOpportunityLockForTests(liveId, live.fd);
    });
  });

  it("LOCK_RELEASE_OWNERSHIP_SAFE", () => {
    withTempRickRoot(() => {
      const lockPath = __opportunityStoreLockPathForTests();
      const hostId = currentLockHostId();
      const tokenA = "lk_holder_A";
      const tokenB = "lk_holder_B";

      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: tokenA,
          pid: process.pid,
          hostId,
          platform: process.platform,
          acquiredAt: new Date().toISOString(),
          owner: "cc",
        })}\n`,
      );

      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: tokenB,
          pid: process.pid,
          hostId,
          platform: process.platform,
          acquiredAt: new Date().toISOString(),
          owner: "cc",
        })}\n`,
      );

      assert.equal(__releaseOwnedOpportunityLockForTests(tokenA, null), false);
      assert.equal(existsSync(lockPath), true);
      assert.equal(__readOpportunityLockPayloadForTests().payload.lockId, tokenB);

      assert.equal(__releaseOwnedOpportunityLockForTests(tokenB, null), true);
      assert.equal(existsSync(lockPath), false);
    });
  });

  it("LOCK_SINGLE_WRITER_INVARIANT", async () => {
    await withTempRickRootAsync(async ({ rickRoot }) => {
      const storeFile = path.join(
        rickRoot,
        ".hermes",
        "memory",
        "rick-opportunity.json",
      );
      const lockPath = opportunityJsonLockPath(storeFile);
      const hostId = currentLockHostId();
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_stale_for_race",
          pid: 999999003,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}
`,
      );

      const sab = new SharedArrayBuffer(8);
      const counters = new Int32Array(sab); // [0]=inCritical, [1]=maxConcurrent
      const lockModUrl = pathToFileURL(
        path.join(ROOT, "lib/opportunity-json-lock.js"),
      ).href;
      const holdMs = 50;
      const n = 6;
      const source = `
        import { workerData, parentPort } from "node:worker_threads";
        const lock = await import(workerData.lockModUrl);
        const counters = new Int32Array(workerData.sab);
        try {
          lock.withOpportunityJsonLockSync(workerData.storeFile, () => {
            const cur = Atomics.add(counters, 0, 1) + 1;
            let max = Atomics.load(counters, 1);
            while (cur > max) {
              const prev = Atomics.compareExchange(counters, 1, max, cur);
              if (prev === max) break;
              max = Atomics.load(counters, 1);
            }
            const end = Date.now() + workerData.holdMs;
            while (Date.now() < end) { /* hold */ }
            Atomics.add(counters, 0, -1);
          });
          parentPort.postMessage({ ok: true });
        } catch (e) {
          parentPort.postMessage({
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      `;
      const results = await Promise.all(
        Array.from({ length: n }, () =>
          new Promise((resolve, reject) => {
            const w = new Worker(source, {
              eval: true,
              type: "module",
              workerData: { sab, storeFile, lockModUrl, holdMs },
            });
            w.on("message", resolve);
            w.on("error", reject);
            w.on("exit", (code) => {
              if (code !== 0) reject(new Error(`lock worker exit ${code}`));
            });
          }),
        ),
      );
      for (const r of results) {
        assert.equal(r.ok, true, r.error || "worker failed");
      }
      assert.equal(Atomics.load(counters, 1), 1);
      assert.equal(existsSync(lockPath), false);
      assert.equal(LOCK_PID_NAMESPACE_STATUS, "SAME_HOST_AND_PLATFORM_REQUIRED");
    });
  });

  it("LOCK_PAYLOAD_WRITE_FAILURE_CLEANUP", () => {
    withTempRickRoot(() => {
      const lockPath = __opportunityStoreLockPathForTests();
      assert.throws(
        () =>
          __acquireWithPayloadWriteHookForTests("cc", (_fd, _lockId) => {
            throw new Error("simulated payload write failure");
          }),
        /simulated payload write failure/,
      );
      assert.equal(existsSync(lockPath), false);

      const next = __tryAcquireOpportunityLockForTests("cc");
      assert.ok(next);
      assert.equal(existsSync(lockPath), true);
      const payload = __readOpportunityLockPayloadForTests();
      assert.equal(payload.ok, true);
      assert.equal(payload.payload.lockId, next.lockId);

      const liveId = next.lockId;
      assert.equal(
        __releaseOwnedOpportunityLockForTests("lk_failed_partial_other", null),
        false,
      );
      assert.equal(__readOpportunityLockPayloadForTests().payload.lockId, liveId);
      __releaseOwnedOpportunityLockForTests(liveId, next.fd);
      assert.equal(existsSync(lockPath), false);
    });
  });


  it("LOCK_STALE_RECOVERY_OVERLAP_SAFE", () => {
    withTempRickRoot(() => {
      const lockPath = __opportunityStoreLockPathForTests();
      const hostId = currentLockHostId();
      const staleId = "lk_stale_overlap_S";
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: staleId,
          pid: 999999010,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );

      let liveId = null;
      let liveFd = null;
      try {
        __setRecoveryTestHooksForTests({
          afterStaleObserveBeforeLease: () => {
            // Contender B runs without re-entering A's barrier.
            __clearRecoveryTestHooksForTests();
            assert.equal(__tryRecoverStaleOpportunityLockForTests(), true);
            const live = __tryAcquireOpportunityLockForTests("cc");
            assert.ok(live);
            liveId = live.lockId;
            liveFd = live.fd;
            assert.notEqual(liveId, staleId);
          },
        });
        // Contender A resumes — must NOT remove live replacement L.
        const aResult = __tryRecoverStaleOpportunityLockForTests();
        assert.equal(aResult, false);
        assert.equal(existsSync(lockPath), true);
        assert.equal(__readOpportunityLockPayloadForTests().payload.lockId, liveId);
      } finally {
        __clearRecoveryTestHooksForTests();
        if (liveId) __releaseOwnedOpportunityLockForTests(liveId, liveFd);
      }
    });
  });

  it("RECOVERY_LEASE_CRASH_RECOVERY + RECOVERY_LEASE_DOES_NOT_PERMANENTLY_BRICK_WRITES", () => {
    withTempRickRoot(({ rickRoot }) => {
      const lockPath = __opportunityStoreLockPathForTests();
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      const hostId = currentLockHostId();

      // Abandoned orphan recovery lease directory (crashed holder).
      __plantRecoveryLeaseForTests({
        recoveryLeaseId: "rl_orphan_crash",
        pid: 999999020,
        hostId,
        platform: process.platform,
        acquiredAt: new Date(Date.now() - 120000).toISOString(),
        owner: "cc",
      });
      // Stale primary lock still present.
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_stale_with_orphan_lease",
          pid: 999999021,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );

      assert.equal(__tryRecoverStaleOpportunityLockForTests(), true);
      assert.equal(existsSync(lockPath), false);
      assert.equal(existsSync(leasePath), false);

      const r = createOpportunityIntake({
        description: "write after orphan recovery lease reclaim",
      });
      assert.equal(r.created, true);
      assert.ok(
        readCanon(rickRoot).projects.some((p) => p.id === r.opportunityId),
      );
    });
  });

  it("RECOVERY_LEASE_LIVE_NOT_STOLEN", () => {
    withTempRickRoot(() => {
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      const live = __acquireRecoveryLeaseForTests("cc");
      assert.ok(live);
      assert.equal(existsSync(leasePath), true);

      assert.equal(__tryReclaimStaleRecoveryLeaseForTests({ staleMs: 0 }), false);
      assert.equal(existsSync(leasePath), true);
      assert.equal(
        __readRecoveryLeasePayloadForTests().payload.recoveryLeaseId,
        live.recoveryLeaseId,
      );

      __releaseOwnedRecoveryLeaseForTests(live.recoveryLeaseId, live.fd);
      assert.equal(existsSync(leasePath), false);
    });
  });

  it("RECOVERY_LEASE_RELEASE_OWNERSHIP_SAFE", () => {
    withTempRickRoot(() => {
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      const hostId = currentLockHostId();
      const tokenA = "rl_holder_A";
      const tokenB = "rl_holder_B";
      __plantRecoveryLeaseForTests({
        recoveryLeaseId: tokenA,
        pid: process.pid,
        hostId,
        platform: process.platform,
        acquiredAt: new Date().toISOString(),
        owner: "cc",
      });
      __plantRecoveryLeaseForTests({
        recoveryLeaseId: tokenB,
        pid: process.pid,
        hostId,
        platform: process.platform,
        acquiredAt: new Date().toISOString(),
        owner: "cc",
      });
      assert.equal(__releaseOwnedRecoveryLeaseForTests(tokenA, null), false);
      assert.equal(existsSync(leasePath), true);
      assert.equal(
        __readRecoveryLeasePayloadForTests().payload.recoveryLeaseId,
        tokenB,
      );
      assert.equal(__releaseOwnedRecoveryLeaseForTests(tokenB, null), true);
      assert.equal(existsSync(leasePath), false);
    });
  });

  it("FOREIGN_PLATFORM_PID_NOT_PROBED + FOREIGN_PLATFORM_LOCK_NOT_RECLAIMED", () => {
    withTempRickRoot(() => {
      const lockPath = __opportunityStoreLockPathForTests();
      const foreignPlatform =
        process.platform === "linux" ? "win32" : "linux";
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_foreign_platform",
          pid: 999999030,
          hostId: currentLockHostId(),
          platform: foreignPlatform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );
      __resetAliveProbeCountForTests();
      assert.equal(__tryRecoverStaleOpportunityLockForTests({ staleMs: 0 }), false);
      assert.equal(__aliveProbeCountForTests(), 0);
      assert.equal(existsSync(lockPath), true);
      assert.equal(
        __readOpportunityLockPayloadForTests().payload.lockId,
        "lk_foreign_platform",
      );
      unlinkSync(lockPath);
    });
  });

  it("SAME_NAMESPACE_DEAD_PID_RECOVERED + SAME_NAMESPACE_LIVE_PID_NOT_STOLEN", () => {
    withTempRickRoot(() => {
      const lockPath = __opportunityStoreLockPathForTests();
      const hostId = currentLockHostId();
      const platform = currentLockPlatform();

      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_same_ns_dead",
          pid: 999999040,
          hostId,
          platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );
      __resetAliveProbeCountForTests();
      assert.equal(__tryRecoverStaleOpportunityLockForTests(), true);
      assert.ok(__aliveProbeCountForTests() >= 1);
      assert.equal(existsSync(lockPath), false);

      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_same_ns_live",
          pid: process.pid,
          hostId,
          platform,
          acquiredAt: new Date().toISOString(),
          owner: "cc",
        })}\n`,
      );
      assert.equal(
        __tryRecoverStaleOpportunityLockForTests({ staleMs: 0 }),
        false,
      );
      assert.equal(existsSync(lockPath), true);
      unlinkSync(lockPath);
      assert.equal(
        LOCK_PID_NAMESPACE_STATUS,
        "SAME_HOST_AND_PLATFORM_REQUIRED",
      );
    });
  });


  it("RECOVERY_LEASE_REPLACEMENT_OVERLAP_SAFE", async () => {
    await withTempRickRootAsync(async ({ rickRoot }) => {
      const storeFile = path.join(
        rickRoot,
        ".hermes",
        "memory",
        "rick-opportunity.json",
      );
      const leaseDir = `${storeFile}.lock.recovering`;
      const hostId = currentLockHostId();
      const lockModUrl = pathToFileURL(
        path.join(ROOT, "lib/opportunity-json-lock.js"),
      ).href;

      mkdirSync(path.dirname(storeFile), { recursive: true });
      mkdirSync(leaseDir);
      writeFileSync(
        path.join(leaseDir, "owner.json"),
        `${JSON.stringify({
          recoveryLeaseId: "rl_stale_S",
          pid: 999999060,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );

      // phase[0]: 0 init, 1 A paused, 2 B holds L, 3 C tried
      // [10]=C_acquired
      const sab = new SharedArrayBuffer(64);
      const view = new Int32Array(sab);

      const workerSource = `
        import { workerData, parentPort } from "node:worker_threads";
        const lock = await import(workerData.lockModUrl);
        const view = new Int32Array(workerData.sab);
        const { role, storeFile, leaseDir } = workerData;
        try {
          if (role === "B") {
            while (Atomics.load(view, 0) < 1) Atomics.wait(view, 0, 0, 200);
            lock.tryReclaimStaleRecoveryLease(storeFile);
            let live = lock.__acquireRecoveryLeaseForTests(storeFile, "cc");
            if (!live) {
              lock.tryReclaimStaleRecoveryLease(storeFile, { staleMs: 0 });
              live = lock.__acquireRecoveryLeaseForTests(storeFile, "cc");
            }
            if (!live) throw new Error("B could not acquire L");
            const liveId = live.recoveryLeaseId;
            Atomics.store(view, 0, 2);
            Atomics.notify(view, 0);
            // Hold until main signals done (phase 9).
            while (Atomics.load(view, 0) < 9) Atomics.wait(view, 0, Atomics.load(view, 0), 100);
            const cur = lock.readRecoveryLeasePayload(leaseDir);
            const still = cur.ok && cur.payload.recoveryLeaseId === liveId;
            const released = lock.releaseOwnedRecoveryLease(leaseDir, liveId, null);
            parentPort.postMessage({ ok: true, liveId, stillOwnedDuringHold: still, released });
          } else if (role === "C") {
            while (Atomics.load(view, 0) < 2) Atomics.wait(view, 0, Atomics.load(view, 0), 200);
            const got = lock.__acquireRecoveryLeaseForTests(storeFile, "cc");
            Atomics.store(view, 10, got ? 1 : 0);
            Atomics.store(view, 0, 3);
            Atomics.notify(view, 0);
            if (got) lock.releaseOwnedRecoveryLease(leaseDir, got.recoveryLeaseId, null);
            parentPort.postMessage({ ok: true, acquired: !!got });
          }
        } catch (e) {
          parentPort.postMessage({ ok: false, error: e instanceof Error ? e.message : String(e) });
        }
      `;

      const startWorker = (role) =>
        new Promise((resolve, reject) => {
          const w = new Worker(workerSource, {
            eval: true,
            type: "module",
            workerData: { sab, lockModUrl, storeFile, leaseDir, role },
          });
          w.on("message", resolve);
          w.on("error", reject);
          w.on("exit", (code) => {
            if (code !== 0) reject(new Error(`worker ${role} exit ${code}`));
          });
        });

      const bP = startWorker("B");
      const cP = startWorker("C");

      // Main thread = contender A.
      const lock = await import(lockModUrl);
      try {
        lock.__setRecoveryTestHooksForTests({
          beforeRecoveryLeaseOwnershipTransition: () => {
            Atomics.store(view, 0, 1);
            Atomics.notify(view, 0);
            while (Atomics.load(view, 0) < 3) {
              Atomics.wait(view, 0, Atomics.load(view, 0), 100);
            }
          },
        });
        const reclaim = lock.tryReclaimStaleRecoveryLease(storeFile);
        assert.equal(reclaim, false, "A must not reclaim live replacement L");
      } finally {
        lock.__clearRecoveryTestHooksForTests();
      }

      assert.equal(Atomics.load(view, 10), 0, "C must not have acquired");
      Atomics.store(view, 0, 9);
      Atomics.notify(view, 0);

      const [bRes, cRes] = await Promise.all([bP, cP]);
      assert.equal(bRes.ok, true, bRes.error || "B");
      assert.equal(cRes.ok, true, cRes.error || "C");
      assert.equal(cRes.acquired, false);
      assert.equal(bRes.stillOwnedDuringHold, true);
      assert.equal(bRes.released, true);
      assert.equal(existsSync(leaseDir), false);

      const next = __acquireRecoveryLeaseForTests("cc");
      assert.ok(next);
      assert.equal(
        __releaseOwnedRecoveryLeaseForTests(next.recoveryLeaseId, null),
        true,
      );
      assert.equal(RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS, 1);
    });
  });

  it("RECOVERY_LEASE_MULTI_CONTENDER_SINGLE_OWNER", async () => {
    await withTempRickRootAsync(async ({ rickRoot }) => {
      const storeFile = path.join(
        rickRoot,
        ".hermes",
        "memory",
        "rick-opportunity.json",
      );
      const lockPath = opportunityJsonLockPath(storeFile);
      const leaseDir = `${storeFile}.lock.recovering`;
      const hostId = currentLockHostId();
      const lockModUrl = pathToFileURL(
        path.join(ROOT, "lib/opportunity-json-lock.js"),
      ).href;

      mkdirSync(path.dirname(storeFile), { recursive: true });
      writeFileSync(
        lockPath,
        `${JSON.stringify({
          lockId: "lk_multi_stale",
          pid: 999999070,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );
      mkdirSync(leaseDir);
      writeFileSync(
        path.join(leaseDir, "owner.json"),
        `${JSON.stringify({
          recoveryLeaseId: "rl_multi_stale",
          pid: 999999071,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );

      const sab = new SharedArrayBuffer(8);
      const counters = new Int32Array(sab);
      const n = 8;
      const holdMs = 30;
      const source = `
        import { workerData, parentPort } from "node:worker_threads";
        const lock = await import(workerData.lockModUrl);
        lock.__bindRecoveryCriticalSectionCounterForTests(workerData.sab);
        try {
          lock.withOpportunityJsonLockSync(workerData.storeFile, () => {
            const end = Date.now() + workerData.holdMs;
            while (Date.now() < end) { /* hold */ }
          });
          parentPort.postMessage({ ok: true });
        } catch (e) {
          parentPort.postMessage({
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      `;
      const results = await Promise.all(
        Array.from({ length: n }, () =>
          new Promise((resolve, reject) => {
            const w = new Worker(source, {
              eval: true,
              type: "module",
              workerData: { sab, storeFile, lockModUrl, holdMs },
            });
            w.on("message", resolve);
            w.on("error", reject);
            w.on("exit", (code) => {
              if (code !== 0) reject(new Error(`multi worker exit ${code}`));
            });
          }),
        ),
      );
      for (const r of results) {
        assert.equal(r.ok, true, r.error || "worker failed");
      }
      assert.ok(
        Atomics.load(counters, 1) <= RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS,
      );
      assert.equal(existsSync(leaseDir), false);
      assert.equal(existsSync(lockPath), false);
    });
  });

  it("RECOVERY_LEASE_POST_REVALIDATION_REPLACEMENT_SAFE", () => {
    withTempRickRoot(() => {
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      const hostId = currentLockHostId();
      __plantRecoveryLeaseForTests({
        recoveryLeaseId: "rl_stale_S",
        pid: 999999090,
        hostId,
        platform: process.platform,
        acquiredAt: new Date(Date.now() - 120000).toISOString(),
        owner: "cc",
      });

      let liveId = null;
      try {
        __setRecoveryTestHooksForTests({
          afterSecondRevalidationBeforeRename: () => {
            __clearRecoveryTestHooksForTests();
            assert.equal(__tryReclaimStaleRecoveryLeaseForTests(), true);
            const live = __acquireRecoveryLeaseForTests("cc");
            assert.ok(live);
            liveId = live.recoveryLeaseId;
          },
        });
        const aResult = __tryReclaimStaleRecoveryLeaseForTests();
        assert.equal(aResult, false);
        assert.ok(liveId);
        const owner = __readRecoveryLeasePayloadForTests();
        const tombs = __listRecoveryTombPathsForTests();
        const liveInOwner =
          owner.ok && owner.payload.recoveryLeaseId === liveId;
        const liveInTomb = tombs.some((t) => {
          const c = __classifyRecoveryTombForTests(t);
          return (
            c.class === TOMB_CLASS.LIVE_SAME_NAMESPACE_OWNER &&
            c.payload?.recoveryLeaseId === liveId
          );
        });
        assert.ok(liveInOwner || liveInTomb, "L must remain recoverable");
        if (liveInTomb && !liveInOwner) {
          const r = __reconcileRecoveryTombsForTests({ reclaimDead: false });
          assert.equal(r.restoredLiveId, null);
          assert.equal(r.blocked, true);
          assert.equal(__readRecoveryLeasePayloadForTests().ok, false);
          assert.equal(LIVE_TOMB_RESTORATION, false);
        } else {
          assert.equal(
            __readRecoveryLeasePayloadForTests().payload.recoveryLeaseId,
            liveId,
          );
        }
      } finally {
        __clearRecoveryTestHooksForTests();
        if (liveId) {
          __releaseOwnedRecoveryLeaseForTests(liveId, null);
        }
      }
      assert.equal(existsSync(leasePath), false);
    });
  });

  it("RECOVERY_TOMB_LIVE_OWNER_NOT_DELETED", () => {
    withTempRickRoot(() => {
      const hostId = currentLockHostId();
      const liveId = "rl_live_L";
      __plantRecoveryTombForTests(
        "rl_stale_S",
        {
          recoveryLeaseId: liveId,
          pid: process.pid,
          hostId,
          platform: process.platform,
          acquiredAt: new Date().toISOString(),
          owner: "cc",
        },
        { removeOwnerJson: true },
      );
      assert.equal(__readRecoveryLeasePayloadForTests().ok, false);
      const tombsBefore = __listRecoveryTombPathsForTests();
      assert.equal(tombsBefore.length, 1);
      assert.equal(
        __classifyRecoveryTombForTests(tombsBefore[0]).class,
        TOMB_CLASS.LIVE_SAME_NAMESPACE_OWNER,
      );

      const reclaimed = __reclaimEmptyOrTombOnlyDirForTests(0);
      assert.equal(reclaimed, false);
      assert.equal(__readRecoveryLeasePayloadForTests().ok, false);
      const tombsAfter = __listRecoveryTombPathsForTests();
      assert.equal(tombsAfter.length, 1);
      assert.equal(
        __classifyRecoveryTombForTests(tombsAfter[0]).payload.recoveryLeaseId,
        liveId,
      );
      const got = __acquireRecoveryLeaseForTests("cc");
      assert.equal(got, null);
      assert.equal(__releaseOwnedRecoveryLeaseForTests(liveId, null), true);
    });
  });

  it("RECOVERY_TOMBED_LIVE_HOLDER_RELEASE_SAFE", () => {
    withTempRickRoot(() => {
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      const live = __acquireRecoveryLeaseForTests("cc");
      assert.ok(live);
      const liveId = live.recoveryLeaseId;

      const ownerFile = recoveryLeaseOwnerPath(leasePath);
      const tomb = __allocateUniqueTombPathForTests("rl_stale_S");
      renameSync(ownerFile, tomb);
      assert.equal(existsSync(ownerFile), false);
      assert.equal(
        __classifyRecoveryTombForTests(tomb).payload.recoveryLeaseId,
        liveId,
      );

      assert.equal(__releaseOwnedRecoveryLeaseForTests(liveId, null), true);
      assert.equal(existsSync(tomb), false);
      assert.equal(existsSync(leasePath), false);

      const d = __acquireRecoveryLeaseForTests("cc");
      assert.ok(d);
      assert.equal(
        __releaseOwnedRecoveryLeaseForTests(d.recoveryLeaseId, null),
        true,
      );
    });
  });

  it("RECOVERY_TOMB_FOREIGN_ID_FAILS_CLOSED", () => {
    withTempRickRoot(() => {
      const foreignPlat = process.platform === "linux" ? "win32" : "linux";
      const tomb = __plantRecoveryTombForTests("foreign", {
        recoveryLeaseId: "rl_foreign",
        pid: 999999091,
        hostId: currentLockHostId(),
        platform: foreignPlat,
        acquiredAt: new Date(Date.now() - 120000).toISOString(),
        owner: "cc",
      });
      assert.equal(
        __classifyRecoveryTombForTests(tomb).class,
        TOMB_CLASS.FOREIGN_NAMESPACE_OWNER,
      );
      __resetAliveProbeCountForTests();
      const r = __reconcileRecoveryTombsForTests({ reclaimDead: true });
      assert.equal(existsSync(tomb), true);
      assert.equal(__aliveProbeCountForTests(), 0);
      assert.equal(r.blocked, true);
      assert.equal(__reclaimEmptyOrTombOnlyDirForTests(0), false);
      assert.equal(existsSync(tomb), true);
    });
  });

  it("RECOVERY_TOMB_LIVE_ID_RESTORED_OR_PRESERVED", () => {
    withTempRickRoot(() => {
      const tomb = __plantRecoveryTombForTests("live", {
        recoveryLeaseId: "rl_live_preserve",
        pid: process.pid,
        hostId: currentLockHostId(),
        platform: process.platform,
        acquiredAt: new Date().toISOString(),
        owner: "cc",
      });
      const r = __reconcileRecoveryTombsForTests({ reclaimDead: false });
      assert.equal(r.restoredLiveId, null);
      assert.equal(r.blocked, true);
      assert.equal(__readRecoveryLeasePayloadForTests().ok, false);
      assert.equal(existsSync(tomb), true);
      assert.equal(LIVE_TOMB_IS_AUTHORITATIVE, true);
      assert.equal(LIVE_TOMB_RESTORATION, false);
      assert.equal(
        __releaseOwnedRecoveryLeaseForTests("rl_live_preserve", null),
        true,
      );
    });
  });

  it("RECOVERY_TOMB_DEAD_ID_RECOVERABLE", () => {
    withTempRickRoot(() => {
      const tomb = __plantRecoveryTombForTests("dead", {
        recoveryLeaseId: "rl_dead",
        pid: 999999092,
        hostId: currentLockHostId(),
        platform: process.platform,
        acquiredAt: new Date(Date.now() - 120000).toISOString(),
        owner: "cc",
      });
      assert.equal(
        __classifyRecoveryTombForTests(tomb).class,
        TOMB_CLASS.DEAD_SAME_NAMESPACE_OWNER,
      );
      assert.equal(__reclaimEmptyOrTombOnlyDirForTests(0), true);
      assert.equal(existsSync(__opportunityStoreRecoveryLeasePathForTests()), false);
    });
  });

  it("RECOVERY_TOMB_MALFORMED_RECENT_NOT_DELETED", () => {
    withTempRickRoot(() => {
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      mkdirSync(leasePath, { recursive: true });
      const tomb = path.join(
        leasePath,
        "owner.dead.malformed_recent.claim_test",
      );
      writeFileSync(tomb, "{not-json\n", "utf8");
      assert.equal(
        __classifyRecoveryTombForTests(tomb).class,
        TOMB_CLASS.MALFORMED_RECENT,
      );
      const r = __reconcileRecoveryTombsForTests({
        staleMs: OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS,
        reclaimDead: true,
      });
      assert.equal(existsSync(tomb), true);
      assert.equal(r.blocked, true);
      assert.equal(__reclaimEmptyOrTombOnlyDirForTests(0), false);
      assert.equal(existsSync(tomb), true);
    });
  });

  it("RECOVERY_TOMB_MALFORMED_STALE_RECOVERABLE", () => {
    withTempRickRoot(() => {
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      mkdirSync(leasePath, { recursive: true });
      const tomb = path.join(
        leasePath,
        "owner.dead.malformed_stale.claim_test",
      );
      writeFileSync(tomb, "{not-json\n", "utf8");
      const past =
        (Date.now() - OPPORTUNITY_JSON_RECOVERY_LEASE_STALE_MS - 5000) / 1000;
      utimesSync(tomb, past, past);
      assert.equal(
        __classifyRecoveryTombForTests(tomb).class,
        TOMB_CLASS.MALFORMED_STALE,
      );
      assert.equal(__reclaimEmptyOrTombOnlyDirForTests(0), true);
      assert.equal(existsSync(leasePath), false);
    });
  });

  it("RECOVERY_RELEASE_OWNER_MOVES_TO_TOMB_SAFE", () => {
    withTempRickRoot(() => {
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      const live = __acquireRecoveryLeaseForTests("cc");
      assert.ok(live);
      const liveId = live.recoveryLeaseId;
      const ownerFile = recoveryLeaseOwnerPath(leasePath);

      try {
        __setRecoveryTestHooksForTests({
          beforeReleaseUnlinkOwner: () => {
            if (existsSync(ownerFile)) {
              const tomb = __allocateUniqueTombPathForTests("rl_stale_S");
              renameSync(ownerFile, tomb);
            }
          },
        });
        assert.equal(__releaseOwnedRecoveryLeaseForTests(liveId, null), true);
      } finally {
        __clearRecoveryTestHooksForTests();
      }
      assert.equal(existsSync(leasePath), false);
      assert.equal(__listRecoveryTombPathsForTests().length, 0);
      const d = __acquireRecoveryLeaseForTests("cc");
      assert.ok(d);
      assert.equal(
        __releaseOwnedRecoveryLeaseForTests(d.recoveryLeaseId, null),
        true,
      );
    });
  });

  it("RECOVERY_LIVE_TOMB_NEVER_RESTORED", () => {
    withTempRickRoot(() => {
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      const liveId = "rl_never_restore";
      const tomb = __plantRecoveryTombForTests("live", {
        recoveryLeaseId: liveId,
        pid: process.pid,
        hostId: currentLockHostId(),
        platform: process.platform,
        acquiredAt: new Date().toISOString(),
        owner: "cc",
      });
      const r = __reconcileRecoveryTombsForTests({ reclaimDead: true });
      assert.equal(r.restoredLiveId, null);
      assert.equal(r.blocked, true);
      assert.equal(existsSync(recoveryLeaseOwnerPath(leasePath)), false);
      assert.equal(existsSync(tomb), true);
      assert.equal(__acquireRecoveryLeaseForTests("cc"), null);
      assert.equal(__releaseOwnedRecoveryLeaseForTests(liveId, null), true);
      assert.equal(existsSync(leasePath), false);
      const d = __acquireRecoveryLeaseForTests("cc");
      assert.ok(d);
      assert.equal(
        __releaseOwnedRecoveryLeaseForTests(d.recoveryLeaseId, null),
        true,
      );
      assert.equal(LIVE_TOMB_RESTORATION, false);
      assert.equal(TOMB_PATH_REUSE, false);
    });
  });

  it("RECOVERY_TOMB_CLAIM_PATH_UNIQUE", () => {
    withTempRickRoot(() => {
      const leasePath = __opportunityStoreRecoveryLeasePathForTests();
      mkdirSync(leasePath, { recursive: true });
      const paths = new Set();
      for (let i = 0; i < 20; i++) {
        const p = __allocateUniqueTombPathForTests("rl_same_S");
        assert.ok(!paths.has(p), `duplicate tomb path ${p}`);
        paths.add(p);
        writeFileSync(p, "{}\n", "utf8");
      }
      assert.equal(paths.size, 20);
      assert.equal(TOMB_PATH_REUSE, false);
      const a = allocateUniqueTombPath(leasePath, "rl_abc");
      const b = allocateUniqueTombPath(leasePath, "rl_abc");
      assert.notEqual(a, b);
    });
  });

  it("RECOVERY_TOMB_NO_REPLACEMENT_OVERWRITE", () => {
    withTempRickRoot(() => {
      const hostId = currentLockHostId();
      // Existing UNIQUE tomb with LIVE identity A — must not be overwritten.
      const existing = __plantRecoveryTombForTests(
        "rl_S",
        {
          recoveryLeaseId: "rl_existing_A",
          pid: process.pid,
          hostId,
          platform: process.platform,
          acquiredAt: new Date().toISOString(),
          owner: "cc",
        },
        { removeOwnerJson: false },
      );
      __plantRecoveryLeaseForTests({
        recoveryLeaseId: "rl_S",
        pid: 999999095,
        hostId,
        platform: process.platform,
        acquiredAt: new Date(Date.now() - 120000).toISOString(),
        owner: "cc",
      });
      const before = readFileSync(existing, "utf8");
      try {
        __setRecoveryTestHooksForTests({
          selectTombPath: () => existing,
        });
        // Reclaim must remint a different path (not overwrite existing LIVE tomb).
        const reclaimed = __tryReclaimStaleRecoveryLeaseForTests();
        assert.equal(reclaimed, false); // live tomb blocks empty rmdir
      } finally {
        __clearRecoveryTestHooksForTests();
      }
      assert.equal(readFileSync(existing, "utf8"), before);
      const last = __lastClaimedTombPathForTests();
      assert.ok(last);
      assert.notEqual(last, existing);
      // Cleanup via releasing the live tomb identity.
      assert.equal(
        __releaseOwnedRecoveryLeaseForTests("rl_existing_A", null),
        true,
      );
    });
  });

  it("RECOVERY_TOMB_MULTI_CONTENDER_SAFE", async () => {
    await withTempRickRootAsync(async ({ rickRoot }) => {
      const storeFile = path.join(
        rickRoot,
        ".hermes",
        "memory",
        "rick-opportunity.json",
      );
      const leaseDir = `${storeFile}.lock.recovering`;
      const hostId = currentLockHostId();
      const lockModUrl = pathToFileURL(
        path.join(ROOT, "lib/opportunity-json-lock.js"),
      ).href;

      mkdirSync(path.dirname(storeFile), { recursive: true });
      mkdirSync(leaseDir);
      writeFileSync(
        path.join(leaseDir, "owner.json"),
        `${JSON.stringify({
          recoveryLeaseId: "rl_stale_S",
          pid: 999999093,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );

      const sab = new SharedArrayBuffer(64);
      const view = new Int32Array(sab);
      const holderSab = new SharedArrayBuffer(8);

      const workerSource = `
        import { workerData, parentPort } from "node:worker_threads";
        const lock = await import(workerData.lockModUrl);
        const view = new Int32Array(workerData.sab);
        const holders = new Int32Array(workerData.holderSab);
        const { role, storeFile, leaseDir } = workerData;
        try {
          if (role === "B") {
            while (Atomics.load(view, 0) < 1) Atomics.wait(view, 0, 0, 200);
            lock.tryReclaimStaleRecoveryLease(storeFile);
            let live = lock.__acquireRecoveryLeaseForTests(storeFile, "cc");
            if (!live) {
              lock.tryReclaimStaleRecoveryLease(storeFile, { staleMs: 0 });
              live = lock.__acquireRecoveryLeaseForTests(storeFile, "cc");
            }
            if (!live) throw new Error("B no L");
            const liveId = live.recoveryLeaseId;
            const cur = Atomics.add(holders, 0, 1) + 1;
            let max = Atomics.load(holders, 1);
            while (cur > max) {
              const prev = Atomics.compareExchange(holders, 1, max, cur);
              if (prev === max) break;
              max = Atomics.load(holders, 1);
            }
            Atomics.store(view, 0, 2);
            Atomics.notify(view, 0);
            while (Atomics.load(view, 0) < 3) Atomics.wait(view, 0, Atomics.load(view, 0), 100);
            const released = lock.releaseOwnedRecoveryLease(leaseDir, liveId, null);
            Atomics.add(holders, 0, -1);
            Atomics.store(view, 0, 9);
            Atomics.notify(view, 0);
            parentPort.postMessage({ ok: true, liveId, released });
          } else if (role === "C") {
            while (Atomics.load(view, 0) < 2) Atomics.wait(view, 0, 0, 200);
            Atomics.wait(view, 0, 2, 50);
            const reclaimed = lock.__reclaimEmptyOrTombOnlyDirForTests(storeFile, 0);
            const got = lock.__acquireRecoveryLeaseForTests(storeFile, "cc");
            Atomics.store(view, 0, 3);
            Atomics.notify(view, 0);
            if (got) {
              Atomics.add(holders, 0, 1);
              lock.releaseOwnedRecoveryLease(leaseDir, got.recoveryLeaseId, null);
              Atomics.add(holders, 0, -1);
            }
            parentPort.postMessage({
              ok: true,
              reclaimed,
              acquired: !!got,
            });
          }
        } catch (e) {
          parentPort.postMessage({
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      `;

      const startWorker = (role) =>
        new Promise((resolve, reject) => {
          const w = new Worker(workerSource, {
            eval: true,
            type: "module",
            workerData: { sab, holderSab, lockModUrl, storeFile, leaseDir, role },
          });
          w.on("message", resolve);
          w.on("error", reject);
          w.on("exit", (code) => {
            if (code !== 0) reject(new Error(`worker ${role} exit ${code}`));
          });
        });

      const bP = startWorker("B");
      const cP = startWorker("C");

      const lock = await import(lockModUrl);
      try {
        lock.__setRecoveryTestHooksForTests({
          afterSecondRevalidationBeforeRename: () => {
            Atomics.store(view, 0, 1);
            Atomics.notify(view, 0);
            while (Atomics.load(view, 0) < 2) {
              Atomics.wait(view, 0, Atomics.load(view, 0), 100);
            }
          },
        });
        lock.tryReclaimStaleRecoveryLease(storeFile);
      } finally {
        lock.__clearRecoveryTestHooksForTests();
      }

      while (Atomics.load(view, 0) < 9) {
        Atomics.wait(view, 0, Atomics.load(view, 0), 100);
      }
      const [bRes, cRes] = await Promise.all([bP, cP]);
      assert.equal(bRes.ok, true, bRes.error || "B");
      assert.equal(cRes.ok, true, cRes.error || "C");
      assert.equal(cRes.acquired, false);
      assert.equal(bRes.released, true);
      assert.ok(Atomics.load(new Int32Array(holderSab), 1) <= 1);

      const d = __acquireRecoveryLeaseForTests("cc");
      assert.ok(d);
      assert.equal(
        __releaseOwnedRecoveryLeaseForTests(d.recoveryLeaseId, null),
        true,
      );
      assert.equal(existsSync(leaseDir), false);
      assert.equal(RECOVERY_LEASE_MAX_CONCURRENT_HOLDERS, 1);
    });
  });

  it("RECOVERY_TOMB_MULTI_CONTENDER_ACTUAL_MAX_HOLDERS", async () => {
    await withTempRickRootAsync(async ({ rickRoot }) => {
      const storeFile = path.join(
        rickRoot,
        ".hermes",
        "memory",
        "rick-opportunity.json",
      );
      const leaseDir = `${storeFile}.lock.recovering`;
      const hostId = currentLockHostId();
      const lockModUrl = pathToFileURL(
        path.join(ROOT, "lib/opportunity-json-lock.js"),
      ).href;

      mkdirSync(path.dirname(storeFile), { recursive: true });
      mkdirSync(leaseDir);
      writeFileSync(
        path.join(leaseDir, "owner.json"),
        `${JSON.stringify({
          recoveryLeaseId: "rl_multi_stale_holders",
          pid: 999999096,
          hostId,
          platform: process.platform,
          acquiredAt: new Date(Date.now() - 120000).toISOString(),
          owner: "cc",
        })}\n`,
      );

      const holderSab = new SharedArrayBuffer(16);
      const holders = new Int32Array(holderSab);
      const n = 8;
      const holdMs = 40;

      const source = `
        import { workerData, parentPort } from "node:worker_threads";
        const lock = await import(workerData.lockModUrl);
        const holders = new Int32Array(workerData.holderSab);
        try {
          let live = null;
          const deadline = Date.now() + 4000;
          while (!live && Date.now() < deadline) {
            lock.tryReclaimStaleRecoveryLease(workerData.storeFile);
            live = lock.__acquireRecoveryLeaseForTests(workerData.storeFile, "cc");
            if (!live) {
              Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
            }
          }
          if (!live) throw new Error("no lease");
          const cur = Atomics.add(holders, 0, 1) + 1;
          let max = Atomics.load(holders, 1);
          while (cur > max) {
            const prev = Atomics.compareExchange(holders, 1, max, cur);
            if (prev === max) break;
            max = Atomics.load(holders, 1);
          }
          const end = Date.now() + workerData.holdMs;
          while (Date.now() < end) { /* hold lease */ }
          const released = lock.releaseOwnedRecoveryLease(
            workerData.leaseDir,
            live.recoveryLeaseId,
            null,
          );
          Atomics.add(holders, 0, -1);
          parentPort.postMessage({ ok: true, released, id: live.recoveryLeaseId });
        } catch (e) {
          parentPort.postMessage({
            ok: false,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      `;

      const results = await Promise.all(
        Array.from({ length: n }, () =>
          new Promise((resolve, reject) => {
            const w = new Worker(source, {
              eval: true,
              type: "module",
              workerData: { holderSab, storeFile, leaseDir, lockModUrl, holdMs },
            });
            w.on("message", resolve);
            w.on("error", reject);
            w.on("exit", (code) => {
              if (code !== 0) reject(new Error(`holder worker exit ${code}`));
            });
          }),
        ),
      );
      for (const r of results) {
        assert.equal(r.ok, true, r.error || "worker failed");
        assert.equal(r.released, true);
      }
      assert.equal(
        Atomics.load(holders, 1),
        1,
        `RECOVERY_TOMB_MULTI_CONTENDER_ACTUAL_MAX_HOLDERS expected 1 got ${Atomics.load(holders, 1)}`,
      );
      assert.equal(
        Atomics.load(holders, 0),
        0,
        "RECOVERY_TOMB_MULTI_CONTENDER_FINAL_ACTIVE_HOLDERS",
      );
      assert.equal(existsSync(leaseDir), false);
      const d = __acquireRecoveryLeaseForTests("cc");
      assert.ok(d);
      assert.equal(
        __releaseOwnedRecoveryLeaseForTests(d.recoveryLeaseId, null),
        true,
      );
    });
  });


  it("A36: tests=0 can never report PASS", () => {
    const r = classifyControlCenterTestVerdict({
      processOk: true,
      counts: { pass: 0, fail: 0, tests: 0, interrupted: false },
    });
    assert.notEqual(r.verdict, "PASS");
    assert.equal(r.verdict, "NO_TESTS_RAN");
  });
});
