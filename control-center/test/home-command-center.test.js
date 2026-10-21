import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTheme, normalizeTheme, themeStylesheet, themeAgentArt } from "../lib/theme.js";
import { buildHomeModel, bucketCounts, parseLogLines, supervisorModel } from "../lib/home-data.js";
import { renderModernHome, sparklineSvg } from "../lib/modern-home.js";
import { parseWindowsMemory } from "../lib/pc-stats.js";
import { launchNextTask } from "../lib/loop-launch.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOW = new Date("2026-10-12T20:00:00.000Z");

function sources(over = {}) {
  return {
    theme: loadTheme({}),
    agents: [
      { SPECIALIST_ID: "scout", DURABLE_AGENT_ID: "agent_scout", DISPLAY_NAME: "Scout", ROLE: "Research", DOMAIN: "research", HEALTH_STATUS: "HEALTHY" },
      { SPECIALIST_ID: "forge", DURABLE_AGENT_ID: "agent_forge", DISPLAY_NAME: "Forge", ROLE: "Software Engineering", DOMAIN: "software", HEALTH_STATUS: "HEALTHY" },
    ],
    tasks: [
      { task_id: "t1", title: "Build it", roadmap_item: "build-it", state: "RUNNING", assigned_permanent_ai_id: "agent_forge", active_worker_job_id: "j1", priority: 1 },
      { task_id: "t2", title: "Next", roadmap_item: "next", state: "READY", priority: 2 },
      { task_id: "t3", title: "Old", roadmap_item: "old", state: "DONE", assigned_permanent_ai_id: "agent_forge", finished_at: "2026-10-12T10:00:00.000Z" },
      { task_id: "t4", title: "Stuck", roadmap_item: "stuck", state: "BLOCKED_DEPENDENCY" },
    ],
    jobs: [
      { worker_job_id: "j1", task_id: "t1", state: "RUNNING", started_at: "2026-10-12T19:00:00.000Z" },
      { worker_job_id: "j0", task_id: "t3", state: "SUCCEEDED", started_at: "2026-10-12T09:30:00.000Z", finished_at: "2026-10-12T10:00:00.000Z" },
    ],
    gates: [{ gate_id: "g1", status: "PENDING", pr_number: 9, roadmap_item: "x", created_at: "2026-10-12T19:50:00.000Z" }],
    worker: { active: { taskName: "Build it" }, queued: [] },
    heartbeat: { written_at: "2026-10-12T19:58:00Z", result: "PASS" },
    passes: ["2026-10-12T19:50:00.000Z", "2026-10-12T19:55:00.000Z"],
    doctorLog: [
      { at: "2026-10-12T19:55:00.000Z", text: "No change. A worker is running or a gate is waiting." },
      { at: "2026-10-12T19:56:00.000Z", text: "Launched worker for build-it." },
    ],
    statusEvents: [],
    sentinel: { failures: 0 },
    humanAttention: false,
    killSwitch: false,
    pc: { memory: null, memoryHistory: [], gpu: null },
    chat: { status: "READY" },
    chatModel: "glm-5.3",
    supervisorModel: "gpt-4.1-mini",
    ...over,
  };
}

