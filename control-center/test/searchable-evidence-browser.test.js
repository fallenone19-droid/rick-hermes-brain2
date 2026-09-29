/**
 * Roadmap Item #9 Slice-1 — Searchable Evidence Browser tests.
 * Covers discovery failure classes, not just happy-path rendering.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withTestServer, login, httpRequest, cleanupDir } from "./helpers.js";
import { closeDb, runMigrations, getDbInternal } from "../lib/db.js";
import { writeAudit } from "../lib/audit.js";
import { recordActivity } from "../lib/activity.js";
import {
  listEvidence,
  getEvidence,
  clampPageSize,
  redactEvidenceValue,
  encodeEvidenceCursor,
  decodeEvidenceCursor,
  CLASSIFICATION,
  EVIDENCE_BROWSER_WALLS,
  resolveSourceQueryPlan,
} from "../lib/evidence-browser.js";
import {
  evidenceListPageHtml,
  evidenceDetailPageHtml,
} from "../lib/evidence-browser-pages.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EVIDENCE_JS = readFileSync(
  path.join(ROOT, "lib/evidence-browser.js"),
  "utf8",
);
const PAGES_JS = readFileSync(
  path.join(ROOT, "lib/evidence-browser-pages.js"),
  "utf8",
);
const SERVER_JS = readFileSync(path.join(ROOT, "server.js"), "utf8");

function withTempDb(fn, { allowV3 = false } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-ev-"));
  const prev = process.env.CONTROL_CENTER_DATA_DIR;
  const prevDdl = process.env.RICK_TI_D6B_LIVE_DDL;
  process.env.CONTROL_CENTER_DATA_DIR = dir;
  process.env.RICK_C4_ALLOW_RAW_GETDB = "1";
  if (allowV3) process.env.RICK_TI_D6B_LIVE_DDL = "1";
  else delete process.env.RICK_TI_D6B_LIVE_DDL;
  closeDb();
  try {
    runMigrations(allowV3 ? { allowTenantSchemaV3: true } : {});
    return fn(dir);
  } finally {
    closeDb();
    cleanupDir(dir);
    if (prev === undefined) delete process.env.CONTROL_CENTER_DATA_DIR;
    else process.env.CONTROL_CENTER_DATA_DIR = prev;
    if (prevDdl === undefined) delete process.env.RICK_TI_D6B_LIVE_DDL;
    else process.env.RICK_TI_D6B_LIVE_DDL = prevDdl;
    delete process.env.RICK_C4_ALLOW_RAW_GETDB;
  }
}

function seedCore() {
  writeAudit({
    actor: "michael",
    action: "TEST_ACTION",
    target: "tgt-1",
    detail: "plain detail",
    ip: "127.0.0.1",
  });
  recordActivity({
    kind: "test.kind",
    summary: "hello activity",
    detail: { note: "ok" },
    projectId: "proj-1",
    taskId: "task-1",
    status: "done",
  });
  const db = getDbInternal();
  db.prepare(
    `INSERT INTO task_transitions
     (transition_id, task_id, old_state, new_state, actor, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "ttr_seed1",
    "task-1",
    "inbox",
    "active",
    "michael",
    "test",
    "2026-09-29T10:00:00.000Z",
  );
  db.prepare(
    `INSERT INTO wake_intents (
      id, event_id, event_type, resource_type, resource_id, dedupe_key,
      payload, tenant_bind_key, target_key, state, attempt_count,
      claim_token, claim_owner_instance_id, claim_expires_at, coalesce_count,
      created_at, claimed_at, completed_at, last_error, result_ref
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "wintent_seed1",
    "evt_seed1",
    "OPPORTUNITY_INTAKE_CREATED",
    "opportunity",
    "opp_seed1",
    "dedupe_seed1",
    JSON.stringify({ marker: true }),
    "LEGACY_UNBOUND:",
    "cc.wake.opportunity_intake_evaluator.v1",
    "COMPLETED",
    1,
    "claim_token_secret_value_ABCDEF123456",
    "owner_instance_xyz_should_hide",
    null,
    0,
    "2026-09-29T11:00:00.000Z",
    "2026-09-29T11:00:01.000Z",
    "2026-09-29T11:00:02.000Z",
    null,
    "evt_seed1",
  );
  db.prepare(
    `INSERT INTO wake_evaluation_results
     (event_id, wake_intent_id, result_json, completed_at, tenant_bind_key, target_key)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    "evt_seed1",
    "wintent_seed1",
    JSON.stringify({
      eventId: "evt_seed1",
      opportunityId: "opp_seed1",
      tenantBindKey: "LEGACY_UNBOUND:",
      targetKey: "cc.wake.opportunity_intake_evaluator.v1",
      authorityGranted: false,
      OPENAI_API_KEY: "sk-should-never-render-1234567890",
      nested: { api_key: "nested-secret-value-abcdefgh" },
    }),
    "2026-09-29T11:00:02.000Z",
    "LEGACY_UNBOUND:",
    "cc.wake.opportunity_intake_evaluator.v1",
  );
}

describe("Item #9 Slice-1 Evidence Browser — walls & purity", () => {
  it("1. adapter module has no mutating SQL verbs", () => {
    assert.equal(/\bINSERT\s+INTO\b/i.test(EVIDENCE_JS), false);
    assert.equal(/\bUPDATE\s+\w+/i.test(EVIDENCE_JS), false);
    assert.equal(/\bDELETE\s+FROM\b/i.test(EVIDENCE_JS), false);
    assert.match(EVIDENCE_JS, /SELECT /);
  });

  it("12. authority walls frozen on module", () => {
    assert.equal(EVIDENCE_BROWSER_WALLS.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(
      EVIDENCE_BROWSER_WALLS.LIVE_AUTHORITY_DECISION_D,
      "NOT_AUTHORIZED",
    );
    assert.equal(EVIDENCE_BROWSER_WALLS.HOURLY_UNATTENDED_POLLING, "OFF");
    assert.equal(EVIDENCE_BROWSER_WALLS.EVIDENCE_MUTATION, "NO");
    assert.equal(EVIDENCE_BROWSER_WALLS.FTS, "NO");
    assert.equal(EVIDENCE_BROWSER_WALLS.ROADMAP_ITEM_10_STARTED, "NO");
    assert.equal(EVIDENCE_BROWSER_WALLS.ROADMAP_ITEM_11_STARTED, "NO");
    assert.equal(EVIDENCE_BROWSER_WALLS.ROADMAP_ITEM_4, "PARKED");
    assert.equal(
      EVIDENCE_BROWSER_WALLS.TENANT_SCOPE_SCHEMA_SKEW_FAIL_OPEN,
      "REPAIRED",
    );
  });

  it("pages escape evidence values and label DESCRIPTIVE_UI", () => {
    assert.match(PAGES_JS, /escapeHtml/);
    assert.match(PAGES_JS, /DESCRIPTIVE_UI/);
    assert.match(PAGES_JS, /LIVE_PROJECTION/);
    assert.match(PAGES_JS, /DURABLE_EVIDENCE/);
    assert.doesNotMatch(PAGES_JS, /innerHTML\s*=/);
  });

  it("server wires GET-only /evidence routes", () => {
    assert.match(SERVER_JS, /p === "\/evidence"/);
    assert.match(SERVER_JS, /Evidence Browser is read-only/);
    assert.match(SERVER_JS, /method !== "GET"/);
  });
});

describe("Item #9 Slice-1 Evidence Browser — unit adapters", () => {
  it("3. redacts claim_token, claim_owner_instance_id, api keys", () => {
    withTempDb(() => {
      seedCore();
      const detail = getEvidence("wake_intents", "wintent_seed1", {
        binding: "LEGACY_UNBOUND",
        tenantId: null,
      });
      assert.equal(detail.notFound, false);
      const text = JSON.stringify(detail.record);
      assert.equal(
        text.includes("claim_token_secret_value_ABCDEF123456"),
        false,
      );
      assert.equal(text.includes("owner_instance_xyz_should_hide"), false);
      assert.match(text, /\[REDACTED\]/);

      const evalDetail = getEvidence("wake_evaluation_results", "evt_seed1", {
        binding: "LEGACY_UNBOUND",
        tenantId: null,
      });
      const et = JSON.stringify(evalDetail.record);
      assert.equal(et.includes("sk-should-never-render"), false);
      assert.equal(et.includes("nested-secret-value"), false);

      const nested = redactEvidenceValue({
        claim_token: "abc",
        claim_owner_instance_id: "owner",
        OPENAI_API_KEY: "sk-xxxxxxxxxxxxxxxx",
        api_key: "yyyyyyyyyyyyyyyy",
        safe: "ok",
      });
      assert.equal(nested.claim_token, "[REDACTED]");
      assert.equal(nested.claim_owner_instance_id, "[REDACTED]");
      assert.equal(nested.OPENAI_API_KEY, "[REDACTED]");
      assert.equal(nested.api_key, "[REDACTED]");
      assert.equal(nested.safe, "ok");
    });
  });

  it("4. XSS payloads are escaped in HTML", () => {
    withTempDb(() => {
      seedCore();
      const evil = `<script>alert("xss")</script>`;
      recordActivity({
        kind: "xss.kind",
        summary: evil,
        detail: { html: evil, result_json: evil },
      });
      const list = listEvidence(
        { source_type: "activity_events", kind: "xss.kind" },
        { binding: "LEGACY_UNBOUND", tenantId: null },
      );
      assert.ok(list.items.length >= 1);
      const html = evidenceListPageHtml({
        listResult: list,
        filters: { kind: "xss.kind", source_type: "activity_events" },
      });
      assert.equal(html.includes("<script>alert"), false);
      assert.match(html, /&lt;script&gt;/);

      const id = list.items[0].id;
      const detail = getEvidence("activity_events", id, {
        binding: "LEGACY_UNBOUND",
        tenantId: null,
      });
      const dhtml = evidenceDetailPageHtml({
        detailResult: detail,
        sourceType: "activity_events",
        id,
      });
      assert.equal(dhtml.includes("<script>alert"), false);
      assert.match(dhtml, /&lt;script&gt;/);
    });
  });

  it("5. malformed JSON detail does not throw", () => {
    withTempDb(() => {
      seedCore();
      getDbInternal()
        .prepare(
          `INSERT INTO activity_events (event_id, kind, summary, detail_json, created_at, project_id, task_id, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          "cc_act_badjson",
          "bad.json",
          "bad",
          "{not-json",
          "2026-09-29T12:00:00.000Z",
          null,
          null,
          null,
        );
      const detail = getEvidence("activity_events", "cc_act_badjson", {
        binding: "LEGACY_UNBOUND",
        tenantId: null,
      });
      assert.equal(detail.notFound, false);
      assert.equal(detail.record.detail._parseError, true);
    });
  });

  it("6. pagination clamps default 50 max 100; keyset continues", () => {
    assert.equal(clampPageSize(undefined), 50);
    assert.equal(clampPageSize(0), 50);
    assert.equal(clampPageSize(999), 100);
    assert.equal(clampPageSize(25), 25);

    withTempDb(() => {
      seedCore();
      const db = getDbInternal();
      for (let i = 0; i < 60; i++) {
        const mm = String(i % 60).padStart(2, "0");
        const ts = `2026-09-28T10:${mm}:00.000Z`;
        db.prepare(
          `INSERT INTO activity_events (event_id, kind, summary, detail_json, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(`cc_act_page_${i}`, "page.kind", `row ${i}`, null, ts);
      }
      const page1 = listEvidence(
        { source_type: "activity_events", kind: "page.kind", limit: 50 },
        { binding: "LEGACY_UNBOUND", tenantId: null },
      );
      assert.equal(page1.items.length, 50);
      assert.ok(page1.nextCursor);
      const page2 = listEvidence(
        {
          source_type: "activity_events",
          kind: "page.kind",
          limit: 50,
          cursor: page1.nextCursor,
        },
        { binding: "LEGACY_UNBOUND", tenantId: null },
      );
      assert.ok(page2.items.length >= 10);
      const ids1 = new Set(page1.items.map((x) => x.id));
      for (const it of page2.items) {
        assert.equal(ids1.has(it.id), false);
      }
    });
  });

  it("8. legacy mode documents shared/unscoped — no false tenant isolation", () => {
    withTempDb(() => {
      seedCore();
      const list = listEvidence(
        {},
        { binding: "LEGACY_UNBOUND", tenantId: null },
      );
      assert.equal(list.tenantBindingWrites, false);
      assert.equal(list.tenantScopeMode, "LEGACY_SHARED_UNSCOPED");
      assert.ok(list.items.length >= 1);
    });
  });

  it("9. classification honesty — wake_intents LIVE_PROJECTION; others DURABLE", () => {
    withTempDb(() => {
      seedCore();
      assert.equal(CLASSIFICATION.wake_intents, "LIVE_PROJECTION");
      assert.equal(CLASSIFICATION.audit_events, "DURABLE_EVIDENCE");
      assert.equal(CLASSIFICATION.activity_events, "DURABLE_EVIDENCE");
      assert.equal(CLASSIFICATION.wake_evaluation_results, "DURABLE_EVIDENCE");
      assert.equal(CLASSIFICATION.task_transitions, "DURABLE_EVIDENCE");

      const wake = getEvidence("wake_intents", "wintent_seed1", {
        binding: "LEGACY_UNBOUND",
        tenantId: null,
      });
      assert.equal(wake.record.classification, "LIVE_PROJECTION");
      assert.match(JSON.stringify(wake.record.provenance), /LIVE_PROJECTION/);

      const auditList = listEvidence(
        { source_type: "audit_events" },
        { binding: "LEGACY_UNBOUND", tenantId: null },
      );
      assert.ok(
        auditList.items.every((i) => i.classification === "DURABLE_EVIDENCE"),
      );
    });
  });

  it("10. schema skew — missing table degrades without crash", () => {
    withTempDb(() => {
      seedCore();
      getDbInternal().exec(`DROP TABLE wake_intents`);
      const list = listEvidence(
        { source_type: "wake_intents" },
        { binding: "LEGACY_UNBOUND", tenantId: null },
      );
      assert.equal(list.items.length, 0);
      assert.ok(
        list.unavailable.some(
          (u) =>
            u.sourceType === "wake_intents" &&
            u.reason === "SOURCE_TABLE_UNAVAILABLE",
        ),
      );
      const detail = getEvidence("wake_intents", "wintent_seed1", {
        binding: "LEGACY_UNBOUND",
        tenantId: null,
      });
      assert.equal(detail.unavailable, true);
      assert.equal(detail.notFound, true);
    });
  });

  it("cursor encode/decode roundtrip", () => {
    const c = encodeEvidenceCursor({
      timestamp: "2026-09-29T00:00:00.000Z",
      sourceType: "activity_events",
      id: "cc_act_x",
    });
    const d = decodeEvidenceCursor(c);
    assert.equal(d.t, "2026-09-29T00:00:00.000Z");
    assert.equal(d.s, "activity_events");
    assert.equal(d.i, "cc_act_x");
    assert.equal(decodeEvidenceCursor("!!!"), null);
  });
});

describe("Item #9 Slice-1 Evidence Browser — tenant isolation", () => {
  it("7. cross-tenant list/detail leakage is ZERO when tenant-scoped", () => {
    withTempDb(
      () => {
        const db = getDbInternal();
        db.prepare(
          `INSERT INTO audit_events (at, actor, action, target, detail, ip, tenant_id, tenant_binding_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          "2026-09-29T09:00:00.000Z",
          "a",
          "ACT_A",
          "t",
          "d",
          "",
          "tenant-a",
          "BOUND",
        );
        db.prepare(
          `INSERT INTO audit_events (at, actor, action, target, detail, ip, tenant_id, tenant_binding_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          "2026-09-29T09:01:00.000Z",
          "b",
          "ACT_B",
          "t",
          "d",
          "",
          "tenant-b",
          "BOUND",
        );
        const idA = db
          .prepare(`SELECT id FROM audit_events WHERE action='ACT_A'`)
          .get().id;
        const idB = db
          .prepare(`SELECT id FROM audit_events WHERE action='ACT_B'`)
          .get().id;

        db.prepare(
          `INSERT INTO wake_intents (
            id, event_id, event_type, resource_type, resource_id, dedupe_key,
            payload, tenant_bind_key, target_key, state, attempt_count,
            claim_token, claim_owner_instance_id, coalesce_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, '{}', ?, ?, 'PENDING', 0, NULL, NULL, 0, ?)`,
        ).run(
          "wintent_a",
          "evt_a",
          "OPPORTUNITY_INTAKE_CREATED",
          "opportunity",
          "opp_a",
          "dedupe_a",
          "BOUND:tenant-a",
          "cc.wake.opportunity_intake_evaluator.v1",
          "2026-09-29T09:02:00.000Z",
        );
        db.prepare(
          `INSERT INTO wake_intents (
            id, event_id, event_type, resource_type, resource_id, dedupe_key,
            payload, tenant_bind_key, target_key, state, attempt_count,
            claim_token, claim_owner_instance_id, coalesce_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, '{}', ?, ?, 'PENDING', 0, NULL, NULL, 0, ?)`,
        ).run(
          "wintent_b",
          "evt_b",
          "OPPORTUNITY_INTAKE_CREATED",
          "opportunity",
          "opp_b",
          "dedupe_b",
          "BOUND:tenant-b",
          "cc.wake.opportunity_intake_evaluator.v1",
          "2026-09-29T09:03:00.000Z",
        );

        const optsA = { binding: "BOUND", tenantId: "tenant-a" };
        const optsB = { binding: "BOUND", tenantId: "tenant-b" };

        const listA = listEvidence({ source_type: "audit_events" }, optsA);
        assert.ok(listA.items.every((i) => i.kind === "ACT_A"));
        assert.equal(listA.items.some((i) => i.kind === "ACT_B"), false);

        const cross = getEvidence("audit_events", String(idB), optsA);
        assert.equal(cross.notFound, true);
        assert.equal(cross.record, null);

        const own = getEvidence("audit_events", String(idA), optsA);
        assert.equal(own.notFound, false);

        const wakeA = listEvidence({ source_type: "wake_intents" }, optsA);
        assert.ok(wakeA.items.every((i) => i.id === "wintent_a"));
        const wakeCross = getEvidence("wake_intents", "wintent_b", optsA);
        assert.equal(wakeCross.notFound, true);

        const wakeB = getEvidence("wake_intents", "wintent_b", optsB);
        assert.equal(wakeB.notFound, false);

        db.prepare(
          `INSERT INTO activity_events (event_id, kind, summary, detail_json, created_at)
           VALUES ('cc_act_hide', 'hide.me', 'secret-ish', null, '2026-09-29T09:04:00.000Z')`,
        ).run();
        const actA = listEvidence({ source_type: "activity_events" }, optsA);
        assert.equal(actA.items.length, 0);
        assert.ok(
          actA.unavailable.some(
            (u) =>
              u.sourceType === "activity_events" &&
              u.reason === "UNSCOPED_SOURCE_HIDDEN_UNDER_TENANT_BINDING",
          ),
        );
        const actDetail = getEvidence("activity_events", "cc_act_hide", optsA);
        assert.equal(actDetail.notFound, true);
        assert.equal(actDetail.unavailable, true);
        assert.equal(
          actDetail.reason,
          "UNSCOPED_SOURCE_HIDDEN_UNDER_TENANT_BINDING",
        );

        // H: task_transitions also fail-closed under tenant binding writes
        db.prepare(
          `INSERT INTO task_transitions
           (transition_id, task_id, old_state, new_state, actor, reason, created_at)
           VALUES ('ttr_hide', 'task-x', 'inbox', 'active', 'a', null, '2026-09-29T09:05:00.000Z')`,
        ).run();
        const trList = listEvidence(
          { source_type: "task_transitions" },
          optsA,
        );
        assert.equal(trList.items.length, 0);
        const trDetail = getEvidence("task_transitions", "ttr_hide", optsA);
        assert.equal(trDetail.notFound, true);
        assert.equal(trDetail.unavailable, true);
      },
      { allowV3: true },
    );
  });
});

describe("Item #9 Repair-1 — TENANT_MODE × SCHEMA_SKEW matrix", () => {
  function rebuildTableWithoutColumns(table, keepColumnsSql, copySelect) {
    const db = getDbInternal();
    const tmp = `${table}_repair1_tmp`;
    db.exec(`DROP TABLE IF EXISTS ${tmp}`);
    db.exec(`CREATE TABLE ${tmp} (${keepColumnsSql})`);
    db.exec(`INSERT INTO ${tmp} SELECT ${copySelect} FROM ${table}`);
    db.exec(`DROP TABLE ${table}`);
    db.exec(`ALTER TABLE ${tmp} RENAME TO ${table}`);
  }

  it("A. tenant writes OFF + legacy schema remains honest shared/unscoped", () => {
    withTempDb(() => {
      writeAudit({
        actor: "michael",
        action: "LEGACY_ACT",
        target: "t",
        detail: "d",
      });
      const plan = resolveSourceQueryPlan("audit_events", {
        binding: "LEGACY_UNBOUND",
        tenantId: null,
      });
      assert.equal(plan.tenantBindingWritesEnabled, false);
      assert.equal(plan.canSafelyQuery, true);
      const list = listEvidence(
        { source_type: "audit_events" },
        { binding: "LEGACY_UNBOUND", tenantId: null },
      );
      assert.equal(list.tenantBindingWrites, false);
      assert.equal(list.tenantScopeMode, "LEGACY_SHARED_UNSCOPED");
      assert.ok(list.items.some((i) => i.kind === "LEGACY_ACT"));
    });
  });

  it("B. tenant writes ON + fully migrated audit — A sees A only, B sees B only", () => {
    withTempDb(
      () => {
        const db = getDbInternal();
        db.prepare(
          `INSERT INTO audit_events (at, actor, action, target, detail, ip, tenant_id, tenant_binding_status)
           VALUES ('2026-09-29T10:00:00.000Z','a','ACT_A','t','d','','tenant-a','BOUND')`,
        ).run();
        db.prepare(
          `INSERT INTO audit_events (at, actor, action, target, detail, ip, tenant_id, tenant_binding_status)
           VALUES ('2026-09-29T10:01:00.000Z','b','ACT_B','t','d','','tenant-b','BOUND')`,
        ).run();
        const optsA = { binding: "BOUND", tenantId: "tenant-a" };
        const optsB = { binding: "BOUND", tenantId: "tenant-b" };
        const a = listEvidence({ source_type: "audit_events" }, optsA);
        const b = listEvidence({ source_type: "audit_events" }, optsB);
        assert.deepEqual(
          a.items.map((i) => i.kind),
          ["ACT_A"],
        );
        assert.deepEqual(
          b.items.map((i) => i.kind),
          ["ACT_B"],
        );
      },
      { allowV3: true },
    );
  });

  it("C. tenant writes ON + audit exists but tenant_id missing — fail closed, no SQL throw", () => {
    withTempDb(
      () => {
        const db = getDbInternal();
        rebuildTableWithoutColumns(
          "audit_events",
          `id INTEGER PRIMARY KEY AUTOINCREMENT,
           at TEXT NOT NULL,
           actor TEXT NOT NULL,
           action TEXT NOT NULL,
           target TEXT,
           detail TEXT,
           ip TEXT`,
          "id, at, actor, action, target, detail, ip",
        );
        db.prepare(
          `INSERT INTO audit_events (at, actor, action, target, detail, ip)
           VALUES ('2026-09-29T10:00:00.000Z','a','LEAK_ME','t','secret','')`,
        ).run();
        const id = db
          .prepare(`SELECT id FROM audit_events WHERE action='LEAK_ME'`)
          .get().id;
        const optsA = { binding: "BOUND", tenantId: "tenant-a" };
        const plan = resolveSourceQueryPlan("audit_events", optsA);
        assert.equal(plan.tenantBindingWritesEnabled, true);
        assert.equal(plan.tablePresent, true);
        assert.equal(plan.tenantColumnsPresent, false);
        assert.equal(plan.canSafelyQuery, false);
        assert.equal(plan.denyReason, "TENANT_SCOPE_COLUMNS_MISSING");

        const list = listEvidence({ source_type: "audit_events" }, optsA);
        assert.equal(list.items.length, 0);
        assert.ok(
          list.unavailable.some(
            (u) => u.reason === "TENANT_SCOPE_COLUMNS_MISSING",
          ),
        );
        const detail = getEvidence("audit_events", String(id), optsA);
        assert.equal(detail.notFound, true);
        assert.equal(detail.unavailable, true);
        assert.equal(detail.reason, "TENANT_SCOPE_COLUMNS_MISSING");
        assert.equal(JSON.stringify(list).includes("LEAK_ME"), false);
      },
      { allowV3: true },
    );
  });

  it("D. tenant writes ON + tenant_id present but tenant_binding_status missing — fail closed", () => {
    withTempDb(
      () => {
        const db = getDbInternal();
        rebuildTableWithoutColumns(
          "audit_events",
          `id INTEGER PRIMARY KEY AUTOINCREMENT,
           at TEXT NOT NULL,
           actor TEXT NOT NULL,
           action TEXT NOT NULL,
           target TEXT,
           detail TEXT,
           ip TEXT,
           tenant_id TEXT`,
          "id, at, actor, action, target, detail, ip, tenant_id",
        );
        db.prepare(
          `INSERT INTO audit_events (at, actor, action, target, detail, ip, tenant_id)
           VALUES ('2026-09-29T10:00:00.000Z','a','PARTIAL','t','d','','tenant-a')`,
        ).run();
        const id = db
          .prepare(`SELECT id FROM audit_events WHERE action='PARTIAL'`)
          .get().id;
        const optsA = { binding: "BOUND", tenantId: "tenant-a" };
        const plan = resolveSourceQueryPlan("audit_events", optsA);
        assert.equal(plan.canSafelyQuery, false);
        assert.equal(plan.denyReason, "TENANT_SCOPE_COLUMNS_MISSING");
        const list = listEvidence({ source_type: "audit_events" }, optsA);
        assert.equal(list.items.length, 0);
        const detail = getEvidence("audit_events", String(id), optsA);
        assert.equal(detail.unavailable, true);
        assert.equal(detail.reason, "TENANT_SCOPE_COLUMNS_MISSING");
      },
      { allowV3: true },
    );
  });

  it("E. tenant writes ON + wake_evaluation_results missing tenant_bind_key — fail closed", () => {
    withTempDb(
      () => {
        const db = getDbInternal();
        rebuildTableWithoutColumns(
          "wake_evaluation_results",
          `event_id TEXT PRIMARY KEY,
           wake_intent_id TEXT NOT NULL,
           result_json TEXT NOT NULL,
           completed_at TEXT NOT NULL,
           target_key TEXT NOT NULL`,
          "event_id, wake_intent_id, result_json, completed_at, target_key",
        );
        db.prepare(
          `INSERT INTO wake_evaluation_results
           (event_id, wake_intent_id, result_json, completed_at, target_key)
           VALUES ('evt_skew','wintent_skew','{}','2026-09-29T10:00:00.000Z','cc.wake.opportunity_intake_evaluator.v1')`,
        ).run();
        const optsA = { binding: "BOUND", tenantId: "tenant-a" };
        const plan = resolveSourceQueryPlan("wake_evaluation_results", optsA);
        assert.equal(plan.canSafelyQuery, false);
        assert.equal(plan.denyReason, "TENANT_SCOPE_COLUMNS_MISSING");
        const list = listEvidence(
          { source_type: "wake_evaluation_results" },
          optsA,
        );
        assert.equal(list.items.length, 0);
        assert.doesNotThrow(() =>
          getEvidence("wake_evaluation_results", "evt_skew", optsA),
        );
        const detail = getEvidence(
          "wake_evaluation_results",
          "evt_skew",
          optsA,
        );
        assert.equal(detail.unavailable, true);
        assert.equal(detail.reason, "TENANT_SCOPE_COLUMNS_MISSING");
      },
      { allowV3: true },
    );
  });

  it("F. tenant writes ON + wake_intents missing tenant_bind_key — fail closed", () => {
    withTempDb(
      () => {
        const db = getDbInternal();
        rebuildTableWithoutColumns(
          "wake_intents",
          `id TEXT PRIMARY KEY,
           event_id TEXT NOT NULL,
           event_type TEXT NOT NULL,
           resource_type TEXT NOT NULL,
           resource_id TEXT NOT NULL,
           dedupe_key TEXT NOT NULL,
           payload TEXT NOT NULL DEFAULT '{}',
           target_key TEXT NOT NULL,
           state TEXT NOT NULL,
           attempt_count INTEGER NOT NULL DEFAULT 0,
           claim_token TEXT,
           claim_owner_instance_id TEXT,
           claim_expires_at TEXT,
           coalesce_count INTEGER NOT NULL DEFAULT 0,
           created_at TEXT NOT NULL,
           claimed_at TEXT,
           completed_at TEXT,
           last_error TEXT,
           result_ref TEXT`,
          `id, event_id, event_type, resource_type, resource_id, dedupe_key, payload,
           target_key, state, attempt_count, claim_token, claim_owner_instance_id,
           claim_expires_at, coalesce_count, created_at, claimed_at, completed_at,
           last_error, result_ref`,
        );
        db.prepare(
          `INSERT INTO wake_intents (
            id, event_id, event_type, resource_type, resource_id, dedupe_key,
            payload, target_key, state, attempt_count, coalesce_count, created_at
          ) VALUES ('wintent_skew','evt_skew','OPPORTUNITY_INTAKE_CREATED','opportunity','opp',
            'dedupe_skew','{}','cc.wake.opportunity_intake_evaluator.v1','PENDING',0,0,
            '2026-09-29T10:00:00.000Z')`,
        ).run();
        const optsA = { binding: "BOUND", tenantId: "tenant-a" };
        const plan = resolveSourceQueryPlan("wake_intents", optsA);
        assert.equal(plan.canSafelyQuery, false);
        assert.equal(plan.denyReason, "TENANT_SCOPE_COLUMNS_MISSING");
        const list = listEvidence({ source_type: "wake_intents" }, optsA);
        assert.equal(list.items.length, 0);
        const detail = getEvidence("wake_intents", "wintent_skew", optsA);
        assert.equal(detail.unavailable, true);
        assert.equal(detail.reason, "TENANT_SCOPE_COLUMNS_MISSING");
      },
      { allowV3: true },
    );
  });

  it("G/H. tenant writes ON + LEGACY_NULL mode also hides unscoped sources", () => {
    withTempDb(
      () => {
        const db = getDbInternal();
        db.prepare(
          `INSERT INTO activity_events (event_id, kind, summary, detail_json, created_at)
           VALUES ('cc_act_legacy_mode', 'x', 'should hide', null, '2026-09-29T10:00:00.000Z')`,
        ).run();
        db.prepare(
          `INSERT INTO task_transitions
           (transition_id, task_id, old_state, new_state, actor, reason, created_at)
           VALUES ('ttr_legacy_mode','t1','inbox','active','m',null,'2026-09-29T10:00:00.000Z')`,
        ).run();
        const legacyOpts = { binding: "LEGACY_UNBOUND", tenantId: null };
        // Tenant writes ON (v3 applied) even for LEGACY_NULL request mode.
        assert.equal(
          resolveSourceQueryPlan("activity_events", legacyOpts)
            .tenantBindingWritesEnabled,
          true,
        );
        const act = listEvidence(
          { source_type: "activity_events" },
          legacyOpts,
        );
        assert.equal(act.items.length, 0);
        assert.equal(
          getEvidence("activity_events", "cc_act_legacy_mode", legacyOpts)
            .unavailable,
          true,
        );
        const tr = listEvidence(
          { source_type: "task_transitions" },
          legacyOpts,
        );
        assert.equal(tr.items.length, 0);
        assert.equal(
          getEvidence("task_transitions", "ttr_legacy_mode", legacyOpts)
            .unavailable,
          true,
        );
      },
      { allowV3: true },
    );
  });

  it("I. federated /evidence with one skewed adapter — healthy sources ok, no 500/leak", () => {
    withTempDb(
      () => {
        const db = getDbInternal();
        db.prepare(
          `INSERT INTO audit_events (at, actor, action, target, detail, ip, tenant_id, tenant_binding_status)
           VALUES ('2026-09-29T10:00:00.000Z','a','SAFE_A','t','d','','tenant-a','BOUND')`,
        ).run();
        db.prepare(
          `INSERT INTO wake_intents (
            id, event_id, event_type, resource_type, resource_id, dedupe_key,
            payload, tenant_bind_key, target_key, state, attempt_count,
            coalesce_count, created_at
          ) VALUES ('wintent_ok','evt_ok','OPPORTUNITY_INTAKE_CREATED','opportunity','opp',
            'dedupe_ok','{}','BOUND:tenant-a','cc.wake.opportunity_intake_evaluator.v1',
            'PENDING',0,0,'2026-09-29T10:01:00.000Z')`,
        ).run();
        // Skew wake_evaluation_results only
        rebuildTableWithoutColumns(
          "wake_evaluation_results",
          `event_id TEXT PRIMARY KEY,
           wake_intent_id TEXT NOT NULL,
           result_json TEXT NOT NULL,
           completed_at TEXT NOT NULL,
           target_key TEXT NOT NULL`,
          "event_id, wake_intent_id, result_json, completed_at, target_key",
        );
        db.prepare(
          `INSERT INTO wake_evaluation_results
           (event_id, wake_intent_id, result_json, completed_at, target_key)
           VALUES ('evt_leak','wintent_leak','{"secret":"no"}','2026-09-29T10:02:00.000Z','cc.wake.opportunity_intake_evaluator.v1')`,
        ).run();

        const optsA = { binding: "BOUND", tenantId: "tenant-a" };
        assert.doesNotThrow(() => listEvidence({}, optsA));
        const fed = listEvidence({}, optsA);
        assert.ok(fed.items.some((i) => i.kind === "SAFE_A"));
        assert.ok(fed.items.some((i) => i.sourceType === "wake_intents"));
        assert.equal(
          fed.items.some((i) => i.sourceType === "wake_evaluation_results"),
          false,
        );
        assert.ok(
          fed.unavailable.some(
            (u) =>
              u.sourceType === "wake_evaluation_results" &&
              u.reason === "TENANT_SCOPE_COLUMNS_MISSING",
          ),
        );
        assert.equal(JSON.stringify(fed).includes("evt_leak"), false);
      },
      { allowV3: true },
    );
  });

  it("J. detail routes for skewed sources match list fail-closed semantics", () => {
    withTempDb(
      () => {
        rebuildTableWithoutColumns(
          "audit_events",
          `id INTEGER PRIMARY KEY AUTOINCREMENT,
           at TEXT NOT NULL,
           actor TEXT NOT NULL,
           action TEXT NOT NULL,
           target TEXT,
           detail TEXT,
           ip TEXT`,
          "id, at, actor, action, target, detail, ip",
        );
        getDbInternal()
          .prepare(
            `INSERT INTO audit_events (at, actor, action, target, detail, ip)
             VALUES ('2026-09-29T10:00:00.000Z','a','X','t','d','')`,
          )
          .run();
        const id = getDbInternal()
          .prepare(`SELECT id FROM audit_events LIMIT 1`)
          .get().id;
        const opts = { binding: "BOUND", tenantId: "tenant-a" };
        const list = listEvidence({ source_type: "audit_events" }, opts);
        const detail = getEvidence("audit_events", String(id), opts);
        assert.equal(list.items.length, 0);
        assert.equal(detail.unavailable, true);
        assert.equal(list.unavailable[0].reason, detail.reason);
      },
      { allowV3: true },
    );
  });
});

describe("Item #9 Slice-1 Evidence Browser — HTTP routes", () => {
  it("2. GET-only wall — POST/PUT/PATCH/DELETE rejected; GET works", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const get = await httpRequest(base, "GET", "/evidence", {
        headers: { Cookie: cookie },
      });
      assert.equal(get.status, 200);
      assert.match(get.body, /Evidence/);
      assert.match(get.body, /DURABLE_EVIDENCE|LIVE_PROJECTION/);
      assert.match(get.body, /DESCRIPTIVE_UI/);
      assert.match(get.body, /BUSINESS_OPERATIONS_GATE/);

      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        const res = await httpRequest(base, method, "/evidence", {
          headers: { Cookie: cookie },
        });
        assert.equal(res.status, 405, method);
        assert.match(res.body, /read-only/i);
      }

      const detailMut = await httpRequest(
        base,
        "POST",
        "/evidence/audit_events/1",
        { headers: { Cookie: cookie } },
      );
      assert.equal(detailMut.status, 405);
    });
  });

  it("11. regression — /activity and /logs still render; walls intact", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const activity = await httpRequest(base, "GET", "/activity", {
        headers: { Cookie: cookie },
      });
      assert.equal(activity.status, 200);
      assert.match(activity.body, /Rick Activity/);

      const logs = await httpRequest(base, "GET", "/logs", {
        headers: { Cookie: cookie },
      });
      assert.equal(logs.status, 200);
      assert.match(logs.body, /Audit logs/);

      const runtime = await httpRequest(base, "GET", "/runtime-sync", {
        headers: { Cookie: cookie },
      });
      assert.equal(runtime.status, 200);
      assert.match(
        runtime.body,
        /NOT_AUTHORIZED|BUSINESS_OPERATIONS_GATE|RUNTIME/,
      );

      const ev = await httpRequest(base, "GET", "/evidence", {
        headers: { Cookie: cookie },
      });
      assert.match(ev.body, /Evidence/);
      assert.match(ev.body, /href="\/evidence"/);
    });
  });

  it("12b. browsing evidence does not embed mutation controls", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const res = await httpRequest(base, "GET", "/evidence?limit=10", {
        headers: { Cookie: cookie },
      });
      assert.equal(res.status, 200);
      assert.doesNotMatch(res.body, /requestWakeDrain|drainWake/);
      assert.doesNotMatch(
        res.body,
        /method="post"[^>]*action="\/evidence/i,
      );
    });
  });
});
