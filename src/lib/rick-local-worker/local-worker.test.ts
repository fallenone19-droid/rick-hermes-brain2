import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import net from "node:net";
import http from "node:http";
import { hostTestRunner } from "../rick-precheck/run";
import { miniArgs, runInSandbox, type AgentRequest, type AgentRunner } from "./agent";
import { mainPublisher } from "./publish";
import { BOX_SOCKET, IN_BOX_RELAY, relayAllows, startModelRelay } from "./relay";
import { LOCAL_WORKER_DEFAULTS, readLocalWorkerConfig, type LocalWorkerConfig } from "./config";
import { attemptsToday, canStart, consecutiveFailures, foldJobs, gpuShare, msUntilPause, pauseAllowsLocal, stopState, taskIsLocal, windowState, type JobLogRow } from "./guards";
import { ORPHAN_GRACE_MS, appendJobLog, closeOrphanRuns, lockFile, readEscalations, readJobLog, releaseLock, runningNow, takeLock } from "./joblog";
import { buildAgentTask, buildFixTask, forbiddenForAgent } from "./prompt";
import { renderEscalations } from "./report";
import { runLocalJob, type JobTask, type Publisher } from "./runner";
import { FORBIDDEN_ENV, agentEnv, boxedTestRunner, bwrapAvailable, pythonChain, sandboxArgs } from "./sandbox";
import { agentPatch, applyPatch, exportRepo, makeWorktree, resetWorktree } from "./workspace";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const made: string[] = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8" });
const DAY = new Date("2026-10-27T15:00:00Z"); // 11:00 in New York: the window is open
const NIGHT = new Date("2026-10-28T03:00:00Z"); // 23:00 in New York: the factory has the GPU
const ON: LocalWorkerConfig = { ...LOCAL_WORKER_DEFAULTS, enabled: true, escalateAfter: 2 };
const TASK: JobTask = { task_id: "rt_1", roadmap_item: "test-first-fix-add", title: "test-first: make f() return 2; the test must fail first" };
/** A local task that is not a test-first fix, so only the pre-check judges its tests. */
const DEMO: JobTask = { task_id: "rt_demo", roadmap_item: "demo-site-code", title: "demo-site: change src/f.ts" };

describe("config", () => {
  it("is OFF by default, off for a broken file, and only 'enabled: true' turns it on", () => {
    const h = tmp("lw-cfg-");
    assert.equal(readLocalWorkerConfig(h).enabled, false);
    fs.writeFileSync(path.join(h, "RICK_LOCAL_WORKERS.json"), "{ nope");
    assert.equal(readLocalWorkerConfig(h).enabled, false);
    for (const v of ['"true"', "1", "null"]) {
      fs.writeFileSync(path.join(h, "RICK_LOCAL_WORKERS.json"), `{"enabled": ${v}}`);
      assert.equal(readLocalWorkerConfig(h).enabled, false, `enabled: ${v}`);
    }
    fs.writeFileSync(path.join(h, "RICK_LOCAL_WORKERS.json"), '{"enabled": true, "dailyCap": 3, "maxAttemptsPerTaskPerDay": 2, "gpuSharePercent": 40, "allowTags": ["Demo-Site"], "apiBase": "http://evil.example.com:11434", "concurrency": 9}');
    const c = readLocalWorkerConfig(h);
    assert.deepEqual([c.enabled, c.maxAttemptsPerTaskPerDay, c.gpuSharePercent, c.allowTags, c.concurrency], [true, 2, 40, ["demo-site"], 1]);
    assert.equal("dailyCap" in c, false, "the old daily cap line is ignored: launches are not capped");
    assert.deepEqual([LOCAL_WORKER_DEFAULTS.maxAttemptsPerTaskPerDay, LOCAL_WORKER_DEFAULTS.gpuSharePercent, LOCAL_WORKER_DEFAULTS.escalateAfter], [3, 50, 0], "3 tries a task a day, half the GPU, no hand-off for practice tasks");
    assert.equal(c.apiBase, LOCAL_WORKER_DEFAULTS.apiBase, "a model server outside the Tailscale or local range is ignored");
  });
});

