import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";
import { nightShiftPageHtml } from "../lib/night-shift-page.js";
import { buildNightShiftReport, NIGHT_SHIFT_DEFAULTS } from "../lib/night-shift-batch.js";
import { VERIFIED_APPROVALS_CHANNEL_ID } from "../lib/discord-gate-inbox.js";

const MADE_DIRS = [];
function madeDir(prefix) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  MADE_DIRS.push(d);
  return d;
}
after(() => {
  for (const d of MADE_DIRS) fs.rmSync(d, { recursive: true, force: true });
});

const card = (risk) => ({
  version: 1,
  what_it_does: `Does a ${risk} thing for you.`,
  why_it_matters: "It matters because it helps Rick work.",
  risk,
  risk_reason: "Because of what it touches.",
  what_changes: "Something small changes.",
  what_could_go_wrong: "Not much could go wrong.",
  how_to_undo: "Ask Rick to go back.",
  business_effect: risk === "RED" ? "Lists 3 coloring books on Amazon under your account at $6.99 each." : null,
  written_by: "supervisor",
  model: "test",
});

function gate(id, risk, createdAt, extra = {}) {
  return {
    gate_id: id,
    status: "PENDING",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 700,
    roadmap_item: "demo",
    bound_head: "a".repeat(40),
    bound_diff_sha256: "b".repeat(64),
    bound_base_sha: "c".repeat(40),
    human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID,
    human_gate_channel_verified: true,
    created_at: createdAt,
    ...(risk ? { plain_summary: card(risk) } : {}),
    ...extra,
  };
}

// The server reads the current time, so the gates are made "tonight" relative to now: 1 hour ago is inside a
// window that ends now only while the night is in progress. To stay independent of the clock the server tests
// force a night-in-progress window with a 0:00-23:59 style config: start hour = the hour 2 hours ago.
function hourAgo(h) {
  return new Date(Date.now() - h * 3_600_000).toISOString();
}
function localHour(date, tz) {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", hour12: false }).format(date)) % 24;
}

