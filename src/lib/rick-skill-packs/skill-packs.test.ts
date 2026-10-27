import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { appendMemory, MEMORY_FIELD_CHARS, MEMORY_MAX_RECORDS, memoryLines, readMemory, recentMemoryLines } from "./memory";
import { hasPackOrPacksOff, planNeedsPack, tasksMissingPack, writeNeedsPack } from "./no-pack";
import { loadPackIndex, packForTask, packPromptSection, readPack, readPackConfig, type PackIndex } from "./packs";
import { inspectBeforeGate, recordPackMemory } from "../rick-inspector/gate";
import { execFileSync } from "node:child_process";
import type { InspectorRunner } from "../rick-inspector/types";
import type { InspectionVerdict } from "../rick-inspector/types";
import { buildWorkerLaunchPrompt } from "../rick-worker-orchestrator/worker-launch-prompt";
import { createRoadmapTask } from "../rick-worker-orchestrator/task-state";
import { tickWorkerOrchestratorScheduler } from "../rick-worker-orchestrator/scheduler";

// A fake key built at run time so the secret scanner does not see a key literal in this file.
const FAKE_KEY = ["sk", "abcdefghijklmnopqrstuvwxyz123456"].join("-");
const made: string[] = [];
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const index: PackIndex = {
  version: 1,
  types: {
    "activity-book": { title: "Activity book", roadmapItems: ["michael-income-activity-book-pipeline-a98beb"], recognise: ["activity book", "word search"], files: ["x"] },
    "research-note": { title: "Research note", roadmapItems: ["michael-skills-*"], recognise: ["research", "playbook"], files: ["x"] },
    "loop-fix": { title: "Loop fix", route: "claude", recognise: ["doctor"], files: ["x"] },
    "empty-pack": { title: "No files yet", recognise: ["zebra"] },
  },
};

function repoWithPack() {
  const repo = tmp("sp-repo-");
  fs.mkdirSync(path.join(repo, "skills", "activity-book", "examples", "gold"), { recursive: true });
  fs.mkdirSync(path.join(repo, "skills", "activity-book", "examples", "bad"), { recursive: true });
  fs.writeFileSync(path.join(repo, "skills", "index.json"), JSON.stringify(index));
  fs.writeFileSync(path.join(repo, "skills", "activity-book", "SKILL.md"), "# Skill\nSTEP-ONE-MARKER\n");
  fs.writeFileSync(path.join(repo, "skills", "activity-book", "RUBRIC.md"), "# Rubric\n- MUST 1. RUBRIC-LINE-MARKER\n");
  fs.writeFileSync(path.join(repo, "skills", "activity-book", "examples", "gold", "README.md"), "GOLD-MARKER");
  fs.writeFileSync(path.join(repo, "skills", "activity-book", "examples", "bad", "README.md"), "BAD-MARKER");
  return repo;
}

describe("skill packs: find the pack for a task", () => {
  it("matches by roadmap item (exact, trailing-dash suffix, wildcard prefix) before words; the longest phrase wins", () => {
    assert.equal(packForTask({ roadmap_item: "michael-income-activity-book-pipeline-a98beb" }, index)?.type, "activity-book");
    assert.equal(packForTask({ roadmap_item: "michael-skills-etsy-digital-playbook-0a4e77" }, index)?.type, "research-note");
    assert.equal(packForTask({ roadmap_item: "x", title: "Build a word search puzzle book" }, index)?.type, "activity-book");
    assert.equal(packForTask({ roadmap_item: "x", title: "Write an activity book with a word search" }, index)?.type, "activity-book", "two phrases of the SAME pack are one match");
    assert.equal(packForTask({ roadmap_item: "x", title: "an activity book playbook" }, index), null, "words that point at two different packs are ambiguous: no pack");
    assert.equal(packForTask({ roadmap_item: "income-unit-economics", title: "Real profit per product" }, index), null, "no pack");
    // word boundaries: a short phrase must not match inside another word
    const withUi: PackIndex = { version: 1, types: { "ui-page": { title: "UI", recognise: ["ui", "command center"], files: ["x"] } } };
    assert.equal(packForTask({ roadmap_item: "michael-rick-amd-gpu-trial", title: "Use the AMD offer; build guide for the trial" }, withUi), null, "'ui' inside 'build guide' / 'guide' is not the UI pack");
    assert.equal(packForTask({ roadmap_item: "x", title: "Fix the UI of the Health page" }, withUi)?.type, "ui-page");
    assert.equal(packForTask({ roadmap_item: "cc-ui-polish", title: "t" }, withUi)?.type, "ui-page", "a dash in the item counts as a space");
    assert.equal(packForTask({ roadmap_item: "x", title: "the command-center page" }, withUi)?.type, "ui-page", "a dash in the title matches a spaced phrase");
    assert.equal(packForTask({ roadmap_item: "x" }, null), null);
  });
  it("reads a pack's files capped, returns null without SKILL or RUBRIC, and the prompt section carries everything", () => {
    const repo = repoWithPack();
    const pack = readPack(repo, "activity-book")!;
    const text = packPromptSection(pack, ["activity-book-x (C; missed: no age range): do differently: add the age"]);
    for (const m of ["STEP-ONE-MARKER", "RUBRIC-LINE-MARKER", "GOLD-MARKER", "BAD-MARKER", "do differently: add the age", "SKILL PACK: activity-book"]) assert.ok(text.includes(m), m);
    assert.equal(readPack(repo, "no-such-type"), null);
    assert.ok(loadPackIndex(repo));
    assert.equal(loadPackIndex(tmp("sp-none-")), null);
  });
});