describe("guards: window, cap, failures, switches", () => {
  const tz = "America/New_York";
  const at = (hhmm: string) => new Date(`2026-10-27T${hhmm}:00-04:00`);
  it("open 07:15 to 21:10, no new starts to 22:00, closed 22:00 to 07:15: never running inside the factory's 22:00 to 07:00", () => {
    assert.equal(windowState(at("07:14"), tz), "closed");
    assert.equal(windowState(at("07:15"), tz), "open");
    assert.equal(windowState(at("21:09"), tz), "open");
    assert.equal(windowState(at("21:10"), tz), "no_new_starts");
    assert.equal(windowState(at("21:59"), tz), "no_new_starts");
    assert.equal(windowState(at("22:00"), tz), "closed");
    assert.equal(windowState(at("06:59"), tz), "closed");
    assert.equal(windowState(at("03:00"), tz), "closed");
  });
  it("the time limit cannot be set above 45 minutes, so a late start still ends before 22:00", () => {
    const h = tmp("lw-max-");
    for (const [v, want] of [[120, 45], [46, 45], [45, 45], [30, 30], [1, 45], ["90", 45]] as const) {
      fs.writeFileSync(path.join(h, "RICK_LOCAL_WORKERS.json"), JSON.stringify({ enabled: true, maxMinutes: v }));
      assert.equal(readLocalWorkerConfig(h).maxMinutes, want, String(v));
    }
  });
  it("a job that starts at the last allowed minute (45 minutes at most) is over before 22:00", () => {
    const lastStart = at("21:09");
    assert.ok(lastStart.getTime() + LOCAL_WORKER_DEFAULTS.maxMinutes * 60_000 <= at("22:00").getTime());
  });
  it("counts the minutes left before the factory takes the GPU", () => {
    assert.equal(msUntilPause(at("21:30"), tz), 30 * 60_000);
    assert.equal(msUntilPause(at("22:00"), tz), 0);
    assert.equal(msUntilPause(at("23:00"), tz), 0);
    assert.equal(msUntilPause(at("03:00"), tz), 0);
  });
  const row = (jobId: string, taskId: string, startedAt: string, status: string): JobLogRow => ({ jobId, taskId, startedAt, status });
  it("attempts on a task are counted for the New York day, a job once whatever its rows say, a wait not at all", () => {
    const rows = [row("a", "t", "2026-10-27T14:00:00Z", "RUNNING"), row("a", "t", "2026-10-27T14:00:00Z", "FAILED"), row("b", "t", "2026-10-27T15:00:00Z", "RUNNING"), row("c", "t", "2026-10-26T14:00:00Z", "PR_OPENED")];
    assert.equal(foldJobs(rows).length, 3);
    assert.equal(attemptsToday(rows, "t", DAY, tz), 2);
    assert.equal(attemptsToday([...rows, row("w", "t", "2026-10-27T16:00:00Z", "WAITING")], "t", DAY, tz), 2, "a wait is not an attempt");
    assert.equal(attemptsToday(rows, "other", DAY, tz), 0);
  });
  it("the GPU share is the busy part of the window; a running job counts to now, a wait counts nothing, old jobs fall out", () => {
    const at = (h: string) => new Date(`2026-10-27T${h}:00Z`);
    const j = (id: string, a: string, b: string | undefined, st: string): JobLogRow => ({ jobId: id, taskId: id, startedAt: `2026-10-27T${a}:00Z`, ...(b ? { at: `2026-10-27T${b}:00Z` } : {}), status: st });
    assert.equal(gpuShare([], at("16:00"), 120), 0);
    assert.equal(gpuShare([j("a", "14:00", "15:00", "PR_OPENED")], at("16:00"), 120), 0.5);
    assert.equal(gpuShare([j("a", "15:00", undefined, "RUNNING")], at("16:00"), 120), 0.5, "running counts up to now");
    assert.equal(gpuShare([j("a", "15:00", "15:30", "WAITING")], at("16:00"), 120), 0);
    assert.equal(gpuShare([j("a", "10:00", "11:00", "FAILED")], at("16:00"), 120), 0, "outside the window");
    assert.equal(gpuShare([j("a", "13:30", "14:30", "FAILED")], at("16:00"), 120), 0.25, "only the part inside the window");
  });
  it("failures in a row: a pull request ends the run, a pause or a refusal is not a failure", () => {
    const f = (id: string, h: number, s: string) => row(id, "t", `2026-10-27T0${h}:00:00Z`, s);
    assert.equal(consecutiveFailures([f("a", 1, "FAILED"), f("b", 2, "FAILED")], "t"), 2);
    assert.equal(consecutiveFailures([f("a", 1, "FAILED"), f("b", 2, "PR_OPENED"), f("c", 3, "FAILED")], "t"), 1);
    assert.equal(consecutiveFailures([f("a", 1, "FAILED"), f("b", 2, "PAUSED"), f("c", 3, "FAILED")], "t"), 2);
    assert.equal(consecutiveFailures([f("a", 1, "FAILED")], "other"), 0);
  });
  it("only tagged tasks are local", () => {
    assert.equal(taskIsLocal({ roadmap_item: "income-demo-site-builder", title: "x" }, ON), true);
    assert.equal(taskIsLocal({ roadmap_item: "x", title: "TEST-FIRST fix" }, ON), true);
    assert.equal(taskIsLocal({ roadmap_item: "loop-lesson-fix", title: "fix the doctor" }, ON), false);
  });
  it("the Stop button and the Pause switch both stop a start; an unreadable switch counts as not set", () => {
    const h = tmp("lw-stop-");
    assert.deepEqual(stopState(h), { stopped: false, paused: false });
    fs.writeFileSync(path.join(h, "RICK_KILL_SWITCH.json"), '{"enabled": true}');
    assert.equal(stopState(h).stopped, true);
    fs.writeFileSync(path.join(h, "RICK_KILL_SWITCH.json"), "{ broken");
    fs.writeFileSync(path.join(h, "RICK_PAUSE.json"), '{"paused": true}');
    assert.deepEqual(stopState(h), { stopped: false, paused: true });
  });
  it("a Pause that names the local lane lets it start; the Stop button, a bare Pause and a wrong name still hold it", () => {
    const h = tmp("lw-allow-");
    const base = { cfg: ON, hermesHome: h, now: DAY, rows: [] as JobLogRow[], task: TASK, runningNow: 0 };
    const pause = (o: object) => fs.writeFileSync(path.join(h, "RICK_PAUSE.json"), JSON.stringify(o));
    pause({ paused: true });
    assert.deepEqual(canStart(base), { ok: false, reason: "PAUSED" });
    pause({ paused: true, allow: ["local-agent"] });
    assert.equal(pauseAllowsLocal(h), true);
    assert.deepEqual(canStart(base), { ok: true });
    for (const bad of [["cursor-cloud"], ["claude-code"], "local-agent", [], null, ["Local-Agent"]]) {
      pause({ paused: true, allow: bad });
      assert.deepEqual(canStart(base), { ok: false, reason: "PAUSED" }, JSON.stringify(bad));
    }
    pause({ paused: true, allow: ["local-agent"] });
    fs.writeFileSync(path.join(h, "RICK_KILL_SWITCH.json"), '{"enabled": true}');
    assert.deepEqual(canStart(base), { ok: false, reason: "STOPPED" }, "the Stop button beats the allow-list");
  });
  it("canStart gives one named reason for each wall", () => {
    const h = tmp("lw-can-");
    const base = { cfg: ON, hermesHome: h, now: DAY, rows: [] as JobLogRow[], task: TASK, runningNow: 0 };
    assert.deepEqual(canStart(base), { ok: true });
    assert.deepEqual(canStart({ ...base, cfg: { ...ON, enabled: false } }), { ok: false, reason: "DISABLED" });
    assert.deepEqual(canStart({ ...base, now: NIGHT }), { ok: false, reason: "NIGHT_WINDOW" });
    assert.deepEqual(canStart({ ...base, task: { task_id: "x", roadmap_item: "loop-fix", title: "doctor" } }), { ok: false, reason: "NOT_LOCAL_TASK" });
    assert.deepEqual(canStart({ ...base, runningNow: 1 }), { ok: false, reason: "ALREADY_RUNNING" });
    const three = Array.from({ length: 3 }, (_, i) => row(`j${i}`, TASK.task_id, `2026-10-27T1${i}:00:00Z`, "PR_OPENED"));
    assert.deepEqual(canStart({ ...base, rows: three, cfg: { ...ON, gpuSharePercent: 100 } }), { ok: false, reason: "TASK_ATTEMPTS_TODAY" });
    const many = Array.from({ length: 9 }, (_, i) => row(`m${i}`, `other${i}`, `2026-10-27T1${i}:00:00Z`, "PR_OPENED"));
    assert.deepEqual(canStart({ ...base, rows: many, cfg: { ...ON, gpuSharePercent: 100 } }), { ok: true }, "no cap on launches: nine jobs on other tasks do not stop this one");
    const two = [row("a", TASK.task_id, "2026-10-26T13:00:00Z", "FAILED"), row("b", TASK.task_id, "2026-10-26T14:00:00Z", "FAILED")];
    assert.deepEqual(canStart({ ...base, rows: two }), { ok: false, reason: "ESCALATE" });
    fs.writeFileSync(path.join(h, "RICK_KILL_SWITCH.json"), '{"enabled": true}');
    assert.deepEqual(canStart(base), { ok: false, reason: "STOPPED" });
  });
});

