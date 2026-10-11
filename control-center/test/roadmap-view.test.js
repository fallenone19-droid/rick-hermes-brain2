/**
 * Roadmap view — durable tasks grouped for the /roadmap page.
 * Read only. Secret-like strings stay off the page.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildRoadmapView, renderRoadmapPageBody } from "../lib/roadmap-view.js";
import { withTestServer, httpRequest, login } from "./helpers.js";

function task(partial) {
  return {
    task_id: "rt_ready",
    roadmap_item: "cc-roadmap-view",
    title: "Roadmap view",
    state: "READY",
    priority: 2,
    depends_on: [],
    blocked_reason: null,
    active_worker_job_id: null,
    gate_id: null,
    repair_cycles: 0,
    last_error: null,
    updated_at: "2026-10-11T12:00:00.000Z",
    ...partial,
  };
}

describe("roadmap view model", () => {
  it("groups tasks and sorts each section by priority", () => {
    const view = buildRoadmapView({
      active_task_id: "rt_run",
      tasks: [
        task({ task_id: "rt_later", title: "Stop .bak piles", priority: 3, state: "READY" }),
        task({ task_id: "rt_next", title: "Roadmap view", priority: 2, state: "READY" }),
        task({
          task_id: "rt_run",
          title: "Nav coming soon",
          priority: 1,
          state: "RUNNING",
          active_worker_job_id: "wj_1",
        }),
        task({
          task_id: "rt_wait",
          title: "Health fix",
          priority: 4,
          state: "WAITING_HUMAN_FOREGROUND",
        }),
        task({
          task_id: "rt_park",
          title: "Parked gate",
          priority: 5,
          state: "PARKED_AWAITING_HUMAN",
        }),
        task({
          task_id: "rt_block",
          title: "Poll status",
          priority: 6,
          state: "BLOCKED_DEPENDENCY",
          depends_on: ["rt_run"],
          blocked_reason: "depends_on=rt_run",
        }),
        task({
          task_id: "rt_fail",
          title: "Retry me",
          priority: 7,
          state: "FAILED_RETRYABLE",
          repair_cycles: 1,
          last_error: "launch timed out",
        }),
        task({ task_id: "rt_stop", title: "Stopped work", priority: 8, state: "ESCALATED" }),
        task({ task_id: "rt_done", title: "Finished work", priority: 9, state: "DONE" }),
        task({ task_id: "rt_odd", title: "Legacy blocked", priority: 10, state: "BLOCKED" }),
      ],
    });

    assert.equal(view.activeTaskId, "rt_run");
    assert.equal(view.counts.total, 10);
    assert.equal(view.counts.running, 1);
    assert.equal(view.counts.waiting, 2);
    assert.equal(view.counts.ready, 2);
    assert.equal(view.counts.blocked, 1);
    assert.equal(view.counts.other, 1);
    assert.equal(view.headline, "Rick is working on Nav coming soon.");

    const ready = view.sections.find((section) => section.id === "ready");
    assert.deepEqual(
      ready.tasks.map((row) => row.task_id),
      ["rt_next", "rt_later"],
    );
    const other = view.sections.find((section) => section.id === "other");
    assert.equal(other.tasks[0].task_id, "rt_odd");
  });

  it("reports an empty queue without dropping the main sections", () => {
    const view = buildRoadmapView({ tasks: [] });
    assert.equal(view.counts.total, 0);
    assert.equal(view.headline, "");
    assert.deepEqual(
      view.sections.map((section) => section.id),
      ["running", "waiting", "ready"],
    );
  });

  it("says the queue is clear when every task is done", () => {
    const view = buildRoadmapView({
      tasks: [task({ task_id: "rt_done", title: "Finished work", state: "DONE" })],
    });
    assert.equal(view.headline, "The roadmap queue is clear.");
  });
});

describe("roadmap view html", () => {
  it("renders grouped sections, escapes text, and keeps secrets off the page", () => {
    const html = renderRoadmapPageBody({
      authority: {
        live: true,
        label: "LIVE Hermes AppData",
        hermes_home: "/mnt/c/Users/falle/AppData/Local/hermes",
      },
      roadmap: {
        active_task_id: "rt_run",
        tasks: [
          task({
            task_id: "rt_run",
            title: "<script>alert(1)</script>",
            state: "RUNNING",
            roadmap_item: "cc-nav-coming-soon",
            last_error: "API_KEY=sk-supersecretvalue",
            active_worker_job_id: "wj_live",
          }),
          task({
            task_id: "rt_next",
            title: "Roadmap view",
            state: "READY",
            priority: 2,
            depends_on: ["rt_run"],
          }),
        ],
      },
    });

    assert.match(html, /data-roadmap-view="1"/);
    assert.match(html, /data-roadmap-section="running"/);
    assert.match(html, /data-roadmap-section="waiting"/);
    assert.match(html, /data-roadmap-section="ready"/);
    assert.match(html, /data-roadmap-active="1"/);
    assert.match(html, /data-roadmap-authority="live"/);
    assert.match(html, /Rick is working on &lt;script&gt;alert\(1\)&lt;\/script&gt;\./);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(html, /Roadmap view/);
    assert.match(html, /Nav coming soon \(rt_run\)|cc-nav-coming-soon/);
    assert.match(html, /redacted/);
    assert.doesNotMatch(html, /sk-/);
    assert.doesNotMatch(html, /<script>/);
    assert.doesNotMatch(html, /<form/);
    assert.doesNotMatch(html, /<button/);
    assert.doesNotMatch(html, /Approve/);
    assert.doesNotMatch(html, /Merge/);
  });

  it("labels a repo fallback ledger as not live", () => {
    const html = renderRoadmapPageBody({
      authority: {
        live: false,
        label: "REPO FALLBACK (not live Windows Hermes state)",
      },
      roadmap: { tasks: [] },
    });
    assert.match(html, /data-roadmap-authority="fallback"/);
    assert.match(html, /NOT LIVE/);
    assert.match(html, /No roadmap tasks in REPO FALLBACK/);
    assert.match(html, /Nothing is running\./);
    assert.match(html, /Nothing is queued\./);
  });
});

describe("roadmap page", () => {
  it("serves the grouped read-only view for a live Hermes ledger", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cc-roadmap-view-"));
    const home = path.join(tmp, "hermes");
    const tasksPath = path.join(home, "rick-roadmap-tasks", "ROADMAP_TASKS.json");
    const prev = {
      HERMES_HOME: process.env.HERMES_HOME,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      RICK_ROADMAP_TASKS_PATH: process.env.RICK_ROADMAP_TASKS_PATH,
      RICK_CONTROLLER_USE_HERMES_STATE: process.env.RICK_CONTROLLER_USE_HERMES_STATE,
    };
    fs.mkdirSync(path.dirname(tasksPath), { recursive: true });
    fs.writeFileSync(
      tasksPath,
      JSON.stringify({
        tasks: [
          task({
            task_id: "rt_9e11c0b6ddf9",
            title: "Roadmap view",
            roadmap_item: "cc-roadmap-view",
            state: "RUNNING",
            priority: 2,
            last_error: "Bearer sk-pagetoken",
          }),
          task({
            task_id: "rt_bak",
            title: "Stop .bak piles",
            roadmap_item: "cc-bak-cleanup",
            state: "BLOCKED_DEPENDENCY",
            priority: 3,
            depends_on: ["rt_9e11c0b6ddf9"],
            blocked_reason: "depends_on=rt_9e11c0b6ddf9",
          }),
        ],
      }),
    );
    process.env.HERMES_HOME = home;
    process.env.LOCALAPPDATA = tmp;
    process.env.RICK_ROADMAP_TASKS_PATH = tasksPath;
    delete process.env.RICK_CONTROLLER_USE_HERMES_STATE;
    try {
      await withTestServer(async ({ base }) => {
        const { cookie } = await login(base);
        const page = await httpRequest(base, "GET", "/roadmap", { headers: { cookie } });
        assert.equal(page.status, 200);
        assert.match(page.body, /data-roadmap-view="1"/);
        assert.match(page.body, /data-roadmap-section="running"/);
        assert.match(page.body, /data-roadmap-section="blocked"/);
        assert.match(page.body, /Rick is working on Roadmap view\./);
        assert.match(page.body, /Stop \.bak piles/);
        assert.match(page.body, /data-roadmap-authority="live"/);
        assert.match(page.body, /Nothing is waiting on you\./);
        assert.doesNotMatch(page.body, /sk-/);
        const view = page.body.slice(page.body.indexOf('data-roadmap-view="1"'));
        assert.doesNotMatch(view, /<form/);
        assert.doesNotMatch(view, /Approve/);
        assert.doesNotMatch(view, /Merge/);
        const denied = await httpRequest(base, "POST", "/roadmap", {
          headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
          body: "state=DONE",
        });
        assert.notEqual(denied.status, 200);
      });
    } finally {
      for (const [key, value] of Object.entries(prev)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