describe("NO PACK, NO JOB", () => {
  const files = () => true;
  it("packs off: everything launches; packs on: only a task with a Cursor pack that has files", () => {
    const t = (item: string, title = "") => ({ roadmap_item: item, title });
    assert.equal(hasPackOrPacksOff(t("income-unit-economics"), { enabled: false, index, hasFiles: files }), true);
    assert.equal(hasPackOrPacksOff(t("income-unit-economics"), { enabled: true, index, hasFiles: files }), false);
    assert.equal(hasPackOrPacksOff(t("michael-skills-x"), { enabled: true, index, hasFiles: files }), true);
    assert.equal(hasPackOrPacksOff(t("q", "the doctor"), { enabled: true, index, hasFiles: files }), false, "a claude-routed pack is not a Cursor pack");
    assert.equal(hasPackOrPacksOff(t("q", "a zebra"), { enabled: true, index, hasFiles: () => false }), false, "a pack with no files is not a pack");
  });
  it("lists the ready tasks that would wait, not the Claude-routed ones", () => {
    const tasks = [
      { roadmap_item: "income-unit-economics", title: "", state: "READY" },
      { roadmap_item: "michael-skills-x", title: "", state: "READY" },
      { roadmap_item: "loop-x", title: "", state: "READY" },
      { roadmap_item: "income-y", title: "", state: "RUNNING" },
    ];
    assert.deepEqual(tasksMissingPack(tasks, index, (t) => t.roadmap_item.startsWith("loop-")).map((t) => t.roadmap_item), ["income-unit-economics"]);
  });
  it("the real scheduler does not select a task without a pack when packs are on, and does when they are off", async () => {
    const root = tmp("sp-sched-");
    const hermes = path.join(root, "hermes");
    fs.mkdirSync(hermes, { recursive: true });
    const repo = repoWithPack();
    const keys = ["RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_SCHEDULER_EVENTS_DIR", "RICK_WORKER_WAKE_TRIGGER", "HERMES_HOME", "RICK_REPO_ROOT", "RICK_WORKER_LAUNCH_RECORDS_DIR", "RICK_WORKER_RESULTS_DIR", "RICK_WORKER_RUN_LOG_DIR"];
    const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    Object.assign(process.env, { RICK_ROADMAP_TASKS_PATH: path.join(root, "T.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "ev"), RICK_WORKER_WAKE_TRIGGER: "0", HERMES_HOME: hermes, RICK_REPO_ROOT: repo, RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(root, "l"), RICK_WORKER_RESULTS_DIR: path.join(root, "r"), RICK_WORKER_RUN_LOG_DIR: path.join(root, "rl") });
    try {
      const nopack = await createRoadmapTask({ roadmap_item: "income-unit-economics", title: "Real profit per product", priority: 1, state: "READY" });
      fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
      const on = await tickWorkerOrchestratorScheduler({ allowMockFallback: true, allowLocalProcess: false, preferMock: true } as never);
      assert.notEqual(on.selected_task_id, nopack.task_id, "no pack, no job");
      fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: false }));
      const off = await tickWorkerOrchestratorScheduler({ allowMockFallback: true, allowLocalProcess: false, preferMock: true } as never);
      assert.equal(off.selected_task_id, nopack.task_id, "packs off: launched as before");
    } finally {
      for (const k of keys) (before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]));
    }
  });
});