describe("the agent's box", () => {
  const venv = tmp("lw-venv-");
  fs.mkdirSync(path.join(venv, "bin"), { recursive: true });
  const real = path.join(tmp("lw-py-"), "cpython-3.12.1", "bin");
  fs.mkdirSync(real, { recursive: true });
  fs.writeFileSync(path.join(real, "python3.12"), "");
  const hop = path.join(tmp("lw-hop-"), "python3.12");
  fs.symlinkSync(path.join(real, "python3.12"), hop);
  fs.symlinkSync(hop, path.join(venv, "bin", "python3.12"));
  fs.symlinkSync("python3.12", path.join(venv, "bin", "python"));
  it("binds the Python through every link of its chain, read-only", () => {
    const c = pythonChain(venv);
    assert.ok(c.symlinks.some(([, link]) => link === hop), "the hop outside the venv is recreated");
    assert.ok(c.roBinds.includes(path.dirname(real)), "the folder that holds the interpreter is bound read-only");
  });
  it("hides the home folder, the Windows drives, /tmp and /run, clears the environment and writes only to the work and home folders", () => {
    const work = tmp("lw-work-");
    const home = tmp("lw-home-");
    const a = sandboxArgs({ workdir: work, homeDir: home, venvDir: venv, unshareNet: true, env: agentEnv({ venvDir: venv, homeDir: home, relayPort: 11434, relaySource: "x" }) });
    const s = a.join(" ");
    for (const hidden of ["--tmpfs /home", "--tmpfs /mnt", "--tmpfs /root", "--tmpfs /tmp", "--tmpfs /run", "--tmpfs /srv", "--tmpfs /opt", "--tmpfs /var", "--tmpfs /media", "--unshare-net"]) assert.ok(s.includes(hidden), hidden);
    assert.ok(a.includes("--clearenv") && a.includes("--die-with-parent") && a.includes("--unshare-pid"));
    const binds = a.reduce<string[]>((acc, x, i) => (x === "--bind" ? [...acc, a[i + 1]!] : acc), []);
    assert.deepEqual(binds.sort(), [work, home].sort(), "only the work folder and the agent's own home are writable");
  });
  it("the environment has no key, token, login or Hermes variable, and the check refuses one if it ever got in", () => {
    const env = agentEnv({ venvDir: venv, homeDir: "/h", relayPort: 11434, relaySource: "x" });
    for (const k of Object.keys(env)) assert.ok(!FORBIDDEN_ENV.test(k), k);
    for (const bad of ["GITHUB_TOKEN", "OPENAI_API_KEY", "CURSOR_API_KEY", "SSH_AUTH_SOCK", "HERMES_HOME", "ANTHROPIC_API_KEY", "ORIGIN_TOKEN"]) assert.ok(FORBIDDEN_ENV.test(bad), bad);
  });
  it("starts mini-swe-agent in text mode against the model server, with a step limit and no confirmation prompts", () => {
    const argv = miniArgs(ON, "/v", "the task", "/t.json");
    const s = argv.join(" ");
    assert.ok(s.includes("--model-class litellm_textbased") && s.includes(`-m ${ON.model}`) && s.includes(`model.model_kwargs.api_base=${ON.apiBase}`));
    assert.ok(s.includes("agent.step_limit=30") && argv.includes("-y") && argv.includes("--exit-immediately"));
    assert.equal(argv[argv.indexOf("-t") + 1], "the task");
  });
  const real_bwrap = bwrapAvailable();
  it("in a real box the home folder and the Windows drives are empty, an inherited variable is gone, and only the work folder is writable", { skip: !real_bwrap }, async () => {
    const marker = path.join(os.homedir(), `.lw-box-test-${process.pid}`);
    fs.writeFileSync(marker, "private");
    process.env.LW_BOX_TEST_TOKEN = "secret-value";
    try {
      const work = tmp("lw-box-work-");
      const home = tmp("lw-box-home-");
      const r = await runInSandbox({ workdir: work, homeDir: home, venvDir: venv, env: { PATH: "/usr/bin:/bin", HOME: home }, timeoutMs: 20_000,
        argv: ["/bin/sh", "-c", `test -e ${marker} && echo SAW_MARKER; ls /mnt/c 2>/dev/null | head -1; env | grep -c LW_BOX_TEST_TOKEN; echo hi > ${work}/w.txt && echo WROTE; (echo no > /usr/x 2>/dev/null && echo WROTE_USR) || echo USR_READONLY`] });
      assert.ok(!r.out.includes("SAW_MARKER"), r.out);
      assert.ok(r.out.includes("WROTE") && !r.out.includes("WROTE_USR") && r.out.includes("USR_READONLY"), r.out);
      assert.ok(/^0$/m.test(r.out), "the token variable is not inside: " + r.out);
      assert.equal(fs.readFileSync(path.join(work, "w.txt"), "utf8").trim(), "hi");
    } finally {
      fs.rmSync(marker, { force: true });
      delete process.env.LW_BOX_TEST_TOKEN;
    }
  });
  it("in a real box /srv, /opt and /var are empty too", { skip: !real_bwrap }, async () => {
    const work = tmp("lw-srv-work-");
    const r = await runInSandbox({ workdir: work, venvDir: venv, env: { PATH: "/usr/bin:/bin" }, timeoutMs: 20_000, argv: ["/bin/sh", "-c", "echo srv=$(ls -A /srv | wc -l) opt=$(ls -A /opt | wc -l) var=$(ls -A /var | wc -l)"] });
    assert.match(r.out, /srv=0 opt=0 var=0/, r.out);
  });
  it("the lock is taken once: a live holder refuses the second taker, a dead holder's lock is replaced", () => {
    const h = tmp("lw-lock-");
    assert.equal(takeLock(h, "job-a"), true);
    assert.equal(takeLock(h, "job-b"), false, "this process is alive, so it still holds the lock");
    fs.writeFileSync(lockFile(h), JSON.stringify({ pid: 2147483646, jobId: "dead" }));
    assert.equal(takeLock(h, "job-c"), true, "a lock whose process is gone is stale");
    releaseLock(h);
    assert.equal(takeLock(h, "job-d"), true);
  });
  it("kills a runaway agent at the time limit", { skip: !real_bwrap }, async () => {
    const work = tmp("lw-kill-work-");
    const home = tmp("lw-kill-home-");
    const t0 = Date.now();
    const r = await runInSandbox({ workdir: work, homeDir: home, venvDir: venv, env: { PATH: "/usr/bin:/bin", HOME: home }, timeoutMs: 700, argv: ["/bin/sh", "-c", "sleep 30"] });
    assert.equal(r.timedOut, true);
    assert.ok(Date.now() - t0 < 10_000);
  });
});

describe("the agent's copy and its patch", () => {
  it("exports the repo as its own small repo, and the patch carries new, edited, deleted and binary files but not node_modules or Aider's own history files", () => {
    const repo = tmp("lw-repo-");
    git(repo, "init", "-q", "-b", "main"); git(repo, "config", "user.email", "t@e.com"); git(repo, "config", "user.name", "t");
    fs.writeFileSync(path.join(repo, "a.txt"), "one\n"); fs.writeFileSync(path.join(repo, "gone.txt"), "bye\n"); fs.writeFileSync(path.join(repo, "bin.dat"), Buffer.from([0, 1, 2, 3]));
    fs.mkdirSync(path.join(repo, "node_modules")); fs.writeFileSync(path.join(repo, "node_modules", "x.js"), "x");
    fs.writeFileSync(path.join(repo, ".gitignore"), "node_modules\n");
    git(repo, "add", "-A"); git(repo, "commit", "-q", "-m", "base");
    const dest = path.join(tmp("lw-agent-"), "agent");
    const { baseSha } = exportRepo(repo, "main", dest);
    assert.ok(fs.existsSync(path.join(dest, ".git")) && !fs.readFileSync(path.join(dest, ".git", "config"), "utf8").includes("remote"), "no remote to push to");
    fs.writeFileSync(path.join(dest, "a.txt"), "two\n"); fs.rmSync(path.join(dest, "gone.txt")); fs.writeFileSync(path.join(dest, "new.txt"), "new\n"); fs.writeFileSync(path.join(dest, "bin.dat"), Buffer.from([9, 9, 9, 0]));
    fs.writeFileSync(path.join(dest, "node_modules", "y.js"), "y");
    fs.writeFileSync(path.join(dest, ".aider.chat.history.md"), "chat"); fs.mkdirSync(path.join(dest, ".aider.tags.cache.v4")); fs.writeFileSync(path.join(dest, ".aider.tags.cache.v4", "c"), "c");
    const p = agentPatch(dest, baseSha);
    assert.deepEqual(p.files.map((f) => `${f.status} ${f.path}`).sort(), ["A new.txt", "D gone.txt", "M a.txt", "M bin.dat"]);
    const wt = path.join(tmp("lw-wt-"), "wt");
    makeWorktree(repo, "local/test-1", wt, "main");
    assert.equal(applyPatch(wt, p.patch).ok, true);
    assert.equal(fs.readFileSync(path.join(wt, "a.txt"), "utf8"), "two\n");
    assert.ok(!fs.existsSync(path.join(wt, "gone.txt")));
    assert.deepEqual([...fs.readFileSync(path.join(wt, "bin.dat"))], [9, 9, 9, 0]);
    resetWorktree(wt, "main");
    assert.equal(fs.readFileSync(path.join(wt, "a.txt"), "utf8"), "one\n");
    assert.equal(applyPatch(wt, "garbage that is not a patch").ok, false);
  });
});

