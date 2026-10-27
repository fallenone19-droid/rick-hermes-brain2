import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { planDoctorPass, type DoctorJob } from "./decide";
import { whyNotStarting, type LoopContext } from "./next-action";
import { pauseSentence, readPause, writePause } from "../../../control-center/lib/rick-pause.js";
import { pauseBannerHtml } from "../../../control-center/lib/modern-home.js";

const now = new Date("2026-10-16T20:00:00.000Z");
const running = (id: string): DoctorJob => ({ id, taskId: `rt_${id}`, roadmapItem: id, startedAt: "2026-10-16T19:50:00.000Z", doctorRetries: 0, runStatus: "RUNNING", prNumber: null, prAlreadyGated: false });
const base = { now, runnableTaskCount: 3, waitingGateCount: 0, launchesToday: 0, lastProgressAt: null, idleAlertOpen: false, heals: [] };
const kinds = (a: ReturnType<typeof planDoctorPass>) => a.map((x) => x.kind);
const tmp = () => mkdtempSync(path.join(os.tmpdir(), "rick-pause-test-"));

test("paused: no worker starts even with free slots and room under every cap; the reason is logged", () => {
  const open = planDoctorPass({ ...base, jobs: [], maxWorkers: 2 });
  assert.ok(kinds(open).includes("launch_next"), "control: without the pause a worker starts");
  const paused = planDoctorPass({ ...base, jobs: [], maxWorkers: 2, pausedReason: "quality audit" });
  assert.ok(!kinds(paused).includes("launch_next"));
  const no = paused.find((a) => a.kind === "no_launch") as { reason: string } | undefined;
  assert.match(no?.reason || "", /paused \(quality audit\)/);
});

test("paused: running jobs are still collected and approved gates still land (only launching stops)", () => {
  const finished: DoctorJob = { ...running("f"), runStatus: "FINISHED", prNumber: 700 };
  const actions = planDoctorPass({ ...base, jobs: [finished], pausedReason: "quality audit" });
  assert.ok(kinds(actions).includes("publish_gate"));
  assert.ok(!kinds(actions).includes("launch_next"));
});

test("paused: also holds when plan_tasks would otherwise run (nothing runnable)", () => {
  const actions = planDoctorPass({ ...base, runnableTaskCount: 0, jobs: [], pausedReason: "quality audit" });
  assert.ok(!kinds(actions).includes("launch_next"));
});

test("paused with an allow-list: the named lane may still start, nothing else is planned, and the other limits still hold", () => {
  const p = { ...base, jobs: [], maxWorkers: 2, pausedReason: "until the 3090s", pauseAllows: ["local-agent"] };
  const go = planDoctorPass(p);
  const launch = go.find((a) => a.kind === "launch_next") as { only?: string[] } | undefined;
  assert.deepEqual(launch?.only, ["local-agent"]);
  assert.ok(!kinds(go).includes("no_launch"));
  assert.ok(!kinds(planDoctorPass({ ...p, runnableTaskCount: 0 })).includes("plan_tasks"), "a pause never plans new tasks");
  assert.ok(!kinds(planDoctorPass({ ...p, runnableTaskCount: 0 })).includes("launch_next"));
  assert.ok(!kinds(planDoctorPass({ ...p, launchesToday: 99 })).includes("launch_next"), "the daily launch limit still applies");
  assert.ok(!kinds(planDoctorPass({ ...p, waitingGateCount: 99 })).includes("launch_next"), "waiting approvals still hold it");
  assert.ok(!kinds(planDoctorPass({ ...p, stopped: true })).includes("launch_next"), "the Stop button beats the allow-list");
  const bare = planDoctorPass({ ...p, pauseAllows: [] });
  assert.ok(!kinds(bare).includes("launch_next"), "no allow-list: the Pause holds everything");
  const open = planDoctorPass({ ...base, jobs: [], maxWorkers: 2 }).find((a) => a.kind === "launch_next") as { only?: string[] };
  assert.equal(open.only, undefined, "an unpaused launch is unrestricted");
});