test("the page shows the headline, the bulk button, RED with its own buttons, and a Details-free card for each item", () => {
  const cfg = { ...NIGHT_SHIFT_DEFAULTS, enabled: true };
  const now = new Date("2026-10-14T12:05:00Z");
  const report = buildNightShiftReport(
    {
      gates: [gate("dhg_00000000000000a1", "GREEN", "2026-10-14T03:00:00Z"), gate("dhg_00000000000000b2", "RED", "2026-10-14T04:00:00Z"), gate("dhg_00000000000000c3", null, "2026-10-14T05:00:00Z")],
      jobs: [{ roadmap_item: "income-x", state: "FAILED_RETRYABLE", created_at: "2026-10-14T04:30:00Z", failure_metadata: { error_message: "You need to increase your hard limit." } }],
      tasks: [],
      lessons: [{ title: "Tests must clean up", rule: "Use one temp folder and delete it." }],
    },
    now,
    cfg,
  );
  const html = nightShiftPageHtml(report, { csrf: "tok", cfg });
  assert.match(html, /Night shift: 3 items built \(1 GREEN, 1 RED, 1 without a card\), 1 failed\./);
  assert.match(html, /Approve all GREEN and AMBER \(1\)/);
  assert.match(html, /action="\/night-shift\/approve-bulk"/);
  assert.match(html, /RED: this one needs its own tap/);
  assert.match(html, /not part of &quot;Approve all&quot;|not part of "Approve all"/);
  assert.match(html, /Lists 3 coloring books on Amazon/);
  assert.match(html, /Cursor is out of credits\./);
  assert.match(html, new RegExp(`Cursor launches this night: 0 of ${cfg.dailyLaunchCap} allowed per day`));
  assert.match(html, /Tests must clean up/);
  assert.match(html, /<span class="badge ok">ON<\/span>/);
  // every item, RED included, has its own Approve and Deny
  assert.equal((html.match(/action="\/night-shift\/decide"/g) || []).length, 6);
  assert.doesNotMatch(html, /<script|style="/);
  const off = nightShiftPageHtml(report, { csrf: "tok", cfg: { ...cfg, enabled: false } });
  assert.match(off, /<span class="badge warn">OFF<\/span>/);
  assert.match(off, /goes live when Cursor renews/);
});

test("an empty night says so", () => {
  const cfg = { ...NIGHT_SHIFT_DEFAULTS };
  const report = buildNightShiftReport({ gates: [], jobs: [], tasks: [] }, new Date("2026-10-14T12:05:00Z"), cfg);
  const html = nightShiftPageHtml(report, { csrf: "t", cfg });
  assert.match(html, /Night shift: 0 items built\./);
  assert.match(html, /Nothing was built overnight\./);
  assert.match(html, /Nothing GREEN or AMBER is waiting/);
  assert.match(html, /Nothing failed\./);
  assert.doesNotMatch(html, /Approve all GREEN/);
});

test("server: the page loads, the bulk button needs the page's own token, and RED stays PENDING", async () => {
  const dir = madeDir("ns-srv-");
  const gatesDir = path.join(dir, "gates");
  fs.mkdirSync(gatesDir, { recursive: true });
  const tz = NIGHT_SHIFT_DEFAULTS.timezone;
  // choose the quiet window so that "now" is inside the night: it started 3 hours ago and ends 6 hours from now
  const startHour = localHour(new Date(Date.now() - 3 * 3_600_000), tz);
  const endHour = localHour(new Date(Date.now() + 6 * 3_600_000), tz);
  fs.writeFileSync(path.join(dir, "ns.json"), JSON.stringify({ enabled: true, quiet_start_hour: startHour, report_hour: endHour, timezone: tz }));
  const mk = (id, risk, h) => fs.writeFileSync(path.join(gatesDir, `${id}.json`), JSON.stringify(gate(id, risk, hourAgo(h))));
  mk("dhg_00000000000000a1", "GREEN", 2);
  mk("dhg_00000000000000b2", "AMBER", 1.5);
  mk("dhg_00000000000000c3", "RED", 1);
  fs.writeFileSync(path.join(dir, "ROADMAP_TASKS.json"), JSON.stringify({ tasks: [] }));
  fs.mkdirSync(path.join(dir, "jobs"), { recursive: true });
  const serverEnv = {
    RICK_NIGHT_SHIFT_FILE: path.join(dir, "ns.json"),
    RICK_DISCORD_GATE_INBOX_DIR: gatesDir,
    RICK_DISCORD_HUMAN_GATE_DIR: gatesDir,
    RICK_ROADMAP_TASKS_PATH: path.join(dir, "ROADMAP_TASKS.json"),
    RICK_WORKER_JOBS_DIR: path.join(dir, "jobs"),
    // The server also looks at the live ledger (the one with the newest work). Point that at the temp folder too, or the live
    // failed jobs leak into this page and the headline gains ", 2 failed".
    RICK_BRAIN_LEDGER: dir,
    RICK_LESSONS_FILE: path.join(dir, "none.json"),
    HERMES_HOME: dir,
  };
  await withTestServer(
    async ({ base }) => {
      const { cookie } = await login(base);
      const get = await httpRequest(base, "GET", "/night-shift", { headers: { cookie } });
      assert.equal(get.status, 200);
      assert.match(get.body, /Night shift: 3 items built \(1 GREEN, 1 AMBER, 1 RED\)\./);
      assert.match(get.body, /Approve all GREEN and AMBER \(2\)/);
      const csrf = extractCsrf(get.body);
      // no token: refused, nothing approved
      const bad = await httpRequest(base, "POST", "/night-shift/approve-bulk", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: "csrf=wrong",
      });
      assert.notEqual(bad.status, 200);
      const read = (id) => JSON.parse(fs.readFileSync(path.join(gatesDir, `${id}.json`), "utf8")).status;
      assert.equal(read("dhg_00000000000000a1"), "PENDING");
      const ok = await httpRequest(base, "POST", "/night-shift/approve-bulk", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(csrf)}`,
      });
      assert.equal(ok.status, 200);
      assert.match(ok.body, /Approved 2 GREEN and AMBER items\./);
      assert.match(ok.body, /1 RED item still need/);
      assert.equal(read("dhg_00000000000000a1"), "APPROVED");
      assert.equal(read("dhg_00000000000000b2"), "APPROVED");
      assert.equal(read("dhg_00000000000000c3"), "PENDING", "RED needs its own tap");
      // the RED item is approved only by its own button
      const own = await httpRequest(base, "POST", "/night-shift/decide", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: `csrf=${encodeURIComponent(csrf)}&gate_id=dhg_00000000000000c3&decision=DENY`,
      });
      assert.equal(own.status, 200);
      assert.equal(read("dhg_00000000000000c3"), "DENIED");
      // the page cannot be changed with a plain GET-less mutation on the base path
      const put = await httpRequest(base, "POST", "/night-shift", { headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: `csrf=${encodeURIComponent(csrf)}` });
      assert.equal(put.status, 405);
    },
    { serverEnv },
  );
});

test("server: the go-live switch needs the page's token, flips the setting, and shows the state", async () => {
  const dir = madeDir("ns-sw-");
  fs.writeFileSync(path.join(dir, "ROADMAP_TASKS.json"), JSON.stringify({ tasks: [] }));
  fs.mkdirSync(path.join(dir, "jobs"), { recursive: true });
  fs.mkdirSync(path.join(dir, "gates"), { recursive: true });
  const file = path.join(dir, "ns.json");
  const serverEnv = { RICK_NIGHT_SHIFT_FILE: file, RICK_DISCORD_GATE_INBOX_DIR: path.join(dir, "gates"), RICK_DISCORD_HUMAN_GATE_DIR: path.join(dir, "gates"), RICK_ROADMAP_TASKS_PATH: path.join(dir, "ROADMAP_TASKS.json"), RICK_WORKER_JOBS_DIR: path.join(dir, "jobs"), RICK_LESSONS_FILE: path.join(dir, "none.json"), HERMES_HOME: dir };
  await withTestServer(
    async ({ base }) => {
      const { cookie } = await login(base);
      const form = { cookie, "Content-Type": "application/x-www-form-urlencoded" };
      const page = await httpRequest(base, "GET", "/night-shift", { headers: { cookie } });
      assert.match(page.body, /<span class="badge warn">OFF<\/span>/);
      assert.match(page.body, /Turn night shift ON \(go live\)/);
      const csrf = extractCsrf(page.body);
      const bad = await httpRequest(base, "POST", "/night-shift/switch", { headers: form, body: "csrf=wrong&enabled=1" });
      assert.notEqual(bad.status, 200);
      assert.equal(fs.existsSync(file), false, "no token, no change");
      const on = await httpRequest(base, "POST", "/night-shift/switch", { headers: form, body: `csrf=${encodeURIComponent(csrf)}&enabled=1` });
      assert.equal(on.status, 200);
      assert.match(on.body, /Night shift is ON/);
      assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).enabled, true);
      assert.match(on.body, /<span class="badge ok">ON<\/span>/);
      const off = await httpRequest(base, "POST", "/night-shift/switch", { headers: form, body: `csrf=${encodeURIComponent(csrf)}&enabled=0` });
      assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).enabled, false);
      assert.match(off.body, /Night shift is OFF/);
    },
    { serverEnv },
  );
});