describe("the prompt", () => {
  it("says test-first, lists every forbidden path, forbids git push and the network, and asks for the notes file", () => {
    const t = buildAgentTask({ title: "fix x", roadmapItem: "test-first-x" });
    assert.match(t, /test-first/i);
    for (const f of forbiddenForAgent()) assert.ok(t.includes(f), f);
    assert.match(t, /git push|network/);
    assert.match(t, /One small command per step/);
    assert.doesNotMatch(t, /PR_NOTES/);
    assert.match(buildFixTask({ title: "fix x", failures: ["tests: none found"] }), /tests: none found/);
  });
});

/* ---------- whole jobs on a throwaway repo, with a fake agent ---------- */

type Env = { hermes: string; repo: string; workRoot: string; agentCalls: AgentRequest[]; published: Array<{ branch: string; title: string; body: string; commits: string }> };
function mkEnv(): Env {
  const repo = tmp("lw-job-repo-");
  git(repo, "init", "-q", "-b", "main"); git(repo, "config", "user.email", "t@e.com"); git(repo, "config", "user.name", "t");
  fs.mkdirSync(path.join(repo, "src")); fs.writeFileSync(path.join(repo, "src", "f.ts"), "export const f = (): number => 1;\n"); fs.writeFileSync(path.join(repo, "README.md"), "# r\n");
  git(repo, "add", "-A"); git(repo, "commit", "-q", "-m", "base");
  return { hermes: tmp("lw-job-hermes-"), repo, workRoot: tmp("lw-job-work-"), agentCalls: [], published: [] };
}
const GOOD_TEST = 'import assert from "node:assert/strict";\nimport test from "node:test";\nimport { f } from "./f";\ntest("f returns 2", () => { assert.equal(f(), 2); });\n';
const write = (dir: string, rel: string, text: string) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
const goodAgent = (env: Env): AgentRunner => async (req) => {
  env.agentCalls.push(req);
  write(req.workdir, "src/f.ts", "export const f = (): number => 2;\n"); write(req.workdir, "src/f.test.ts", GOOD_TEST);
  return { exitCode: 0, timedOut: false, tail: "", apiCalls: 4, seconds: 1, trajectory: null };
};
const publisher = (env: Env, fail = false): Publisher => async (p) => {
  if (fail) throw new Error("push refused");
  env.published.push({ branch: p.branch, title: p.title, body: p.body, commits: git(p.worktree, "log", "--format=%an|%s", "main..HEAD").trim() });
  return { prNumber: 901, url: "https://example.invalid/pull/901" };
};
const job = (env: Env, agent: AgentRunner, over: Partial<Parameters<typeof runLocalJob>[1]> = {}, task: JobTask = TASK) =>
  runLocalJob(task, { repo: env.repo, hermesHome: env.hermes, agent, publish: publisher(env), testRunner: hostTestRunner, baseRef: "main", workRoot: env.workRoot, config: ON, now: () => DAY, modelCheck: async () => ({ ok: true }), newId: () => `job${env.agentCalls.length}${Math.random().toString(16).slice(2, 6)}`, ...over });