describe("the runner pastes the pack and the last memory records into the worker prompt", () => {
  it("only when packs are on and the type has a pack", () => {
    const root = tmp("sp-prompt-");
    const hermes = path.join(root, "hermes");
    fs.mkdirSync(hermes, { recursive: true });
    const repo = repoWithPack();
    const keys = ["HERMES_HOME", "RICK_REPO_ROOT"];
    const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    Object.assign(process.env, { HERMES_HOME: hermes, RICK_REPO_ROOT: repo });
    try {
      const task = { title: "Build the activity book pipeline", roadmap_item: "michael-income-activity-book-pipeline-a98beb", task_id: "rt_x" };
      assert.ok(!buildWorkerLaunchPrompt(task).includes("RUBRIC-LINE-MARKER"), "packs off: nothing pasted");
      fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
      appendMemory(hermes, { at: "2026-10-17T00:00:00Z", type: "activity-book", item: "ab-1", asked: "make a book", changed: "5 files", grade: "C", failed: ["no age range on the cover"], lesson: "do differently: print the age range" });
      const p = buildWorkerLaunchPrompt(task);
      for (const m of ["STEP-ONE-MARKER", "RUBRIC-LINE-MARKER", "GOLD-MARKER", "BAD-MARKER", "print the age range"]) assert.ok(p.includes(m), m);
      assert.ok(!buildWorkerLaunchPrompt({ ...task, roadmap_item: "income-unit-economics", title: "profit" }).includes("SKILL PACK"), "no pack: nothing pasted");
    } finally {
      for (const k of keys) (before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]));
    }
  });
});

describe("skill-pack memory: short, capped, scrubbed, by type and recency", () => {
  const rec = (n: number, o: Partial<Parameters<typeof appendMemory>[1]> = {}) => ({ at: `2026-10-17T00:${String(n % 60).padStart(2, "0")}:00Z`, type: "activity-book", item: `ab-${n}`, asked: "ask", changed: "chg", grade: "B", failed: [], lesson: `lesson ${n}`, ...o });
  it("keeps the newest 200, caps every field, scrubs secrets, and returns the last 5 newest first", () => {
    const h = tmp("sp-mem-");
    for (let i = 0; i < MEMORY_MAX_RECORDS + 20; i++) appendMemory(h, rec(i));
    const all = readMemory(h, "activity-book");
    assert.equal(all.length, MEMORY_MAX_RECORDS);
    assert.equal(all.at(-1)!.item, `ab-${MEMORY_MAX_RECORDS + 19}`);
    const lines = recentMemoryLines(h, "activity-book");
    assert.equal(lines.length, 5);
    assert.match(lines[0], new RegExp(`ab-${MEMORY_MAX_RECORDS + 19}`));
    const stored = appendMemory(h, rec(1, { asked: "x".repeat(2000), lesson: `key ${FAKE_KEY} here` }));
    assert.ok(stored.asked.length <= MEMORY_FIELD_CHARS);
    assert.ok(!JSON.stringify(stored).includes(FAKE_KEY.slice(3, 20)), "the key text is scrubbed");
    assert.deepEqual(readMemory(h, "no-such-type"), []);
    assert.deepEqual(memoryLines([]), []);
  });
});

describe("an unreadable skills/index.json means packs are OFF (never 'nothing may launch')", () => {
  it("switch on + missing index, and switch on + invalid JSON: the scheduler still selects the task, no pack is pasted, nothing is listed or alerted", async () => {
    for (const broken of ["missing", "invalid"]) {
      const root = tmp("sp-broken-");
      const hermes = path.join(root, "hermes");
      fs.mkdirSync(hermes, { recursive: true });
      const repo = tmp("sp-broken-repo-");
      if (broken === "invalid") {
        fs.mkdirSync(path.join(repo, "skills"), { recursive: true });
        fs.writeFileSync(path.join(repo, "skills", "index.json"), "{not json");
      }
      fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
      const keys = ["RICK_ROADMAP_TASKS_PATH", "RICK_WORKER_JOBS_DIR", "RICK_SCHEDULER_EVENTS_DIR", "RICK_WORKER_WAKE_TRIGGER", "HERMES_HOME", "RICK_REPO_ROOT", "RICK_WORKER_LAUNCH_RECORDS_DIR", "RICK_WORKER_RESULTS_DIR", "RICK_WORKER_RUN_LOG_DIR"];
      const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
      Object.assign(process.env, { RICK_ROADMAP_TASKS_PATH: path.join(root, "T.json"), RICK_WORKER_JOBS_DIR: path.join(root, "jobs"), RICK_SCHEDULER_EVENTS_DIR: path.join(root, "ev"), RICK_WORKER_WAKE_TRIGGER: "0", HERMES_HOME: hermes, RICK_REPO_ROOT: repo, RICK_WORKER_LAUNCH_RECORDS_DIR: path.join(root, "l"), RICK_WORKER_RESULTS_DIR: path.join(root, "r"), RICK_WORKER_RUN_LOG_DIR: path.join(root, "rl") });
      try {
        const t = await createRoadmapTask({ roadmap_item: "income-anything", title: "profit", priority: 1, state: "READY" });
        const tick = await tickWorkerOrchestratorScheduler({ allowMockFallback: true, allowLocalProcess: false, preferMock: true } as never);
        assert.equal(tick.selected_task_id, t.task_id, `${broken} index: the task still launches`);
        assert.ok(!buildWorkerLaunchPrompt({ title: "x", roadmap_item: "income-anything", task_id: "rt_x" }).includes("SKILL PACK"));
        assert.deepEqual(tasksMissingPack([{ roadmap_item: "income-anything", title: "", state: "READY" }], loadPackIndex(repo), () => false), [], "nothing listed, so no alert");
        assert.equal(hasPackOrPacksOff({ roadmap_item: "income-anything" }, { enabled: true, index: loadPackIndex(repo), hasFiles: () => true }), true);
      } finally {
        for (const k of keys) (before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]));
      }
    }
  });
});

