import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { checkDrill, runLadderStep, itemsNeedingPlans, ladderAfterLanding, LEVEL_LABELS, ensurePlanTasks, plansReady, planTaskFor, PROMOTE_AFTER, readLadder, recordOutcome, writeLadder, writeLadderFile, type LadderState, type Outcome } from "./trust-ladder";
import { routesToClaude } from "./claude-routing";
import { loadTaskLedger } from "../rick-worker-orchestrator/task-state";

const made: string[] = [];
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const o = (grade: string, drillsOk = true, item = "loop-x"): Outcome => ({ at: "2026-10-17T00:00:00Z", item, pr: 1, grade, drillsOk });
const at = (level: 0 | 1 | 2 | 3, streak = 0): LadderState => ({ level, streak, proposed: null, history: [] });

describe("trust ladder: promote after 5 clean core fixes (proposed, never automatic), drop on D/F or a failed drill, C resets", () => {
  it("5 in a row at B or better PROPOSES the next level; the level itself does not change", () => {
    let s = at(1);
    for (let i = 0; i < PROMOTE_AFTER - 1; i++) s = recordOutcome(s, o(i % 2 ? "A" : "B")).state;
    assert.equal(s.streak, 4);
    assert.equal(s.proposed, null);
    const r = recordOutcome(s, o("B"));
    assert.equal(r.state.level, 1, "Michael decides: the level is unchanged");
    assert.equal(r.state.proposed, 2);
    assert.match(String(r.note), /proposes Level 2.*Michael decides/);
  });
  it("a D or F drops one level at once (never below 0); a failed drill drops one level; a C resets the streak only", () => {
    assert.equal(recordOutcome(at(2, 3), o("D")).state.level, 1);
    assert.equal(recordOutcome(at(2, 3), o("F")).state.streak, 0);
    assert.equal(recordOutcome(at(0, 0), o("D")).state.level, 0);
    assert.equal(recordOutcome(at(1, 3), o("A", false)).state.level, 0, "a drill failure drops a level whatever the grade");
    const c = recordOutcome(at(1, 3), o("C"));
    assert.equal(c.state.level, 1);
    assert.equal(c.state.streak, 0);
    assert.match(String(c.note), /streak reset/);
    assert.equal(recordOutcome(at(1, 0), o("C")).note, null, "nothing to say when there was no streak");
  });
  it("level 3 is the top: no proposal beyond it; the file survives junk and reads as level 0", () => {
    assert.equal(recordOutcome(at(3, 10), o("A")).state.proposed, null);
    const h = tmp("tl-");
    assert.equal(readLadder(h).level, 0);
    fs.writeFileSync(path.join(h, "RICK_TRUST_LADDER.json"), "junk");
    assert.equal(readLadder(h).level, 0);
    writeLadder(h, at(1, 2));
    assert.deepEqual([readLadder(h).level, readLadder(h).streak], [1, 2]);
  });
});