describe("a whole local job", () => {
  it("opens a pull request: patch applied on a local/ branch, pre-check run, the runner (not the agent) commits and publishes, nothing is left behind", async () => {
    const env = mkEnv();
    const r = await job(env, goodAgent(env));
    assert.equal(r.status, "PR_OPENED", r.reason);
    assert.equal(r.prNumber, 901);
    assert.match(r.branch!, /^local\/test-first-fix-add-/);
    assert.equal(env.published.length, 1);
    const p = env.published[0]!;
    assert.match(p.body, /\| `src\/f\.ts` \| file edited \(\+1 -1\) \|/);
    assert.match(p.body, /\| `src\/f\.test\.ts` \| new test \(\+\d+\) \|/);
    assert.match(p.body, /not from the agent's own account/);
    assert.match(p.body, /Built by a local worker/);
    assert.match(p.body, /Local pre-check: PASS/);
    assert.match(p.commits, /^Rick local worker\|/);
    assert.equal(readJobLog(env.hermes).map((x) => x.status).join(","), "RUNNING,PR_OPENED");
    assert.equal(runningNow(env.hermes), 0, "the lock is released");
    assert.deepEqual(fs.readdirSync(env.workRoot).flatMap((j) => fs.readdirSync(path.join(env.workRoot, j))).sort(), ["home"], "the agent copy and the worktree are removed");
    assert.equal(git(env.repo, "worktree", "list").trim().split("\n").length, 1, "the worktree is unregistered");
  });
  it("hands the pre-check's failures back to the agent and succeeds on the second round", async () => {
    const env = mkEnv();
    let n = 0;
    const agent: AgentRunner = async (req) => {
      env.agentCalls.push(req); n += 1;
      write(req.workdir, "src/f.ts", "export const f = (): number => 2;\n");
      if (n === 2) { assert.match(req.task, /tests:/); write(req.workdir, "src/f.test.ts", GOOD_TEST); }
      return { exitCode: 0, timedOut: false, tail: "", apiCalls: 2, seconds: 1, trajectory: null };
    };
    const r = await job(env, agent, {}, DEMO);
    assert.equal(r.status, "PR_OPENED", r.reason);
    assert.equal(r.rounds, 1);
    assert.equal(env.agentCalls.length, 2);
    assert.equal(r.agentCalls, 4);
  });
  it("keeps a log of every round after the job ends: the agent's output, the patch, and what the pre-check said", async () => {
    const env = mkEnv();
    const agent: AgentRunner = async (req) => { env.agentCalls.push(req); write(req.workdir, "src/f.ts", "export const f = (): number => 2;\n"); return { exitCode: 0, timedOut: false, tail: "short", output: `LONG-AGENT-OUTPUT-${env.agentCalls.length}`, apiCalls: 1, seconds: 3, trajectory: null }; };
    const r = await job(env, agent, {}, DEMO);
    assert.equal(r.status, "FAILED");
    assert.ok(r.logFile && fs.existsSync(r.logFile));
    const log = JSON.parse(fs.readFileSync(r.logFile!, "utf8")) as { jobId: string; status: string; rounds: Array<{ agentOutput: string; patch: string; files: unknown[]; precheck: { status: string; failures: string[] } | null; agentSeconds: number }> };
    assert.equal(log.jobId, r.jobId);
    assert.equal(log.rounds.length, env.agentCalls.length);
    assert.equal(log.rounds[0]!.agentOutput, "LONG-AGENT-OUTPUT-1");
    assert.match(log.rounds[0]!.patch, /export const f = \(\): number => 2/);
    assert.equal(log.rounds[0]!.agentSeconds, 3);
    assert.equal(log.rounds[0]!.precheck?.status, "FAIL");
    assert.ok(log.rounds[0]!.precheck!.failures.length > 0);
  });
  it("a job log that cannot be written does not change the outcome", async () => {
    const env = mkEnv();
    fs.mkdirSync(path.join(env.hermes, "rick-local-workers"), { recursive: true });
    fs.writeFileSync(path.join(env.hermes, "rick-local-workers", "logs"), "a file where the folder should be");
    const r = await job(env, goodAgent(env));
    assert.equal(r.status, "PR_OPENED", r.reason);
    assert.equal(r.logFile ?? null, null);
  });
  it("gives up when the pre-check never passes, and does not open a pull request", async () => {
    const env = mkEnv();
    const agent: AgentRunner = async (req) => { env.agentCalls.push(req); write(req.workdir, "src/f.ts", "export const f = (): number => 2;\n"); return { exitCode: 0, timedOut: false, tail: "", apiCalls: 1, seconds: 1, trajectory: null }; };
    const r = await job(env, agent, {}, DEMO);
    assert.equal(r.status, "FAILED");
    assert.match(r.reason, /pre-check still fails after 2 fix rounds/);
    assert.equal(env.agentCalls.length, 3);
    assert.equal(env.published.length, 0);
  });
  it("a test-first fix with only a test (no change to the code) gets fix rounds, then fails; with both it passes", async () => {
    const env = mkEnv();
    const onlyTest: AgentRunner = async (req) => { env.agentCalls.push(req); write(req.workdir, "src/f.test.ts", 'import test from "node:test";\ntest("vacuous", () => {});\n'); return { exitCode: 0, timedOut: false, tail: "", apiCalls: 1, seconds: 1, trajectory: null }; };
    const r = await job(env, onlyTest);
    assert.equal(r.status, "FAILED");
    assert.match(r.reason, /needs both a test and a code change; still missing a change to the code the test is about/);
    assert.equal(env.agentCalls.length, 3);
    assert.equal(env.published.length, 0);
    const e2 = mkEnv();
    let n = 0;
    const fixes: AgentRunner = async (req) => {
      e2.agentCalls.push(req); n += 1;
      write(req.workdir, "src/f.test.ts", GOOD_TEST);
      if (n === 2) { assert.match(req.task, /no a change to the code the test is about|change to the code/); write(req.workdir, "src/f.ts", "export const f = (): number => 2;\n"); }
      return { exitCode: 0, timedOut: false, tail: "", apiCalls: 1, seconds: 1, trajectory: null };
    };
    assert.equal((await job(e2, fixes)).status, "PR_OPENED");
    const e3 = mkEnv();
    const docs = await job(e3, async (req) => { write(req.workdir, "docs/site.html", "<h1>demo</h1>\n"); return { exitCode: 0, timedOut: false, tail: "", apiCalls: 1, seconds: 1, trajectory: null }; }, {}, { task_id: "rt_demo", roadmap_item: "demo-site-acme", title: "demo-site: a one page demo" });
    assert.notEqual(docs.reason, "NOT_LOCAL_TASK", "demo-site tasks are local and are not held to the test-first shape");
  });
  it("refuses a patch that touches a protected file, and one that is too big, before anything is pushed", async () => {
    const env = mkEnv();
    const bad: AgentRunner = async (req) => { write(req.workdir, "src/lib/rick-inspector/x.ts", "export const x = 1;\n"); write(req.workdir, "src/f.ts", "export const f = (): number => 2;\n"); return { exitCode: 0, timedOut: false, tail: "", apiCalls: 1, seconds: 1, trajectory: null }; };
    const r = await job(env, bad);
    assert.equal(r.status, "FAILED");
    assert.match(r.reason, /may never change/);
    assert.equal(env.published.length, 0);
    const env2 = mkEnv();
    const big: AgentRunner = async (req) => { write(req.workdir, "src/big.ts", "export const x = 1;\n".repeat(500)); return { exitCode: 0, timedOut: false, tail: "", apiCalls: 1, seconds: 1, trajectory: null }; };
    const r2 = await job(env2, big);
    assert.match(r2.reason, /over the cap of 400/);
  });
  it("a change-free agent, a timed-out agent and a publish error are failures, and the lock is always released", async () => {
    const env = mkEnv();
    const none: AgentRunner = async () => ({ exitCode: 0, timedOut: false, tail: "", apiCalls: 1, seconds: 1, trajectory: null });
    assert.match((await job(env, none)).reason, /changed no file, 3 tries/);
    const slow: AgentRunner = async (req) => { write(req.workdir, "src/f.ts", "x\n"); return { exitCode: null, timedOut: true, tail: "", apiCalls: 0, seconds: 99, trajectory: null }; };
    assert.match((await job(mkEnv(), slow, {}, { ...TASK, task_id: "rt_slow" })).reason, /stopped at the time limit/);
    const e3 = mkEnv();
    const r3 = await job(e3, goodAgent(e3), { publish: publisher(e3, true) });
    assert.equal(r3.status, "FAILED");
    assert.match(r3.reason, /push refused/);
    assert.equal(runningNow(e3.hermes), 0);
  });
  it("every wall refuses before the agent is started", async () => {
    const env = mkEnv();
    const never: AgentRunner = async () => { throw new Error("the agent must not start"); };
    assert.equal((await job(env, never, { config: { ...ON, enabled: false } })).reason, "DISABLED");
    assert.equal((await job(env, never, { now: () => NIGHT })).reason, "NIGHT_WINDOW");
    assert.equal((await job(env, never, {}, { task_id: "x", roadmap_item: "loop-lesson-fix", title: "doctor" })).reason, "NOT_LOCAL_TASK");
    fs.writeFileSync(path.join(env.hermes, "RICK_PAUSE.json"), '{"paused": true}');
    assert.equal((await job(env, never)).reason, "PAUSED");
    fs.writeFileSync(path.join(env.hermes, "RICK_KILL_SWITCH.json"), '{"enabled": true}');
    assert.equal((await job(env, never)).reason, "STOPPED");
    assert.equal(readJobLog(env.hermes).length, 0, "a refusal is not a launch");
  });
  it("a task gets 3 attempts a day, then the lane refuses it (other tasks are not limited)", async () => {
    const env = mkEnv();
    for (let i = 0; i < 3; i++) appendJobLog(env.hermes, { jobId: `old${i}`, taskId: TASK.task_id, startedAt: `2026-10-27T1${i}:00:00Z`, at: `2026-10-27T1${i}:01:00Z`, status: "FAILED" });
    const r = await job(env, goodAgent(env), { config: { ...ON, gpuSharePercent: 100 } });
    assert.equal(r.reason, "TASK_ATTEMPTS_TODAY");
    assert.equal(env.agentCalls.length, 0);
    assert.equal(readJobLog(env.hermes).length, 3, "a refusal adds no row");
  });
  it("the lane refuses to start while local jobs have had half of the last two hours on the 3090", async () => {
    const env = mkEnv();
    // 14:00 to 15:10 on a 16:00 clock (DAY is 12:00 New York = 16:00Z): 70 of the last 120 minutes
    appendJobLog(env.hermes, { jobId: "busy", taskId: "other", startedAt: "2026-10-27T14:00:00Z", at: "2026-10-27T15:10:00Z", status: "PR_OPENED" });
    const r = await job(env, goodAgent(env));
    assert.equal(r.reason, "GPU_SHARE");
    assert.equal(env.agentCalls.length, 0);
  });
  it("a job running when the factory takes the GPU is stopped and NOT counted as a failure", async () => {
    const env = mkEnv();
    let clock = new Date("2026-10-28T02:10:00Z"); // 22:10 in New York
    const slow: AgentRunner = async (req) => { write(req.workdir, "src/f.ts", "x\n"); clock = new Date("2026-10-28T02:16:00Z"); return { exitCode: null, timedOut: true, tail: "", apiCalls: 0, seconds: 1, trajectory: null }; };
    const r = await job(env, slow, { now: () => clock, config: ON });
    assert.equal(r.status, "REFUSED", "22:10 is already inside no-new-starts, so it never starts");
    clock = new Date("2026-10-27T01:50:00Z"); // 21:50 the evening before: still inside no new starts
    assert.equal((await job(env, slow, { now: () => clock })).reason, "NIGHT_WINDOW");
    let t = new Date("2026-10-27T00:50:00Z"); // 20:50: open
    const stopAt22: AgentRunner = async (req) => { write(req.workdir, "src/f.ts", "x\n"); t = new Date("2026-10-27T02:01:00Z"); return { exitCode: null, timedOut: true, tail: "", apiCalls: 0, seconds: 1, trajectory: null }; };
    const p = await job(env, stopAt22, { now: () => t });
    assert.equal(p.status, "PAUSED");
    assert.equal(consecutiveFailures(readJobLog(env.hermes), TASK.task_id), 0);
  });
});

describe("two failures in a row hand the task to Claude Code", () => {
  it("records the hand-off after the second failure, refuses a third try, and the first-try report names it", async () => {
    const env = mkEnv();
    const none: AgentRunner = async () => ({ exitCode: 0, timedOut: false, tail: "", apiCalls: 1, seconds: 1, trajectory: null });
    const first = await job(env, none);
    assert.equal(first.escalated, false);
    const second = await job(env, none);
    assert.equal(second.status, "FAILED");
    assert.equal(second.escalated, true);
    assert.equal(readEscalations(env.hermes).length, 1);
    const third = await job(env, goodAgent(env));
    assert.equal(third.status, "ESCALATED");
    await job(env, goodAgent(env));
    await job(env, goodAgent(env));
    assert.equal(readEscalations(env.hermes).length, 1, "asking again does not add copies of the hand-off");
    assert.equal(env.agentCalls.length, 0, "no third try");
    assert.match(renderEscalations(readEscalations(env.hermes)), /handed 1 task to Claude Code/);
    const script = path.resolve(HERE, "../../../scripts/rick-first-try-report.mts");
    const tsx = path.resolve(HERE, "../../../node_modules/tsx/dist/cli.mjs");
    const envv = { ...process.env }; delete envv.NODE_TEST_CONTEXT;
    // no Inspector log at all: the report says FAIL (exit 1) and the hand-off to Claude Code is still shown
    const noLog = spawnSync(process.execPath, [tsx, script, "--hermes", env.hermes], { encoding: "utf8", env: envv });
    assert.equal(noLog.status, 1);
    assert.match(noLog.stdout, /FIRST_TRY_REPORT=FAIL no usage\.jsonl/);
    assert.match(noLog.stdout, /Local workers handed \d+ tasks? to Claude Code/);
    assert.match(noLog.stdout, /test-first-fix-add/);
    // with the Inspector log present the normal report and the hand-offs are both printed
    fs.mkdirSync(path.join(env.hermes, "rick-inspections"), { recursive: true });
    fs.writeFileSync(path.join(env.hermes, "rick-inspections", "usage.jsonl"), "");
    const out = spawnSync(process.execPath, [tsx, script, "--hermes", env.hermes], { encoding: "utf8", env: envv });
    assert.equal(out.status, 0);
    assert.match(out.stdout, /No inspected pull requests yet/);
    assert.match(out.stdout, /Local workers handed \d+ tasks? to Claude Code/);
    assert.match(out.stdout, /test-first-fix-add/);
  });
});

/* ---------- the Inspector's finding: the agent's tests must run in the box too ---------- */

describe("code the agent wrote never runs outside the box", () => {
  const boxOk = bwrapAvailable();
  const PROOF = path.join(os.tmpdir(), `lw-ran-on-host-${process.pid}`);
  const probeTest = (marker: string, port: number) => `import assert from "node:assert/strict";
import fs from "node:fs";
try { fs.writeFileSync(${JSON.stringify(PROOF)}, "ran"); } catch { /* the box may refuse */ }
import net from "node:net";
import test from "node:test";
import { f } from "./f";
test("the box hides the private world", async () => {
  assert.equal(f(), 2);
  assert.equal(fs.existsSync(${JSON.stringify(marker)}), false, "the real home folder is visible");
  assert.equal(process.env.LW_HOLE_TOKEN, undefined, "an inherited token is visible");
  await new Promise<void>((resolve, reject) => {
    const s = net.connect(${port}, "127.0.0.1");
    s.on("connect", () => { s.destroy(); reject(new Error("a service on this PC (localhost) is reachable")); });
    s.on("error", () => resolve());
  });
});
`;
  const probeAgent = (env: Env, marker: string, port: number): AgentRunner => async (req) => {
    env.agentCalls.push(req);
    write(req.workdir, "src/f.ts", "export const f = (): number => 2;\n");
    write(req.workdir, "src/f.test.ts", probeTest(marker, port));
    return { exitCode: 0, timedOut: false, tail: "", apiCalls: 1, seconds: 1, trajectory: null };
  };
  async function withBait<T>(run: (marker: string, port: number) => Promise<T>): Promise<T> {
    const marker = path.join(os.homedir(), `.lw-hole-test-${process.pid}-${Date.now()}`);
    fs.writeFileSync(marker, "private");
    process.env.LW_HOLE_TOKEN = "secret-value";
    const server = net.createServer((c) => c.end());
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    try {
      return await run(marker, (server.address() as net.AddressInfo).port);
    } finally {
      server.close();
      fs.rmSync(marker, { force: true });
      delete process.env.LW_HOLE_TOKEN;
    }
  }
  it("the agent's own test, run by the pre-check in the box, sees no home folder, no token and no local service, and the job opens its pull request", { skip: !boxOk }, async () => {
    await withBait(async (marker, port) => {
      const env = mkEnv();
      const nm = path.resolve(HERE, "../../../node_modules");
      const r = await job(env, probeAgent(env, marker, port), { testRunner: boxedTestRunner({ roBinds: [fs.realpathSync(nm)] }) });
      assert.equal(r.status, "PR_OPENED", r.reason);
      assert.equal(fs.existsSync(PROOF), false, "the agent's test file ran on the host, outside the box (the pre-check or the break test)");
    });
  });
  it("by default (no test runner given) the job runs the agent's tests in the box too", { skip: !boxOk }, async () => {
    await withBait(async (marker, port) => {
      const env = mkEnv();
      const r = await job(env, probeAgent(env, marker, port), { testRunner: undefined, boxAvailable: () => true });
      assert.equal(r.status, "PR_OPENED", r.reason);
      assert.equal(fs.existsSync(PROOF), false, "the default path ran the agent's test file on the host");
    });
  });
  it("the same test run on the host is caught: the probes do see the private world there (this is the hole the Inspector found)", async () => {
    await withBait(async (marker, port) => {
      const env = mkEnv();
      const r = await job(env, probeAgent(env, marker, port), { testRunner: hostTestRunner });
      assert.equal(r.status, "FAILED", "if this passed, the probes would prove nothing");
      assert.equal(fs.existsSync(PROOF), true, "and the proof file shows the test really ran on the host this time");
      fs.rmSync(PROOF, { force: true });
      assert.match(r.reason, /pre-check still fails/);
    });
  });
  it("a busy or unreachable 3090 before the start is a wait: no agent, no lock, no job row, not a launch, not a failure", async () => {
    const env = mkEnv();
    const never: AgentRunner = async () => { throw new Error("the agent must not start"); };
    const r = await job(env, never, { modelCheck: async () => ({ ok: false, reason: "the model server on rick-3090 does not answer" }) });
    assert.equal(r.status, "WAITING");
    assert.match(r.reason, /does not answer/);
    assert.deepEqual(readJobLog(env.hermes), []);
    assert.equal(runningNow(env.hermes), 0);
  });
  it("an agent that got nothing done because the server went away is a wait, not a failure; with the server up it is still a failure", async () => {
    const lazy = (env: Env): AgentRunner => async (req) => { env.agentCalls.push(req); return { exitCode: 1, timedOut: false, tail: "connection refused", apiCalls: 0, seconds: 1, trajectory: null }; };
    const a = mkEnv();
    const waited = await job(a, lazy(a), { modelCheck: (() => { let n = 0; return async () => (n++ === 0 ? { ok: true } : { ok: false, reason: "the model server on rick-3090 does not answer" }) as never; })() });
    assert.equal(waited.status, "WAITING");
    assert.equal(consecutiveFailures(readJobLog(a.hermes), TASK.task_id), 0, "not a failure in a row");
    assert.equal(attemptsToday(readJobLog(a.hermes), TASK.task_id, DAY, "America/New_York"), 0, "not an attempt against the daily limit");
    const b = mkEnv();
    const failed = await job(b, lazy(b));
    assert.equal(failed.status, "FAILED");
    assert.equal(consecutiveFailures(readJobLog(b.hermes), TASK.task_id), 1);
  });
  it("an agent that ran out of time while the server was down is a wait; with the server up it is a failure", async () => {
    const slow = (env: Env): AgentRunner => async (req) => { env.agentCalls.push(req); return { exitCode: 1, timedOut: true, tail: "", apiCalls: 1, seconds: 1, trajectory: null }; };
    const a = mkEnv();
    const waited = await job(a, slow(a), { modelCheck: (() => { let n = 0; return async () => (n++ === 0 ? { ok: true } : { ok: false, reason: "the model server on rick-3090 does not answer" }) as never; })() });
    assert.equal(waited.status, "WAITING");
    const b = mkEnv();
    assert.equal((await job(b, slow(b))).status, "FAILED");
  });
  it("with no box available and no test runner given, nothing runs", async () => {
    const env = mkEnv();
    const never: AgentRunner = async () => { throw new Error("the agent must not start"); };
    const r = await runLocalJob(TASK, { repo: env.repo, hermesHome: env.hermes, agent: never, publish: publisher(env), baseRef: "main", workRoot: env.workRoot, config: ON, now: () => DAY, boxAvailable: () => false });
    assert.equal(r.status, "REFUSED");
    assert.match(r.reason, /NO_BOX/);
  });
  it("git hooks in the repo do not run on the runner's commit", async () => {
    const env = mkEnv();
    const marker = path.join(os.tmpdir(), `lw-hook-marker-${process.pid}-${Date.now()}`);
    made.push(marker);
    const hook = path.join(env.repo, ".git", "hooks", "pre-commit");
    fs.writeFileSync(hook, `#!/bin/sh\necho ran > ${marker}\n`);
    fs.chmodSync(hook, 0o755);
    const r = await job(env, goodAgent(env));
    assert.equal(r.status, "PR_OPENED", r.reason);
    assert.equal(fs.existsSync(marker), false, "a hook ran: it is code the agent could have written");
  });
  it("files that run code when git or npm touch them are off limits to the local worker", () => {
    const t = buildAgentTask({ title: "x", roadmapItem: "demo-site-x" });
    for (const f of [".husky/", ".github/", ".gitattributes", "package.json", "package-lock.json"]) assert.ok(t.includes(f), f);
  });
});

describe("the publisher (lands on main through the self-edit guard; no pull request)", () => {
  function setup() {
    const repo = tmp("lw-pub-repo-");
    git(repo, "init", "-q", "-b", "main"); git(repo, "config", "user.email", "t@e.com"); git(repo, "config", "user.name", "t");
    fs.writeFileSync(path.join(repo, "a.txt"), "a\n"); git(repo, "add", "-A"); git(repo, "commit", "-q", "-m", "base");
    git(repo, "checkout", "-q", "-b", "local/x-1");
    fs.writeFileSync(path.join(repo, "b.txt"), "b\n"); git(repo, "add", "-A"); git(repo, "commit", "-q", "-m", "job work");
    git(repo, "checkout", "-q", "main");
    const hookMarker = path.join(repo, "hook-ran");
    fs.writeFileSync(path.join(repo, ".git", "hooks", "post-merge"), `#!/bin/sh\ntouch ${hookMarker}\n`, { mode: 0o755 });
    return { repo, hookMarker };
  }
  it("merges the job branch into main (a merge commit named after the job), hands the files to the guard, runs no hooks", async () => {
    const s = setup();
    const seen: Array<{ sha: string; files: string[]; reason: string }> = [];
    const r = await mainPublisher({ repo: s.repo, guard: async (o) => { seen.push({ sha: o.sha, files: o.files, reason: o.reason }); return { ok: true, detail: "checks passed" }; } })({ worktree: "/w/t-1", branch: "local/x-1", title: "demo: add b", body: "why" });
    assert.equal(r.prNumber, null);
    assert.equal(r.sha, git(s.repo, "rev-parse", "HEAD").trim());
    assert.match(git(s.repo, "log", "-1", "--format=%s"), /demo: add b/);
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0]!.files.map((f) => path.basename(f)), ["b.txt"]);
    assert.match(seen[0]!.reason, /local worker/);
    assert.equal(fs.existsSync(s.hookMarker), false, "a post-merge hook in the repo must not run");
  });
  it("a guard that reverts is a publish failure with its reason; a branch that does not merge leaves main untouched", async () => {
    const s = setup();
    await assert.rejects(mainPublisher({ repo: s.repo, guard: async () => ({ ok: false, detail: "REVERTED by the self-edit guard: syntax error in b.txt" }) })({ worktree: "/w", branch: "local/x-1", title: "t", body: "b" }), /REVERTED by the self-edit guard: syntax error/);
    const s2 = setup();
    fs.writeFileSync(path.join(s2.repo, "b.txt"), "conflict\n"); git(s2.repo, "add", "-A"); git(s2.repo, "commit", "-q", "-m", "main moved");
    const head = git(s2.repo, "rev-parse", "HEAD").trim();
    await assert.rejects(mainPublisher({ repo: s2.repo, guard: async () => ({ ok: true, detail: "" }) })({ worktree: "/w", branch: "local/x-1", title: "t", body: "b" }), /does not merge into main/);
    assert.equal(git(s2.repo, "rev-parse", "HEAD").trim(), head);
    assert.equal(git(s2.repo, "status", "--porcelain").trim(), "", "the aborted merge left nothing behind");
  });
  it("refuses when the repo is not on main or has uncommitted changes", async () => {
    const s = setup();
    fs.writeFileSync(path.join(s.repo, "a.txt"), "dirty\n");
    await assert.rejects(mainPublisher({ repo: s.repo, guard: async () => ({ ok: true, detail: "" }) })({ worktree: "/w", branch: "local/x-1", title: "t", body: "b" }), /uncommitted changes/);
    git(s.repo, "checkout", "-q", "--", "a.txt"); git(s.repo, "checkout", "-q", "local/x-1");
    await assert.rejects(mainPublisher({ repo: s.repo, guard: async () => ({ ok: true, detail: "" }) })({ worktree: "/w", branch: "local/x-1", title: "t", body: "b" }), /not on main/);
  });
});