describe("the switch ships OFF", () => {
  it("is off without a file, off for junk, on only for enabled:true", () => {
    const h = tmp("sp-sw-");
    assert.equal(readPackConfig(h).enabled, false);
    fs.writeFileSync(path.join(h, "RICK_SKILL_PACKS.json"), "not json");
    assert.equal(readPackConfig(h).enabled, false);
    fs.writeFileSync(path.join(h, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
    assert.equal(readPackConfig(h).enabled, true);
  });
});

describe("every inspected job of a pack type leaves one memory line (pass or fail), only when packs are on", () => {
  const verdict = (grade: string, pass: boolean) => ({ verdict: pass ? "PASS" : "FAIL", grade, wrong: pass ? [] : ["no age range on the cover"], fix: pass ? [] : ["print the age range on the cover"], pattern: "cover missing age", ran: ["opened interior.pdf", "ran the gate"] }) as unknown as InspectionVerdict;
  it("records pass and fail, skips types without a pack, and does nothing when packs are off", () => {
    const hermes = tmp("sp-gate-h-");
    const repo = repoWithPack();
    const base = { hermesHome: hermes, repoDir: repo, roadmapItem: "michael-income-activity-book-pipeline-a98beb", taskText: "Build the activity book pipeline\nmore", changedFiles: ["a.ts", "b.ts"] };
    recordPackMemory(base, verdict("C", false), new Date("2026-10-17T10:00:00Z"));
    assert.deepEqual(readMemory(hermes, "activity-book"), [], "packs off: nothing written");
    fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
    recordPackMemory(base, verdict("C", false), new Date("2026-10-17T10:00:00Z"));
    recordPackMemory(base, verdict("B", true), new Date("2026-10-17T11:00:00Z"));
    const rows = readMemory(hermes, "activity-book");
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0].failed, ["no age range on the cover"]);
    assert.match(rows[0].lesson, /do differently: print the age range/);
    assert.match(rows[1].lesson, /^passed: opened interior.pdf/);
    recordPackMemory({ ...base, roadmapItem: "income-unit-economics", taskText: "profit" }, verdict("B", true), new Date());
    assert.equal(readMemory(hermes, "no-pack").length, 0);
    assert.equal(fs.readdirSync(path.join(hermes, "rick-skill-memory")).length, 1, "a type without a pack leaves no memory file");
  });
});

describe("the doctor's needs-pack step: list, one log line, told once per task", () => {
  it("lists the waiting tasks, writes needs-pack.json, and alerts only for tasks not yet told about", () => {
    const missing = [{ roadmap_item: "income-a" }, { roadmap_item: "income-b" }];
    const first = planNeedsPack(missing, {});
    assert.deepEqual(first.fresh, ["income-a", "income-b"]);
    assert.match(String(first.alert), /2 task\(s\) wait for a skill pack/);
    assert.match(String(first.line), /income-a, income-b/);
    const again = planNeedsPack(missing, { "needs-pack:income-a": true, "needs-pack:income-b": true });
    assert.equal(again.alert, null, "told once");
    assert.deepEqual(planNeedsPack([...missing, { roadmap_item: "income-c" }], { "needs-pack:income-a": true, "needs-pack:income-b": true }).fresh, ["income-c"]);
    assert.deepEqual(planNeedsPack([], {}), { items: [], line: null, fresh: [], alert: null });
    const dir = tmp("sp-np-");
    const file = writeNeedsPack(dir, first.items, new Date("2026-10-17T12:00:00Z"));
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { at: "2026-10-17T12:00:00.000Z", count: 2, items: ["income-a", "income-b"] });
  });
});