test("theme file loads, and bad colors or art paths fall back", () => {
  const t = loadTheme({});
  assert.equal(t.id, "rick");
  assert.equal(t.featuredAgents.length, 5);
  assert.match(t.art.avatar, /^\/art\//);
  const bad = normalizeTheme({ colors: { bg: "red;}body{x:y" }, art: { avatar: "javascript:alert(1)", agents: { a: "/art/../x" } } });
  assert.equal(bad.colors.bg, "#02080d");
  assert.equal(bad.art.avatar, "");
  assert.deepEqual(bad.art.agents, {});
  assert.match(themeStylesheet(t), /--accent: #/);
  assert.equal(themeAgentArt(t, "nobody", "security"), t.art.families.security);
  assert.equal(loadTheme({ RICK_CC_THEME: "missing-theme" }).id, "rick");
});

test("home model uses ledger, heartbeat, and doctor log; nothing invented", () => {
  const m = buildHomeModel(sources(), NOW);
  const kpi = Object.fromEntries(m.kpis.map((k) => [k.id, k]));
  assert.equal(kpi.agents.value, "1");
  assert.equal(kpi.running.value, "1");
  assert.equal(kpi.completed.value, "1");
  assert.equal(kpi.memory.value, "—");
  assert.equal(kpi.health.value, "100%");
  assert.equal(m.status.gpuPct, null);
  const forge = m.orchestration.find((a) => a.id === "forge");
  assert.equal(forge.status, "Working");
  assert.equal(forge.done, 1);
  assert.equal(m.activeTasks[0].agent, "Forge");
  assert.equal(m.activeTasks[0].stageLabel, "Worker running 2/6");
  assert.equal(m.approvalsPending, 1);
  assert.ok(m.feed.every((f) => !/^No change/.test(f.text)));
  assert.ok(m.feed.some((f) => f.kind === "gate"));
  assert.equal(m.canLaunch, false);
  assert.equal(m.launchBlockedReason, "A worker is already running");
  assert.deepEqual(
    m.rick.models.map((x) => x.name),
    ["glm-5.3", "Composer 2.5", "gpt-4.1-mini"],
  );
});

test("missing sources show dashes, not numbers", () => {
  const m = buildHomeModel(
    sources({ agents: [], tasks: [], jobs: [], gates: [], heartbeat: null, passes: [], sentinel: null, humanAttention: null, doctorLog: [], worker: null }),
    NOW,
  );
  const kpi = Object.fromEntries(m.kpis.map((k) => [k.id, k]));
  assert.equal(kpi.agents.value, "—");
  assert.equal(kpi.uptime.value, "—");
  assert.equal(kpi.health.value, "—");
  assert.equal(m.performance.successRate, null);
  assert.equal(m.performance.avgMinutes, null);
  assert.equal(m.rick.online, false);
});

test("paused loop: launch refused, pause button says resume", () => {
  const m = buildHomeModel(sources({ killSwitch: true, worker: null }), NOW);
  assert.equal(m.canLaunch, false);
  assert.equal(m.launchBlockedReason, "Rick is paused");
  const html = renderModernHome(null, { model: m, csrf: "c" });
  assert.match(html, /Resume loop/);
  assert.match(html, /name="enabled" value="0"/);
  assert.match(html, /action="\/loop\/launch-next"[\s\S]*disabled/);
});

test("rendered home has the mockup sections and no inline styles", () => {
  const html = renderModernHome(null, { model: buildHomeModel(sources(), NOW), csrf: "c" });
  for (const h of ["Agent Orchestration", "Active Tasks", "Live Activity Feed", "Performance (24h)", "Workflow Overview", "Quick Actions"]) {
    assert.ok(html.includes(h), h);
  }
  assert.equal((html.match(/data-kpi=/g) || []).length, 7);
  assert.doesNotMatch(html, /style=/);
  assert.match(html, /href="\/approvals"/);
  assert.match(html, /href="\/opportunities"/);
  assert.match(html, /action="\/kill-switch"/);
});

test("sparkline and helpers", () => {
  assert.match(sparklineSvg(null), /No history/);
  assert.match(sparklineSvg([0, 2, 1], "x"), /polyline/);
  assert.deepEqual(bucketCounts(["2026-10-12T19:30:00Z", "2026-10-12T17:30:00Z"], NOW, 3, 3_600_000), [1, 0, 1]);
  assert.equal(parseLogLines("junk\n2026-10-12T19:00:00Z hello\n").length, 1);
  assert.equal(supervisorModel({}), "gpt-4.1-mini");
  assert.equal(supervisorModel({ OPENAI_REVIEW_MODEL: "x" }), "x");
  assert.deepEqual(parseWindowsMemory("33478736 14123040"), { totalGb: 31.9, usedGb: 18.5, usedPct: 58 });
  assert.equal(parseWindowsMemory("nope"), null);
});

test("launch next task: refused when paused or busy, starts the pass otherwise", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-launch-"));
  const script = path.join(dir, "once.sh");
  writeFileSync(script, "#!/bin/bash\n");
  const env = { HERMES_HOME: dir, RICK_CC_LAUNCH_SCRIPT: script, RICK_KILL_SWITCH_FILE: path.join(dir, "kill.json") };
  writeFileSync(env.RICK_KILL_SWITCH_FILE, JSON.stringify({ enabled: true }));
  let started = 0;
  const start = async () => ({ started: ++started > 0 });
  assert.equal((await launchNextTask({ env, start })).ok, false);
  assert.equal(started, 0);
  writeFileSync(env.RICK_KILL_SWITCH_FILE, JSON.stringify({ enabled: false }));
  const busy = await launchNextTask({ env, start: async () => ({ busy: true }) });
  assert.equal(busy.ok, false);
  assert.match(busy.note, /already running/);
  assert.equal((await launchNextTask({ env, start })).ok, true);
  assert.equal(started, 1);
});

test("home.css carries no !important and Home does not load styles.css", () => {
  const css = readFileSync(path.join(ROOT, "public/home.css"), "utf8");
  assert.doesNotMatch(css, /!important/);
  const src = readFileSync(path.join(ROOT, "lib/modern-home.js"), "utf8");
  assert.doesNotMatch(src, /styles\.css/);
  assert.match(src, /\/home\.css/);
});

test("uptime counts unique 5-minute slots and never passes 100%", () => {
  const passes = [];
  for (let i = 0; i < 24; i++) {
    const t = Date.parse("2026-10-12T18:00:00Z") + i * 300_000;
    passes.push(new Date(t).toISOString(), new Date(t + 20_000).toISOString(), new Date(t + 90_000).toISOString());
  }
  const m = buildHomeModel(sources({ passes }), NOW);
  const k = m.kpis.find((x) => x.id === "uptime");
  assert.equal(k.value, "100%");
  const [, covered, expected] = k.sub.match(/(\d+) of (\d+) slots/);
  assert.ok(Number(covered) <= Number(expected));
  assert.equal(Number(covered), 24);
  assert.ok(m.status.uptimePct <= 100);
});

test("health is not green while an urgent alert is recent or the loop is stalled", () => {
  const clean = buildHomeModel(sources({ humanAttention: false }), NOW);
  assert.equal(clean.health.label, "Healthy");
  assert.equal(clean.status.label, "All systems operational");

  const urgent = buildHomeModel(
    sources({
      doctorLog: [{ at: "2026-10-12T19:41:00.000Z", text: "Phone urgent: no worker running, no progress for 60 minutes" }],
    }),
    NOW,
  );
  assert.equal(urgent.health.kind, "bad");
  assert.notEqual(urgent.health.label, "Healthy");
  assert.notEqual(urgent.status.label, "All systems operational");
  assert.equal(urgent.status.kind, urgent.health.kind);
  assert.match(urgent.status.detail, /no progress for 60 minutes/);
  assert.ok(urgent.health.pct < 100);

  const old = buildHomeModel(
    sources({ humanAttention: false, doctorLog: [{ at: "2026-10-12T10:00:00.000Z", text: "Phone urgent: old" }] }),
    NOW,
  );
  assert.equal(old.health.label, "Healthy");

  const attention = buildHomeModel(sources({ humanAttention: true }), NOW);
  assert.equal(attention.health.kind, "bad");

  const idle = buildHomeModel(
    sources({
      humanAttention: false,
      tasks: [{ task_id: "t2", title: "Next", roadmap_item: "next", state: "READY" }],
      jobs: [{ worker_job_id: "j0", state: "SUCCEEDED", started_at: "2026-10-12T15:00:00Z", finished_at: "2026-10-12T15:30:00Z" }],
      gates: [],
      worker: null,
    }),
    NOW,
  );
  assert.equal(idle.health.label, "Stalled");
  assert.notEqual(idle.health.kind, "ok");
  assert.equal(idle.status.label, "Stalled");
});

test("active task badge shows real stage; waiting and escalated look different", () => {
  const m = buildHomeModel(
    sources({
      tasks: [
        { task_id: "a", title: "Gate", roadmap_item: "a", state: "RUNNING", gate_id: "g1", priority: 1 },
        { task_id: "b", title: "Wait", roadmap_item: "b", state: "WAITING_HUMAN_FOREGROUND", priority: 2 },
        { task_id: "c", title: "Esc", roadmap_item: "c", state: "ESCALATED", priority: 3 },
      ],
    }),
    NOW,
  );
  const by = Object.fromEntries(m.activeTasks.map((t) => [t.id, t]));
  assert.equal(by.a.stepNumber, 4);
  assert.equal(by.a.stageLabel, "Gate posted 4/6");
  assert.equal(by.b.stepNumber, null);
  assert.equal(by.b.stageLabel, "Waiting on you");
  assert.equal(by.c.stageLabel, "Escalated");
  const html = renderModernHome(null, { model: m, csrf: "c" });
  assert.match(html, /tone-escalated/);
  assert.match(html, /bar-waiting/);
  assert.match(html, /bar-progress/);
  assert.doesNotMatch(html, /style=/);
});

test("launch next task uses the pass script's own lock: a held lock is refused, a free one starts", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-launch-real-"));
  const lock = path.join(dir, "wd.lock");
  const pass = path.join(ROOT, "..", "scripts", "rick-watchdog-pass.sh");
  const repo = path.join(dir, "repo");
  mkdirSync(path.join(repo, "node_modules", ".bin"), { recursive: true });
  writeFileSync(path.join(repo, "node_modules", ".bin", "tsx"), "#!/bin/bash\nsleep 1\n", { mode: 0o755 });
  // The pass refuses a loop checkout that is not a complete git tree (L-023), so the fixture is a real one-file repository.
  writeFileSync(path.join(repo, "README.md"), "fixture\n");
  const g = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: repo, stdio: "ignore" });
  g("init", "-q", "-b", "main");
  g("add", "README.md");
  g("commit", "-q", "-m", "fixture");
  g("update-ref", "refs/remotes/origin/main", "HEAD"); // the pass builds its scheduled copy from origin/main
  const once = path.join(dir, "once.sh");
  writeFileSync(once, `#!/bin/bash\nexec bash "${pass}"\n`);
  const env = {
    ...process.env,
    HERMES_HOME: dir,
    RICK_CC_LAUNCH_SCRIPT: once,
    RICK_KILL_SWITCH_FILE: path.join(dir, "kill.json"),
    RICK_WATCHDOG_LOCK: lock,
    RICK_LOOP_DOCTOR_REPO: repo,
    TMPDIR: dir, // the pass's copy of the fixture lives under this test's own folder, not in /tmp
  };
  writeFileSync(env.RICK_KILL_SWITCH_FILE, JSON.stringify({ enabled: false }));
  const holder = spawn("flock", [lock, "sleep", "6"], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 300));
  writeFileSync(`${lock}.meta`, `${holder.pid} ${Math.floor(Date.now() / 1000)}\n`);
  const refused = await launchNextTask({ env });
  holder.kill();
  assert.equal(refused.ok, false);
  assert.match(refused.note, /already running/);
  await new Promise((r) => setTimeout(r, 300));
  const started = await launchNextTask({ env });
  assert.equal(started.ok, true);
});

