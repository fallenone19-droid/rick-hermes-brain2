/**
 * Roadmap list: one ordered list from the live ledger, done items collapsed, new items go to the inbox.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  addInboxEntry,
  buildRoadmapList,
  readInbox,
  readRoadmapList,
  renderRoadmapListBody,
  roadmapMarkdown,
  syncRoadmapMd,
  updateInboxEntries,
} from "../lib/roadmap-list.js";
import { withTestServer, httpRequest, login } from "./helpers.js";

const t = (o) => ({ task_id: o.task_id || o.roadmap_item, roadmap_item: o.roadmap_item, title: o.title || o.roadmap_item, state: "READY", priority: 50, ...o });

const SRC = {
  tasks: [
    t({ roadmap_item: "ready-late", priority: 80 }),
    t({ roadmap_item: "ready-first", priority: 10 }),
    t({ roadmap_item: "ready-tie-a", priority: 30 }),
    t({ roadmap_item: "ready-tie-b", priority: 30 }),
    t({ roadmap_item: "retry", priority: 20, state: "FAILED_RETRYABLE" }),
    t({ roadmap_item: "blocked", priority: 5, state: "BLOCKED_DEPENDENCY", depends_on: ["ready-first", "old-done"] }),
    t({ roadmap_item: "waiting", priority: 90, state: "WAITING_HUMAN_FOREGROUND" }),
    t({ roadmap_item: "esc", priority: 91, state: "ESCALATED" }),
    t({ roadmap_item: "running", priority: 99, state: "RUNNING", gate_id: "g1" }),
    t({ roadmap_item: "old-done", state: "DONE", finished_at: "2026-10-12T10:00:00Z" }),
  ],
  jobs: [],
  gates: [{ gate_id: "g1", status: "PENDING", pr_number: 7 }],
  inbox: [],
};

describe("roadmap order", () => {
  it("is Running, Waiting on Michael, Next (doctor pick order), Blocked, numbered", () => {
    const { rows } = buildRoadmapList(SRC);
    assert.deepEqual(
      rows.map((r) => r.item),
      ["running", "waiting", "esc", "ready-first", "retry", "ready-tie-a", "ready-tie-b", "ready-late", "blocked"],
    );
    assert.deepEqual(rows.map((r) => r.n), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.deepEqual([...new Set(rows.map((r) => r.group))], ["running", "waiting", "next", "blocked"]);
  });

  it("shows the same step badge as Home and what a blocked item waits on", () => {
    const { rows } = buildRoadmapList(SRC);
    const running = rows.find((r) => r.item === "running");
    assert.equal(running.stepNumber, 4);
    assert.equal(running.stageLabel, "Gate posted 4/6");
    assert.equal(rows.find((r) => r.item === "waiting").stepNumber, null);
    assert.equal(rows.find((r) => r.item === "esc").tone, "escalated");
    const blocked = rows.find((r) => r.item === "blocked");
    assert.match(blocked.waitingOn, /ready-first/);
    assert.doesNotMatch(blocked.waitingOn, /old-done/);
  });

  it("finished items leave the list but stay in Done history", () => {
    const list = buildRoadmapList(SRC);
    assert.ok(!list.rows.some((r) => r.item === "old-done"));
    assert.deepEqual(list.done.map((d) => d.item), ["old-done"]);
    const done = buildRoadmapList({ ...SRC, tasks: SRC.tasks.map((x) => (x.roadmap_item === "ready-first" ? { ...x, state: "DONE", finished_at: "2026-10-12T12:00:00Z" } : x)) });
    assert.ok(!done.rows.some((r) => r.item === "ready-first"));
    assert.deepEqual(done.done.map((d) => d.item), ["ready-first", "old-done"]);
    const html = renderRoadmapListBody({ list: done, csrf: "c" });
    assert.match(html, /<details class="rm-done"[^>]*>\s*<summary>Done \(2\)/);
  });
});

describe("roadmap inbox", () => {
  const dirEnv = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-inbox-"));
    return { dir, env: { RICK_ROADMAP_INBOX_FILE: path.join(dir, "inbox.json"), RICK_ROADMAP_MD_PATH: path.join(dir, "ROADMAP.md") } };
  };

  it("writes a stamped inbox entry and never touches the ledger", () => {
    const { dir, env } = dirEnv();
    const ledger = path.join(dir, "ROADMAP_TASKS.json");
    fs.writeFileSync(ledger, "{}");
    const r = addInboxEntry({ title: "  Fix the thing ", description: "why", position: "after", afterItem: "ready-first" }, env, new Date("2026-10-12T20:00:00Z"));
    assert.equal(r.ok, true);
    const [e] = readInbox(env);
    assert.equal(e.title, "Fix the thing");
    assert.equal(e.added_by, "michael");
    assert.equal(e.added_at, "2026-10-12T20:00:00.000Z");
    assert.deepEqual(e.position, { mode: "after", after_item: "ready-first" });
    assert.equal(e.picked_up_at, null);
    assert.equal(fs.readFileSync(ledger, "utf8"), "{}");
  });

  it("refuses empty titles, secrets, and 'after' with no item", () => {
    const { env } = dirEnv();
    assert.equal(addInboxEntry({ title: "" }, env).ok, false);
    assert.equal(addInboxEntry({ title: "x", description: "Bearer abc" }, env).ok, false);
    assert.equal(addInboxEntry({ title: "x", position: "after" }, env).ok, false);
    assert.equal(readInbox(env).length, 0);
  });

  it("new items show at the top until picked up", () => {
    const { env } = dirEnv();
    addInboxEntry({ title: "Brand new", position: "top" }, env);
    const entries = readInbox(env);
    const list = buildRoadmapList({ ...SRC, inbox: entries });
    assert.equal(list.pending.length, 1);
    const html = renderRoadmapListBody({ list, csrf: "c" });
    assert.ok(html.indexOf("New from Michael — not yet picked up") < html.indexOf('data-roadmap-section="running"'));
    const picked = buildRoadmapList({ ...SRC, inbox: entries.map((e) => ({ ...e, picked_up_at: "2026-10-12T21:00:00Z", task_id: "rt_new" })) });
    assert.equal(picked.pending.length, 0);
  });

  it("ROADMAP.md is written, rewritten only when the order changes", () => {
    const { env } = dirEnv();
    const list = buildRoadmapList(SRC);
    assert.equal(syncRoadmapMd(list, env, new Date("2026-10-12T20:00:00Z")).written, true);
    const first = fs.readFileSync(env.RICK_ROADMAP_MD_PATH, "utf8");
    assert.match(first, /1\. running/);
    assert.match(first, /## New from Michael — not yet picked up/);
    assert.equal(syncRoadmapMd(list, env, new Date("2026-10-12T21:00:00Z")).written, false);
    assert.equal(fs.readFileSync(env.RICK_ROADMAP_MD_PATH, "utf8"), first);
    const swapped = buildRoadmapList({ ...SRC, tasks: [...SRC.tasks, t({ roadmap_item: "top-new", priority: 1 })] });
    assert.equal(syncRoadmapMd(swapped, env, new Date("2026-10-12T22:00:00Z")).written, true);
    assert.match(fs.readFileSync(env.RICK_ROADMAP_MD_PATH, "utf8"), /2026-10-12T22:00:00/);
    assert.match(roadmapMarkdown(swapped), /top-new/);
  });
});

describe("roadmap after doctor pickup", () => {
  it("blocked rows get a Blocked badge, not a pipeline step", () => {
    const { rows } = buildRoadmapList(SRC);
    const blocked = rows.find((r) => r.item === "blocked");
    assert.equal(blocked.tone, "blocked");
    assert.equal(blocked.stepNumber, null);
    assert.equal(blocked.stageLabel, "Blocked");
    const html = renderRoadmapListBody({ list: buildRoadmapList(SRC), csrf: "c" });
    assert.match(html, /rm-badge tone-blocked/);
  });

  it("doctor updates mark entries, keep entries added meanwhile, and rejected ones are listed with a reason", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-inbox-doc-"));
    const env = { RICK_ROADMAP_INBOX_FILE: path.join(dir, "inbox.json"), RICK_ROADMAP_MD_PATH: path.join(dir, "ROADMAP.md") };
    const a = addInboxEntry({ title: "First" }, env, new Date("2026-10-12T20:00:00Z")).entry;
    const b = addInboxEntry({ title: "Second" }, env, new Date("2026-10-12T20:01:00Z")).entry;
    addInboxEntry({ title: "Third, added while the doctor works" }, env, new Date("2026-10-12T20:02:00Z"));
    updateInboxEntries(
      {
        [a.id]: { status: "picked_up", picked_up_at: "2026-10-12T20:05:00Z", task_id: "rt_first" },
        [b.id]: { status: "rejected", rejected_at: "2026-10-12T20:05:00Z", rejected_reason: "Nothing named" },
      },
      env,
    );
    const entries = readInbox(env);
    assert.equal(entries.length, 3);
    const list = buildRoadmapList({ ...SRC, inbox: entries });
    assert.deepEqual(list.pending.map((e) => e.title), ["Third, added while the doctor works"]);
    assert.deepEqual(list.rejected.map((e) => e.title), ["Second"]);
    assert.match(roadmapMarkdown(list), /Not accepted[\s\S]*Second\*\* — Nothing named/);
    assert.match(renderRoadmapListBody({ list, csrf: "c" }), /Nothing named/);
  });

  it("ROADMAP.md is rewritten when a picked-up task changes the order", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-inbox-md-"));
    const env = { RICK_ROADMAP_MD_PATH: path.join(dir, "ROADMAP.md") };
    assert.equal(syncRoadmapMd(buildRoadmapList(SRC), env, new Date("2026-10-12T20:00:00Z")).written, true);
    const picked = buildRoadmapList({ ...SRC, tasks: [...SRC.tasks, t({ roadmap_item: "michael-new", title: "Brand new", priority: 1 })] });
    assert.equal(syncRoadmapMd(picked, env, new Date("2026-10-12T20:05:00Z")).written, true);
    assert.match(fs.readFileSync(env.RICK_ROADMAP_MD_PATH, "utf8"), /Brand new/);
    // A land (item becomes DONE) also changes the list.
    const landed = buildRoadmapList({ ...SRC, tasks: SRC.tasks.map((x) => (x.roadmap_item === "ready-first" ? { ...x, state: "DONE" } : x)) });
    assert.equal(syncRoadmapMd(landed, env, new Date("2026-10-12T20:10:00Z")).written, true);
  });
});

describe("roadmap page", () => {
  it("reads the live ledger, shows the form, and the add route needs login and CSRF", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cc-roadmap-page-"));
    const jobs = path.join(tmp, "jobs");
    fs.mkdirSync(jobs);
    const tasksPath = path.join(tmp, "ROADMAP_TASKS.json");
    fs.writeFileSync(
      tasksPath,
      JSON.stringify({ tasks: [t({ roadmap_item: "live-one", title: "Live one", state: "RUNNING" }), t({ roadmap_item: "next-one", title: "Next one" }), t({ roadmap_item: "gone", title: "Landed already", state: "DONE" })] }),
    );
    fs.writeFileSync(path.join(jobs, "j1.json"), JSON.stringify({ worker_job_id: "j1", state: "RUNNING", started_at: new Date().toISOString() }));
    const env = {
      RICK_ROADMAP_TASKS_PATH: tasksPath,
      RICK_WORKER_JOBS_DIR: jobs,
      RICK_DISCORD_HUMAN_GATE_DIR: path.join(tmp, "gates"),
      RICK_ROADMAP_INBOX_FILE: path.join(tmp, "inbox.json"),
      RICK_ROADMAP_MD_PATH: path.join(tmp, "ROADMAP.md"),
    };
    const prev = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
    Object.assign(process.env, env);
    try {
      await withTestServer(async ({ base }) => {
        const { cookie } = await login(base);
        const page = await httpRequest(base, "GET", "/roadmap", { headers: { cookie } });
        assert.equal(page.status, 200);
        const csrf = (page.body.match(/name="csrf" value="([^"]+)"/) || [])[1];
        assert.ok(csrf);
        assert.match(page.body, /Live one/);
        assert.match(page.body, /Next one/);
        assert.match(page.body, /action="\/roadmap\/add"/);
        assert.match(page.body, /<summary>Done \(1\)/);
        assert.ok(fs.existsSync(env.RICK_ROADMAP_MD_PATH));
        const noAuth = await httpRequest(base, "POST", "/roadmap/add", { headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "title=x" });
        assert.notEqual(noAuth.status, 200);
        const noCsrf = await httpRequest(base, "POST", "/roadmap/add", { headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: "title=x" });
        assert.equal(readInbox(env).length, 0);
        assert.notEqual(noCsrf.status, 200);
        {
          const ok = await httpRequest(base, "POST", "/roadmap/add", {
            headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
            body: `csrf=${encodeURIComponent(csrf)}&title=From+the+form&position=top`,
          });
          assert.equal(ok.status, 200);
          assert.match(ok.body, /New from Michael — not yet picked up/);
          assert.equal(readInbox(env)[0].added_by, "michael");
        }
      }, { serverEnv: env }); // the fixture ledger goes to the SERVER explicitly (the helper points everything else at empty folders)
    } finally {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

import { buildRoadmapList as buildForClaude, roadmapMarkdown as mdForClaude } from "../lib/roadmap-order.js";

describe("waiting on Claude Code", () => { it("a task parked for Claude Code says 'Waiting on Claude Code' (its own group and label), not 'Waiting on you'; Michael's own waits are unchanged", () => {
  const list = buildForClaude({
    tasks: [
      { task_id: "t1", roadmap_item: "loop-lesson-fix-l-002", title: "fix l-002", state: "PARKED_AWAITING_HUMAN", blocked_reason: "FOR_CLAUDE_CODE: loop and security work is built by Claude Code", priority: 5 },
      { task_id: "t2", roadmap_item: "rick-sec-network", title: "network", state: "PARKED_AWAITING_HUMAN", blocked_reason: "needs Michael to confirm", priority: 3 },
    ],
    jobs: [],
    gates: [],
    inbox: [],
  });
  const claude = list.rows.find((r) => r.item === "loop-lesson-fix-l-002");
  const michael = list.rows.find((r) => r.item === "rick-sec-network");
  assert.deepEqual([claude.group, claude.groupLabel, claude.stageLabel], ["claude", "Waiting on Claude Code", "Waiting on Claude Code"]);
  assert.deepEqual([michael.group, michael.stageLabel], ["waiting", "Waiting on you"]);
  const md = mdForClaude(list);
  assert.match(md, /\*\*Waiting on Michael\*\*[\s\S]*rick-sec-network[\s\S]*\*\*Waiting on Claude Code\*\*[\s\S]*loop-lesson-fix-l-002[^\n]*— Waiting on Claude Code/);
});
});