describe("END TO END: the real Inspector gate leaves the memory line (removing the call fails this)", () => {
  it("a verdict through inspectBeforeGate with packs on writes one record; with packs off, none", async () => {
    const hermes = tmp("sp-e2e-h-");
    const repo = repoWithPack();
    const sh = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: repo, encoding: "utf8" }).trim();
    sh("init", "-q", "-b", "main", ".");
    fs.mkdirSync(path.join(repo, "RickVault", "07 Knowledge", "Skills"), { recursive: true });
    fs.writeFileSync(path.join(repo, "RickVault", "07 Knowledge", "Skills", "inspection-rubric.md"), "# rubric\n");
    fs.writeFileSync(path.join(repo, "a.ts"), "x\n");
    sh("add", "-A");
    sh("commit", "-qm", "c");
    const head = sh("rev-parse", "HEAD");
    fs.writeFileSync(path.join(hermes, "RICK_INSPECTOR.json"), JSON.stringify({ enabled: true }));
    const runner: InspectorRunner = { id: "fake", run: async () => ({ kind: "ok", text: JSON.stringify({ grade: "C", ran: ["opened it"], wrong: ["no age range on the cover"], fix: ["print the age range"], check: [], lesson: "new", pattern: "cover missing age", rubric: [{ line: "MUST 1", result: "pass", evidence: "opened the rubric target" }] }), model: "m", tokensIn: 1, tokensOut: 1, costUsd: 0, denials: [] }) };
    const args = { hermesHome: hermes, repoDir: repo, headSha: head, branch: "b", roadmapItem: "michael-income-activity-book-pipeline-a98beb", taskText: "Build the activity book", prDescription: "d", changedFiles: ["a.ts"], redosSoFar: 0, runner };
    await inspectBeforeGate({ ...args, pr: 981 });
    assert.deepEqual(readMemory(hermes, "activity-book"), [], "packs off: no memory");
    fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
    await inspectBeforeGate({ ...args, pr: 982 });
    const rows = readMemory(hermes, "activity-book");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].grade, "C");
    assert.deepEqual(rows[0].failed, ["no age range on the cover"]);
  });
});

describe("learn from every B: a job that finally passes teaches the next job of its type", () => {
  const ITEM = "michael-income-activity-book-pipeline-a98beb";
  const verdict = (over: Partial<InspectionVerdict>): InspectionVerdict => ({ schemaVersion: 1, pr: 950, branch: "b", roadmapItem: ITEM, verdict: "FAIL", grade: "C", wrong: ["cover has no age range"], fix: ["Put the kids age range on the cover"], check: [], lesson: "new", pattern: "no age range", ran: ["opened cover.pdf"], model: "m", tokensIn: 0, tokensOut: 0, costUsd: 0, inspectedAt: "2026-10-18T10:00:00.000Z", headSha: "a".repeat(40), denials: [], ...over }) as InspectionVerdict;
  const setup = () => {
    const hermes = tmp("sp-learn-");
    const repo = repoWithPack();
    fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
    return { hermes, repo };
  };
  it("a pass whose lessons are all too specific saves no rule and the learning log says why (file, line, task)", async () => {
    const { learnAfterPass } = await import("../rick-inspector/gate");
    const { saveVerdict } = await import("../rick-inspector/store");
    const { readRules } = await import("./rules");
    const { hermes, repo } = setup();
    const opts = { hermesHome: hermes, repoDir: repo, roadmapItem: ITEM, taskText: "Build the activity book pipeline", distill: async () => ["Change only rick/plans/foo.md and add a row.", "At line 150 fix the root.", `Finish ${ITEM} first.`] };
    saveVerdict(hermes, verdict({}));
    const pass = verdict({ verdict: "PASS", grade: "B", wrong: [], fix: [], pr: 953, headSha: "d".repeat(40), inspectedAt: "2026-10-18T11:00:00.000Z" });
    await learnAfterPass(opts as never, pass, new Date("2026-10-18T11:00:02Z"));
    assert.equal(readRules(hermes, "activity-book").filter((r) => /rick\/plans|line 150/.test(r.text)).length, 0, "none of the three specific rules was kept");
    const log = fs.readFileSync(path.join(hermes, "rick-skill-memory", "learned.log"), "utf8");
    assert.match(log, /too_specific=3 \[names a file or path: Change only rick\/plans\/foo\.md/);
    assert.match(log, /names a line number or range: At line 150/);
    assert.match(log, /names a task or item/);
  });
  it("a pass after a failed try saves rules once; a first-try pass saves none; workers and the Inspector are shown them", async () => {
    const { learnAfterPass } = await import("../rick-inspector/gate");
    const { saveVerdict } = await import("../rick-inspector/store");
    const { readRules, rulesLines } = await import("./rules");
    const { buildInspectorPrompt } = await import("../rick-inspector/prompt");
    const { hermes, repo } = setup();
    const opts = { hermesHome: hermes, repoDir: repo, roadmapItem: ITEM, taskText: "Build the activity book pipeline" };
    const pass = verdict({ verdict: "PASS", grade: "B", wrong: [], fix: [], pr: 951, headSha: "b".repeat(40), inspectedAt: "2026-10-18T11:00:00.000Z" });
    await learnAfterPass(opts, pass, new Date("2026-10-18T11:00:01Z"));
    assert.equal(readRules(hermes, "activity-book").length, 0, "first try: nothing to learn");
    saveVerdict(hermes, verdict({}));
    await learnAfterPass(opts, pass, new Date("2026-10-18T11:00:02Z"));
    const rules = readRules(hermes, "activity-book");
    assert.ok(rules.length >= 1 && rules.length <= 3);
    assert.match(rules.map((r) => r.text).join(" "), /age range/i);
    await learnAfterPass(opts, pass, new Date("2026-10-18T11:00:03Z"));
    assert.equal(readRules(hermes, "activity-book").length, rules.length, "once per passing patch");
    assert.match(fs.readFileSync(path.join(hermes, "rick-skill-memory", "learned.log"), "utf8"), /type=activity-book/);
    // the next worker of this type starts with the rules
    const keys = ["HERMES_HOME", "RICK_REPO_ROOT"];
    const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    Object.assign(process.env, { HERMES_HOME: hermes, RICK_REPO_ROOT: repo });
    try {
      const p = buildWorkerLaunchPrompt({ title: "Build the activity book pipeline", roadmap_item: ITEM, task_id: "rt_y" });
      assert.match(p, /RULES LEARNED FROM EARLIER FAILED TRIES[\s\S]*age range/i);
    } finally {
      for (const k of keys) (before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]));
    }
    // and the Inspector is told to check them
    const prompt = buildInspectorPrompt({ prNumber: 1, branch: "b", roadmapItem: ITEM, taskText: "t", prDescription: "d", changedFiles: ["a"], rubric: "R", lessons: [], pack: { type: "activity-book", text: "T", ids: ["MUST 1"], rules: rulesLines(hermes, "activity-book") } });
    assert.match(prompt, /LEARNED RULES for "activity-book"[\s\S]*age range[\s\S]*Check that the work follows each learned rule/i);
  });
  it("with packs off nothing is learned", async () => {
    const { learnAfterPass } = await import("../rick-inspector/gate");
    const { saveVerdict } = await import("../rick-inspector/store");
    const { readRules } = await import("./rules");
    const { hermes, repo } = setup();
    fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: false }));
    saveVerdict(hermes, verdict({}));
    await learnAfterPass({ hermesHome: hermes, repoDir: repo, roadmapItem: ITEM, taskText: "x" }, verdict({ verdict: "PASS", grade: "B", inspectedAt: "2026-10-18T11:00:00.000Z" }), new Date());
    assert.equal(readRules(hermes, "activity-book").length, 0);
  });
});