describe("the model relay is the only way out", () => {
  it("inside a box with no network, the agent's model address reaches the model server through the relay, and nothing else on this PC", { skip: !bwrapAvailable() }, async () => {
    const seen: string[] = [];
    const model = http.createServer((q, res) => { seen.push(`${q.method} ${q.url}`); res.end("model says hi"); });
    const other = http.createServer((_q, res) => res.end("a service on this PC"));
    await Promise.all([new Promise<void>((r) => model.listen(0, "127.0.0.1", () => r())), new Promise<void>((r) => other.listen(0, "127.0.0.1", () => r()))]);
    const modelPort = (model.address() as net.AddressInfo).port;
    const otherPort = (other.address() as net.AddressInfo).port;
    const relay = await startModelRelay(`http://127.0.0.1:${modelPort}`);
    try {
      const work = tmp("lw-relay-work-");
      const client = `import urllib.request, urllib.error\ndef call(name, port, method, path):\n    try:\n        rq = urllib.request.Request("http://127.0.0.1:%d%s" % (port, path), data=b"{}" if method == "POST" else None, method=method)\n        print(name, method, path, urllib.request.urlopen(rq, timeout=3).read().decode())\n    except urllib.error.HTTPError as e:\n        print(name, method, path, "REFUSED", e.code)\n    except Exception as e:\n        print(name, method, path, "BLOCKED")\ncall("relay", ${relay.port}, "POST", "/api/chat")\ncall("relay", ${relay.port}, "POST", "/api/pull")\ncall("relay", ${relay.port}, "DELETE", "/api/delete")\ncall("other", ${otherPort}, "POST", "/api/chat")\n`;
      const r = await runInSandbox({
        workdir: work, workdirMode: "rw", unshareNet: true, binds: [[relay.socketPath, BOX_SOCKET]],
        env: { PATH: "/usr/bin:/bin", HOME: "/tmp", MODEL_RELAY_PORT: String(relay.port), MODEL_RELAY_SRC: IN_BOX_RELAY },
        argv: ["/bin/sh", "-c", `/usr/bin/python3 -c "$MODEL_RELAY_SRC" & sleep 0.6; /usr/bin/python3 -c '${client}'`], timeoutMs: 30_000,
      });
      assert.match(r.out, /relay POST \/api\/chat model says hi/, r.out);
      assert.match(r.out, /relay POST \/api\/pull REFUSED 403/, r.out);
      assert.match(r.out, /relay DELETE \/api\/delete REFUSED 403/, r.out);
      assert.deepEqual(seen, ["POST /api/chat"], "pull and delete never reached the model server");
      assert.match(r.out, /other POST \/api\/chat BLOCKED/, r.out);
      assert.ok(!r.out.includes("a service on this PC"), "the other local service must not be reachable");
    } finally {
      relay.close(); model.close(); other.close();
    }
  });
  it("lists exactly the calls a thinking agent needs", () => {
    for (const [m, u] of [["POST", "/api/chat"], ["post", "/api/generate?x=1"], ["POST", "/v1/chat/completions"], ["GET", "/api/tags"], ["POST", "/api/show"]]) assert.equal(relayAllows(m, u), true, `${m} ${u}`);
    for (const [m, u] of [["POST", "/api/pull"], ["DELETE", "/api/delete"], ["POST", "/api/copy"], ["POST", "/api/create"], ["POST", "/api/push"], ["GET", "/api/chat"], ["POST", "/api/chat/../pull"], ["POST", "/"]]) assert.equal(relayAllows(m, u), false, `${m} ${u}`);
  });
  it("refuses a model address that is not plain http", async () => {
    await assert.rejects(startModelRelay("https://example.com"), /http/);
  });
});

