import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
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
  assert.equal(m.activeTasks[0].stageLabel, "Worker running");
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
    sources({ agents: [], tasks: [], jobs: [], gates: [], heartbeat: null, passes: [], sentinel: null, doctorLog: [], worker: null }),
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
  assert.equal((html.match(/data-kpi=/g) || []).length, 6);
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

test("launch next task: refused when paused or busy, starts the pass otherwise", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-launch-"));
  const script = path.join(dir, "once.sh");
  writeFileSync(script, "#!/bin/bash\n");
  const env = { HERMES_HOME: dir, RICK_CC_LAUNCH_SCRIPT: script, RICK_KILL_SWITCH_FILE: path.join(dir, "kill.json") };
  writeFileSync(env.RICK_KILL_SWITCH_FILE, JSON.stringify({ enabled: true }));
  let started = 0;
  const start = () => ++started > 0;
  assert.equal(launchNextTask({ env, start }).ok, false);
  writeFileSync(env.RICK_KILL_SWITCH_FILE, JSON.stringify({ enabled: false }));
  assert.equal(launchNextTask({ env, start, lockFree: () => false }).ok, false);
  assert.equal(started, 0);
  assert.equal(launchNextTask({ env, start, lockFree: () => true }).ok, true);
  assert.equal(started, 1);
});

test("home.css carries no !important and Home does not load styles.css", () => {
  const css = readFileSync(path.join(ROOT, "public/home.css"), "utf8");
  assert.doesNotMatch(css, /!important/);
  const src = readFileSync(path.join(ROOT, "lib/modern-home.js"), "utf8");
  assert.doesNotMatch(src, /styles\.css/);
  assert.match(src, /\/home\.css/);
});