describe("END TO END: the real Inspector gate learns from a pass after a failed try, and hands the rules to the next Inspector (removing either call fails this)", () => {
  it("fail, then pass: rules are saved; the next inspection's prompt carries them; a first-try pass saves none", async () => {
    const hermes = tmp("sp-learn-e2e-h-");
    const repo = repoWithPack();
    const sh = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: repo, encoding: "utf8" }).trim();
    sh("init", "-q", "-b", "main", ".");
    fs.mkdirSync(path.join(repo, "RickVault", "07 Knowledge", "Skills"), { recursive: true });
    fs.writeFileSync(path.join(repo, "RickVault", "07 Knowledge", "Skills", "inspection-rubric.md"), "# rubric\n");
    fs.writeFileSync(path.join(repo, "a.ts"), "x\n");
    sh("add", "-A");
    sh("commit", "-qm", "c");
    const head = sh("rev-parse", "HEAD");
    fs.writeFileSync(path.join(hermes, "RICK_INSPECTOR.json"), JSON.stringify({ enabled: true }));
    fs.writeFileSync(path.join(hermes, "RICK_SKILL_PACKS.json"), JSON.stringify({ enabled: true }));
    const prompts: string[] = [];
    const say = (grade: string, extra: Record<string, unknown> = {}): InspectorRunner => ({
      id: "fake",
      run: async ({ prompt }) => {
        prompts.push(prompt);
        return { kind: "ok", text: JSON.stringify({ grade, ran: ["opened it"], wrong: grade === "C" ? ["no age range on the cover"] : [], fix: grade === "C" ? ["Put the kids age range on the cover"] : [], check: [], lesson: "new", pattern: grade === "C" ? "cover missing age" : "clean", rubric: [{ line: "MUST 1", result: "pass", evidence: "opened the rubric target" }], ...extra }), model: "m", tokensIn: 1, tokensOut: 1, costUsd: 0, denials: [] };
      },
    });
    const ITEM = "michael-income-activity-book-pipeline-a98beb";
    const base = { hermesHome: hermes, repoDir: repo, headSha: head, branch: "b", roadmapItem: ITEM, taskText: "Build the activity book", prDescription: "d", changedFiles: ["a.ts"] };
    const rulesFile = path.join(hermes, "rick-skill-memory", "activity-book.rules.json");
    // a first-try pass teaches nothing
    const first = await inspectBeforeGate({ ...base, pr: 990, redosSoFar: 0, runner: say("B"), now: new Date("2026-10-18T09:00:00Z") });
    assert.equal(first.kind, "pass");
    assert.equal(fs.existsSync(rulesFile), false, "first try: no rules");
    // a failed try for ANOTHER task is not this task's lesson
    await inspectBeforeGate({ ...base, roadmapItem: "michael-income-activity-book-other", pr: 991, redosSoFar: 0, runner: say("C"), now: new Date("2026-10-18T10:00:00Z") });
    // this task: fail, then pass
    const failed = await inspectBeforeGate({ ...base, pr: 992, redosSoFar: 0, runner: say("C"), now: new Date("2026-10-18T10:30:00Z") });
    assert.equal(failed.kind, "send_back");
    const passed = await inspectBeforeGate({ ...base, pr: 993, redosSoFar: 1, runner: say("B"), now: new Date("2026-10-18T11:00:00Z") });
    assert.equal(passed.kind, "pass");
    const saved = JSON.parse(fs.readFileSync(rulesFile, "utf8")) as { rules: Array<{ text: string }> };
    assert.ok(saved.rules.length >= 1 && saved.rules.length <= 3);
    assert.match(saved.rules.map((r) => r.text).join(" "), /age range/i);
    // the next job of this type: the Inspector's prompt carries the rules
    prompts.length = 0;
    await inspectBeforeGate({ ...base, pr: 994, redosSoFar: 0, runner: say("B"), now: new Date("2026-10-18T12:00:00Z") });
    assert.match(prompts[0], /LEARNED RULES for "activity-book"[\s\S]*age range[\s\S]*END LEARNED RULES/i);
    assert.match(prompts[0], /Check that the work follows each learned rule/);
    // and the learning is recorded once
    assert.match(fs.readFileSync(path.join(hermes, "rick-skill-memory", "learned.log"), "utf8"), /item=michael-income-activity-book-pipeline-a98beb type=activity-book via=fixes/);
  });
});