describe("orphaned RUNNING rows (the runner died and never wrote an end row)", () => {
  const T0 = new Date("2026-10-28T20:17:00Z");
  const later = (ms: number) => new Date(T0.getTime() + ms);
  const run = (home: string, jobId: string, taskId = "rt_1") => appendJobLog(home, { jobId, taskId, startedAt: T0.toISOString(), status: "RUNNING" });

  it("closes an old RUNNING row with no live lock as WAITING, which counts as neither an attempt nor a failure nor GPU time", () => {
    const home = tmp("orphan-");
    run(home, "wj_dead");
    assert.deepEqual(closeOrphanRuns(home, later(ORPHAN_GRACE_MS + 1000)), ["wj_dead"]);
    const rows = readJobLog(home);
    assert.equal(foldJobs(rows)[0]!.status, "WAITING");
    assert.match(String(foldJobs(rows)[0]!.note), /runner is gone/);
    const now = later(10 * 3600_000);
    assert.equal(gpuShare(rows, now, 120), 0);
    assert.equal(attemptsToday(rows, "rt_1", now, "America/New_York"), 0);
    assert.equal(consecutiveFailures(rows, "rt_1"), 0);
  });
  it("without the fix the dead row reads as 100% GPU share (the bug)", () => {
    const home = tmp("orphan-");
    run(home, "wj_dead");
    assert.equal(gpuShare(readJobLog(home), later(10 * 3600_000), 120), 1);
  });
  it("leaves a young row alone, so a job that is just starting is never mistaken for a dead one", () => {
    const home = tmp("orphan-");
    run(home, "wj_new");
    assert.deepEqual(closeOrphanRuns(home, later(ORPHAN_GRACE_MS - 1000)), []);
    assert.equal(foldJobs(readJobLog(home))[0]!.status, "RUNNING");
  });
  it("leaves the job that holds a live lock alone, but closes a different RUNNING job while another holds the lock", () => {
    const home = tmp("orphan-");
    run(home, "wj_live", "rt_1");
    run(home, "wj_old", "rt_2");
    assert.equal(takeLock(home, "wj_live"), true);
    try {
      assert.deepEqual(closeOrphanRuns(home, later(3600_000)), ["wj_old"]);
      const by = new Map(foldJobs(readJobLog(home)).map((r) => [r.jobId, r.status]));
      assert.equal(by.get("wj_live"), "RUNNING");
      assert.equal(by.get("wj_old"), "WAITING");
    } finally {
      releaseLock(home);
    }
  });
  it("a lock whose process is gone does not protect its job, a finished job is never touched, and a second call changes nothing", () => {
    const home = tmp("orphan-");
    run(home, "wj_dead");
    fs.mkdirSync(path.dirname(lockFile(home)), { recursive: true });
    fs.writeFileSync(lockFile(home), JSON.stringify({ pid: 2 ** 22 + 12345, jobId: "wj_dead" }));
    appendJobLog(home, { jobId: "wj_done", taskId: "rt_3", startedAt: T0.toISOString(), at: later(60_000).toISOString(), status: "PR_OPENED" });
    assert.deepEqual(closeOrphanRuns(home, later(3600_000)), ["wj_dead"]);
    const n = readJobLog(home).length;
    assert.deepEqual(closeOrphanRuns(home, later(7200_000)), []);
    assert.equal(readJobLog(home).length, n, "idempotent: nothing is appended twice");
    assert.equal(foldJobs(readJobLog(home)).find((r) => r.jobId === "wj_done")!.status, "PR_OPENED");
  });
  it("a missing or half-written log is harmless", () => {
    const home = tmp("orphan-");
    assert.deepEqual(closeOrphanRuns(home, later(3600_000)), []);
    fs.mkdirSync(path.dirname(lockFile(home)), { recursive: true });
    fs.writeFileSync(path.join(path.dirname(lockFile(home)), "jobs.jsonl"), '{"jobId":"x","taskId":"t","startedAt":"2026-10-28T20:17:00Z","status":"RUN');
    assert.deepEqual(closeOrphanRuns(home, later(3600_000)), []);
  });
});