describe("Level 1: Rick plans, Claude Code builds", () => {
  const queue = [{ roadmap_item: "loop-a", title: "fix a" }, { roadmap_item: "loop-b", title: "fix b" }, { roadmap_item: "loop-c", title: "fix c" }];
  it("asks for plans only at Level 1 or higher, never twice for one item, at most 2 in flight", () => {
    assert.deepEqual(itemsNeedingPlans(0, queue, []), []);
    assert.deepEqual(itemsNeedingPlans(1, queue, []).map((q) => q.roadmap_item), ["loop-a", "loop-b"]);
    assert.deepEqual(itemsNeedingPlans(1, queue, [{ roadmap_item: "plan-loop-a", state: "READY" }]).map((q) => q.roadmap_item), ["loop-b"], "loop-a already has a plan; one slot left");
    assert.deepEqual(itemsNeedingPlans(1, queue, [{ roadmap_item: "plan-loop-a", state: "DONE" }, { roadmap_item: "plan-loop-b", state: "READY" }]).map((q) => q.roadmap_item), ["loop-c"]);
    // two STUCK plans (escalated, cancelled, failed for good) must not hold the slots forever
    const stuck = [{ roadmap_item: "plan-loop-a", state: "ESCALATED" }, { roadmap_item: "plan-loop-b", state: "CANCELLED" }];
    assert.deepEqual(itemsNeedingPlans(1, queue, stuck).map((q) => q.roadmap_item), ["loop-c"], "loop-a and loop-b already have a plan task (not asked again); loop-c may still be asked");
    assert.equal(itemsNeedingPlans(1, [{ roadmap_item: "loop-d", title: "d" }, { roadmap_item: "loop-e", title: "e" }], [...stuck, { roadmap_item: "plan-loop-x", state: "FAILED_TERMINAL" }]).length, 2, "stuck plans hold no slot");
  });
  it("the plan task is docs-only, names the six parts, and is a Cursor task (not routed back to Claude) even though it is about loop work", () => {
    const p = planTaskFor({ roadmap_item: "loop-lesson-fix-l-002", title: "lesson-fix L-002 ..." });
    assert.equal(p.roadmap_item, "plan-loop-lesson-fix-l-002");
    for (const m of ["rick/plans/loop-lesson-fix-l-002.md", "docs only", "WHAT IS WRONG", "THE SMALLEST CHANGE", "THE TESTS TO WRITE", "THE BREAK TEST", "HOW TO PROVE IT", "RISKS"]) assert.ok(p.title.includes(m), m);
    assert.equal(routesToClaude(p), false, "a Level 1 plan is a document a Cursor worker may write");
    assert.equal(routesToClaude({ roadmap_item: "plan-x", title: "change scripts/rick-loop-doctor.mts to stop X" }), true, "an item merely named plan-... without the Level 1 title still goes to Claude");
    assert.equal(routesToClaude(planTaskFor({ roadmap_item: "rick-sec-network", title: "Confirm Command Center is only on localhost" })), false, "a plan for a security task is a docs-only Cursor task too (Claude builds the fix)");
    // plans whose own text trips the core-file or security checks must STILL be Cursor tasks, or they would be parked for Claude and never written
    assert.equal(routesToClaude(planTaskFor({ roadmap_item: "loop-x", title: "change scripts/rick-loop-doctor.mts to stop X" })), false);
    assert.equal(routesToClaude(planTaskFor({ roadmap_item: "income-security-scan", title: "A security review of the funnel" })), false);
    assert.equal(routesToClaude({ roadmap_item: "income-security-scan", title: "A security review of the funnel" }), true, "...while the security task itself is Claude's (so removing the plan exemption fails the two lines above)");
    assert.match(planTaskFor({ roadmap_item: "loop-x", title: "t" }).title, /research note[\s\S]*loop-fix pack/, "the plan text names the packs that match what the runner pastes");
    assert.equal(routesToClaude({ roadmap_item: "rick-sec-network", title: "Confirm Command Center is only on localhost" }), true, "the security fix itself is Claude's");
  });
  it("creates the plan tasks on a real ledger (idempotent) and sees a finished plan file", async () => {
    const root = tmp("tl-ledger-");
    const keys = ["RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_SCHEDULER_EVENTS_DIR", "RICK_WORKER_WAKE_TRIGGER"];
    const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    Object.assign(process.env, { RICK_ROADMAP_TASKS_PATH: path.join(root, "T.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "ev"), RICK_WORKER_WAKE_TRIGGER: "0" });
    try {
      assert.deepEqual(await ensurePlanTasks(0, queue), []);
      assert.deepEqual(await ensurePlanTasks(1, queue), ["plan-loop-a", "plan-loop-b"]);
      assert.deepEqual(await ensurePlanTasks(1, queue), [], "nothing more while two plans are open");
      const t = (await loadTaskLedger()).tasks.filter((x) => x.roadmap_item.startsWith("plan-"));
      assert.equal(t.length, 2);
      assert.ok(t.every((x) => x.state === "READY" && x.priority === 1.25));
      const repo = tmp("tl-repo-");
      fs.mkdirSync(path.join(repo, "rick", "plans"), { recursive: true });
      fs.writeFileSync(path.join(repo, "rick", "plans", "loop-a.md"), "# plan");
      assert.deepEqual(plansReady(repo, queue), [{ item: "loop-a", ready: true }, { item: "loop-b", ready: false }, { item: "loop-c", ready: false }]);
    } finally {
      for (const k of keys) (before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]));
    }
  });
});

describe("after Claude Code's PR lands the Inspector's grade moves the ladder; Health shows the level", () => {
  it("reads the PR's grade and the weekly drill result, records the outcome, and writes the Health file", () => {
    const h = tmp("tl-land-");
    fs.mkdirSync(path.join(h, "rick-inspections"), { recursive: true });
    fs.mkdirSync(path.join(h, "rick-loop-doctor"), { recursive: true });
    writeLadder(h, at(1, 4));
    fs.writeFileSync(path.join(h, "rick-inspections", "pr-900.json"), JSON.stringify({ latest: { grade: "B" } }));
    const note = ladderAfterLanding(h, { roadmap_item: "loop-x", pr: 900 }, new Date("2026-10-17T20:00:00Z"));
    assert.match(String(note), /proposes Level 2/);
    assert.equal(readLadder(h).streak, 5);
    fs.writeFileSync(path.join(h, "rick-inspections", "pr-901.json"), JSON.stringify({ latest: { grade: "A" } }));
    // a stale failed drill does NOT drop a level for every PR that lands (the drill is checked once, by checkDrill)
    fs.writeFileSync(path.join(h, "rick-loop-doctor", "drill-last.json"), JSON.stringify({ pass: false, at: "2026-10-17T19:00:00Z", name: "stuck job" }));
    ladderAfterLanding(h, { roadmap_item: "loop-y", pr: 901 }, new Date());
    assert.equal(readLadder(h).level, 1, "a landing alone does not act on a failed drill");
    writeLadder(h, at(2, 1));
    assert.equal(ladderAfterLanding(h, { roadmap_item: "loop-z", pr: 999 }, new Date()), null, "no verdict file: nothing recorded");
    // the failed drill drops ONE level, ONCE, however long drill-last.json keeps saying pass:false; a NEW failed drill drops again
    assert.match(String(checkDrill(h, new Date())), /drops to Level 1.*fire drill/);
    assert.equal(readLadder(h).level, 1);
    assert.equal(checkDrill(h, new Date()), null, "the same drill is not acted on twice");
    assert.equal(readLadder(h).level, 1);
    fs.writeFileSync(path.join(h, "rick-loop-doctor", "drill-last.json"), JSON.stringify({ pass: false, at: "2026-10-24T19:00:00Z", name: "login lost" }));
    assert.match(String(checkDrill(h, new Date())), /drops to Level 0/);
    fs.writeFileSync(path.join(h, "rick-loop-doctor", "drill-last.json"), JSON.stringify({ pass: true, at: "2026-10-31T19:00:00Z" }));
    assert.equal(checkDrill(h, new Date()), null, "a passing drill does nothing");
    assert.equal(checkDrill(tmp("tl-nodrill-"), new Date()), null);
    writeLadderFile(path.join(h, "rick-loop-doctor"), readLadder(h), [{ item: "loop-a", ready: false }], new Date("2026-10-17T20:00:00Z"));
    const f = JSON.parse(fs.readFileSync(path.join(h, "rick-loop-doctor", "trust-ladder.json"), "utf8"));
    assert.equal(f.label, LEVEL_LABELS[0]);
    assert.equal(f.promoteAfter, PROMOTE_AFTER);
  });
});

describe("the doctor's Level 1 step (one function the doctor calls)", () => {
  it("at Level 1 it asks for plans, writes the Health file and acts on a failed drill once; at Level 0 it only writes the Health file", async () => {
    const root = tmp("tl-step-");
    const hermes = path.join(root, "hermes");
    const logDir = path.join(hermes, "rick-loop-doctor");
    fs.mkdirSync(logDir, { recursive: true });
    const keys = ["RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_SCHEDULER_EVENTS_DIR", "RICK_WORKER_WAKE_TRIGGER"];
    const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    Object.assign(process.env, { RICK_ROADMAP_TASKS_PATH: path.join(root, "T.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "ev"), RICK_WORKER_WAKE_TRIGGER: "0" });
    try {
      const q = [{ roadmap_item: "loop-a", title: "fix a" }];
      const off = await runLadderStep({ hermesHome: hermes, logDir, repoRoot: root, queue: q, now: new Date("2026-10-17T20:00:00Z") });
      assert.deepEqual(off.lines, [], "Level 0: no plans asked for");
      assert.equal(JSON.parse(fs.readFileSync(path.join(logDir, "trust-ladder.json"), "utf8")).level, 0);
      writeLadder(hermes, at(1));
      const on = await runLadderStep({ hermesHome: hermes, logDir, repoRoot: root, queue: q, now: new Date("2026-10-17T20:05:00Z") });
      assert.match(on.lines[0], /asked a worker to write the plan for loop-a/);
      assert.equal((await loadTaskLedger()).tasks.filter((t) => t.roadmap_item === "plan-loop-a").length, 1);
      assert.deepEqual((await runLadderStep({ hermesHome: hermes, logDir, repoRoot: root, queue: q, now: new Date() })).lines, [], "asked once");
      fs.writeFileSync(path.join(logDir, "drill-last.json"), JSON.stringify({ pass: false, at: "2026-10-17T20:10:00Z", name: "stuck job" }));
      const drill = await runLadderStep({ hermesHome: hermes, logDir, repoRoot: root, queue: q, now: new Date() });
      assert.equal(drill.alerts.length, 1);
      assert.match(drill.alerts[0], /drops to Level 0/);
      assert.equal((await runLadderStep({ hermesHome: hermes, logDir, repoRoot: root, queue: q, now: new Date() })).alerts.length, 0, "the same failed drill is acted on once");
    } finally {
      for (const k of keys) (before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]));
    }
  });
});