describe("the business side (roadmap items 30 to 74) never sits idle for lack of a pack", () => {
  const real = loadPackIndex(path.resolve(__dirname, "../../.."));
  const ITEMS: Record<string, string> = {
    "michael-skills-local-business-playbook-b96b13": "research-note", "michael-skills-etsy-digital-playbook-0a4e77": "research-note", "michael-skills-kdp-coloring-playbook-e4e7b4": "research-note",
    "michael-skills-video-and-clipping-playbook-00cef1": "research-note", "michael-skills-remaining-areas-429dea": "research-note", "michael-income-apps-games-store-expert-ea8be2": "research-note",
    "income-kdp-research": "research-note", "income-pod-research": "research-note", "income-shorts-research": "research-note", "income-stock-research": "research-note",
    "michael-omni-business-setup-before-first-sale-80a1": "business-plan", "income-affiliate-plan": "business-plan", "income-assistant": "business-plan", "michael-income-clipping-f2abc3": "business-plan",
    "michael-income-idea-scoring-all-14-be0203": "scoring", "michael-income-unit-economics-b07755": "scoring", "michael-income-keep-or-drop-6dd09c": "scoring", "income-discover-avenues": "scoring", "income-saas-niche": "scoring",
    "michael-launch-readiness-063324": "checklist", "michael-launch-readiness-customer-launch-checklist-additions-1": "checklist",
    "income-kdp-draft-3": "draft-product", "income-pod-draft-3": "draft-product", "income-shorts-draft-3": "draft-product", "income-gumroad-draft": "draft-product", "income-newsletter-draft": "draft-product", "income-stock-content": "draft-product", "income-longform-assemble": "draft-product",
    "income-batch-gate-listings": "batch-gate", "income-shorts-batch-gate": "batch-gate",
    "michael-income-sales-distribution-1": "business-plan", "michael-omni-pilot-customer-c8e6c1": "proposal", "michael-runelock-lead-finder-and-email-2d57c5": "proposal", "michael-runelock-quote-drafter-7d728e": "proposal", "michael-runelock-website-assistant-rick-fa7aae": "customer-service-bot",
    "income-websites": "website-build", "income-weekly-report": "code-feature", "income-editor-core": "code-feature", "income-mobile-apps": "code-feature",
    "michael-income-coloring-book-pipeline-55465c": "coloring-book", "michael-income-activity-book-pipeline-a98beb": "activity-book",
  };
  it("every business item maps to exactly its pack (no 'no pack', no ambiguity), and every new pack has the files a worker reads", () => {
    assert.ok(real, "skills/index.json loads");
    for (const [item, type] of Object.entries(ITEMS)) assert.equal(packForTask({ roadmap_item: item }, real)?.type, type, item);
    for (const type of ["business-plan", "scoring", "checklist", "draft-product", "batch-gate"]) {
      const pack = readPack(path.resolve(__dirname, "../../.."), type);
      assert.ok(pack && pack.skill.length > 500 && /MUST 1\./.test(pack.rubric), type);
      assert.match(pack!.rubric, /MUST \d+\. [^\n]*(draft|nothing|Nothing|docs only)/i, `${type}: a draft-only / nothing-published line is a MUST`);
      assert.match(pack!.skill, /Draft and plan only/, `${type}: the hard rules are in the pack`);
    }
  });
  it("every pack that points at skills/RESEARCH-BLOCKER-OPTIONS.md points at a file that exists", () => {
    const root = path.resolve(__dirname, "../../..");
    assert.ok(fs.existsSync(path.join(root, "skills", "RESEARCH-BLOCKER-OPTIONS.md")));
    for (const t of ["business-plan", "scoring", "checklist", "draft-product", "batch-gate"]) assert.match(readPack(root, t)!.skill, /skills\/RESEARCH-BLOCKER-OPTIONS\.md/, t);
  });
  it("no business item matches two packs by roadmap item (the first match wins, so a double match would hide a wrong pack)", () => {
    for (const item of Object.keys(ITEMS)) {
      const hits = Object.entries(real!.types).filter(([, m]) => (m.roadmapItems ?? []).some((p) => (p.endsWith("*") ? item.startsWith(p.slice(0, -1)) : item === p || item.startsWith(`${p}-`)))).map(([k]) => k);
      assert.equal(hits.length, 1, `${item}: ${hits.join(",")}`);
    }
  });
  it("research that cannot read a source must say so with confidence LOW and invent nothing (in the research pack and every pack that researches)", () => {
    const root = path.resolve(__dirname, "../../..");
    assert.match(readPack(root, "research-note")!.rubric, /confidence LOW/);
    for (const t of ["business-plan", "scoring", "draft-product"]) assert.match(readPack(root, t)!.skill, /confidence LOW/, t);
  });
});