test("the Pause file: allow names are checked, kept only while paused, written back, and spoken", () => {
  const dir = tmp();
  try {
    const env = { RICK_PAUSE_FILE: path.join(dir, "RICK_PAUSE.json") } as unknown as NodeJS.ProcessEnv;
    writeFileSync(env.RICK_PAUSE_FILE as string, JSON.stringify({ paused: true, reason: "r", allow: ["local-agent", "local-agent", "Bad Name", 5, "x", "../etc"] }));
    assert.deepEqual(readPause(env).allow, ["local-agent"]);
    assert.match(pauseSentence(readPause(env)), /Only local-agent may start new workers/);
    writeFileSync(env.RICK_PAUSE_FILE as string, JSON.stringify({ paused: false, allow: ["local-agent"] }));
    assert.deepEqual(readPause(env).allow, [], "an allow-list means nothing when not paused");
    writePause({ paused: true, reason: "r", allow: ["local-agent"] }, env, now);
    assert.deepEqual(JSON.parse(readFileSync(env.RICK_PAUSE_FILE as string, "utf8")).allow, ["local-agent"]);
    writePause({ paused: true, reason: "r" }, env, now);
    assert.equal("allow" in JSON.parse(readFileSync(env.RICK_PAUSE_FILE as string, "utf8")), false, "the app's plain pause drops the allow-list");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the switch file: off by default, on and off again, junk means not paused", () => {
  const dir = tmp();
  try {
    const env = { RICK_PAUSE_FILE: path.join(dir, "RICK_PAUSE.json") };
    assert.equal(readPause(env).paused, false);
    writePause({ paused: true, reason: "quality audit" }, env, now);
    const p = readPause(env);
    assert.equal(p.paused, true);
    assert.equal(p.reason, "quality audit");
    assert.equal(p.since, now.toISOString());
    assert.match(pauseSentence(p), /No new workers start/);
    writePause({ paused: false }, env);
    assert.equal(readPause(env).paused, false);
    writeFileSync(env.RICK_PAUSE_FILE, "{not json");
    assert.equal(readPause(env).paused, false);
    writeFileSync(env.RICK_PAUSE_FILE, JSON.stringify({ paused: "yes" }));
    assert.equal(readPause(env).paused, false, "only the boolean true pauses");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the idle report explains a pause as a calm known cause", () => {
  const ctx = { pausedReason: "quality audit", nightShiftNow: false, cursorOutOfCredits: false, cursorRenewsOn: null, launchesToday: 0, dailyLaunchCap: 10, waitingGates: 0, waitingGateCap: 3, areaClash: false, launchProblem: null } as LoopContext;
  assert.match(whyNotStarting(ctx), /paused \(quality audit\)/);
  assert.equal(whyNotStarting({ ...ctx, pausedReason: null }), "");
});

test("banner: the title is the pause reason (without the trailing who-and-when), it shows when paused and is absent when not", () => {
  const dir = tmp();
  try {
    const env = { RICK_PAUSE_FILE: path.join(dir, "RICK_PAUSE.json") };
    assert.equal(pauseBannerHtml(env), "");
    writePause({ paused: true, reason: "workers paused until the 3090s (Michael, 10-19)" }, env, now);
    const html = pauseBannerHtml(env);
    assert.match(html, /<strong>Workers paused until the 3090s<\/strong>/, html);
    assert.doesNotMatch(html, /quality audit/i, "the old title is gone");
    assert.doesNotMatch(html, /Michael, 10-19/, "who and when stay out of the title");
    assert.match(html, /data-rick-paused="1"/);
    assert.match(html, /Rick starts no new work; jobs already running finish, and approved changes still land\./);
    writePause({ paused: true, reason: "<b>x</b> & y" }, env, now);
    assert.match(pauseBannerHtml(env), /<strong>&lt;b&gt;x&lt;\/b&gt; &amp; y<\/strong>/, "the reason is escaped");
    writePause({ paused: true, reason: "waiting for the (new) hardware" }, env, now);
    assert.match(pauseBannerHtml(env), /<strong>Waiting for the \(new\) hardware<\/strong>/, "a bracket that is part of the reason stays");
    writePause({ paused: true, reason: "" }, env, now);
    assert.match(pauseBannerHtml(env), /<strong>Paused<\/strong>/, "no reason: the switch file says Paused");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test("banner look: the stylesheet does not upper-case the paused banner's title (it read 3090S), and only that banner is exempt", () => {
  const css = readFileSync(path.resolve(__dirname, "../../../control-center/public/home.css"), "utf8");
  const exempt = /\.attention\[data-rick-paused\] strong\s*\{[^}]*text-transform:\s*none/.exec(css);
  assert.ok(exempt, "the rule for the paused banner's title is there");
  assert.match(css, /\.attention strong\s*\{[^}]*text-transform:\s*uppercase/, "other notices keep their capitals");
  const dir = tmp();
  try {
    const env = { RICK_PAUSE_FILE: path.join(dir, "RICK_PAUSE.json") };
    writePause({ paused: true, reason: "workers paused until the 3090s (Michael, 10-19)" }, env, now);
    assert.match(pauseBannerHtml(env), /<aside class="attention" role="status" data-rick-paused="1"><strong>/, "the banner carries the marker the rule matches");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