test("uptime below 95% is not Healthy, even with a fresh last pass (the 10-14 reboot gap)", () => {
  // 24h of passes with a 6-hour hole in the middle: the PC was restarted and nobody signed in.
  const passes = [];
  const start = Date.parse("2026-10-11T20:00:00Z"); // NOW is 2026-10-12T20:00Z
  for (let i = 0; i < 288; i++) {
    const t = start + i * 300_000;
    const hour = (t - start) / 3_600_000;
    if (hour >= 8 && hour < 14) continue;
    passes.push(new Date(t).toISOString());
  }
  const m = buildHomeModel(sources({ passes, humanAttention: false }), NOW);
  assert.ok(m.status.uptimePct < 95, `uptime ${m.status.uptimePct}`);
  assert.notEqual(m.health.label, "Healthy");
  assert.equal(m.health.label, "Had gaps today");
  assert.equal(m.health.kind, "warn");
  assert.notEqual(m.status.label, "All systems operational");
  assert.match(m.status.detail, /missed \d+ of \d+ five-minute checks/);
  assert.ok(m.health.pct < 100);
  assert.ok(m.health.problems.some((p) => /Loop ran at least 95%/.test(p)));

  // full coverage stays Healthy
  const full = [];
  for (let i = 0; i < 288; i++) full.push(new Date(start + i * 300_000).toISOString());
  const ok = buildHomeModel(sources({ passes: full, humanAttention: false }), NOW);
  assert.equal(ok.health.label, "Healthy");
  assert.equal(ok.status.label, "All systems operational");
});

test("memory tile says why there is no reading instead of a vague 'No PC reading yet'", () => {
  const failed = buildHomeModel(sources({ pc: { memory: null, memoryHistory: [], gpu: null, error: "ENOENT" } }), NOW);
  assert.match(failed.kpis.find((k) => k.id === "memory").sub, /PC reading failed \(ENOENT\)/);
  const waiting = buildHomeModel(sources({ pc: { memory: null, memoryHistory: [], gpu: null } }), NOW);
  assert.doesNotMatch(waiting.kpis.find((k) => k.id === "memory").sub, /No PC reading yet/);
});