describe("the local workers pilot items have a pack", () => {
  const index = loadPackIndex(path.resolve(__dirname, "..", "..", ".."));
  it("pilot demo-site items use the local-website-demo pack and pilot test-first items the code-feature pack, so 'no pack, no job' does not hold them", () => {
    for (const slug of ["bakery", "plumber", "barber", "yoga", "landscaper"]) {
      const m = packForTask({ roadmap_item: `michael-pilot-demo-site-${slug}-one-page-demo-sit-2e7126`, title: `pilot-demo-site-${slug}: one page demo site` }, index);
      assert.equal(m?.type, "local-website-demo", slug);
    }
    for (const slug of ["duration", "bytes", "chunk", "cron", "csv"]) {
      const m = packForTask({ roadmap_item: `michael-pilot-test-first-${slug}-x-0759b9`, title: `pilot-test-first-${slug}: a function with tests` }, index);
      assert.equal(m?.type, "code-feature", slug);
    }
    const gate = (roadmap_item: string, title: string) => hasPackOrPacksOff({ roadmap_item, title }, { enabled: true, index, hasFiles: (type) => Boolean(index?.types[type]?.files?.length) });
    assert.ok(gate("michael-pilot-test-first-csv-x-c1d010", "pilot-test-first-csv"));
    assert.ok(gate("michael-pilot-demo-site-bakery-one-page-demo-sit-2e7126", "pilot-demo-site-bakery"));
    // the item names the doctor really gave the 10 pilot tasks (from the live ledger, 2026-10-26)
    for (const real of ["michael-pilot-demo-site-bakery-one-page-demo-sit-2e7126", "michael-pilot-demo-site-plumber-one-page-demo-si-91a3c7", "michael-pilot-demo-site-barber-one-page-demo-sit-75453e", "michael-pilot-demo-site-yoga-one-page-demo-site-8be66b", "michael-pilot-demo-site-landscaper-one-page-demo-d51c77", "michael-pilot-test-first-duration-parseduration-0759b9", "michael-pilot-test-first-bytes-formatbytes-print-20939d", "michael-pilot-test-first-chunk-chunk-splits-a-li-c041c6", "michael-pilot-test-first-cron-nextrun-finds-the-5e26d5", "michael-pilot-test-first-csv-parsecsv-reads-quot-c1d010"]) assert.ok(gate(real, real), real);
  });
});
