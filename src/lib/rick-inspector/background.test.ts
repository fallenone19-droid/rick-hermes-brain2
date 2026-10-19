import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { inspectInBackground, runInspectionJob } from "./background";
import type { InspectorRunner } from "./types";

const made: string[] = [];
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const sh = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd, encoding: "utf8" }).trim();

function repo() {
  const dir = tmp("bg-repo-");
  sh(dir, "init", "-q", "-b", "main", ".");
  fs.mkdirSync(path.join(dir, "RickVault", "07 Knowledge", "Skills"), { recursive: true });
  fs.writeFileSync(path.join(dir, "RickVault", "07 Knowledge", "Skills", "inspection-rubric.md"), "# rubric\n");
  fs.writeFileSync(path.join(dir, "a.ts"), "x\n");
  sh(dir, "add", "-A");
  sh(dir, "commit", "-qm", "c");
  return { dir, head: sh(dir, "rev-parse", "HEAD") };
}
const verdictJson = (grade: string) => JSON.stringify({ grade, ran: ["opened a.ts"], wrong: grade === "A" ? [] : ["bad"], fix: grade === "A" ? [] : ["fix it"], check: [], lesson: "new", pattern: "test" });
const runner = (grade: string): InspectorRunner => ({ id: "t", run: async () => ({ kind: "ok", text: verdictJson(grade), model: "m", tokensIn: 1, tokensOut: 1, costUsd: 0.1, denials: [] }) });

function setup() {
  const { dir, head } = repo();
  const hermes = tmp("bg-hermes-");
  fs.writeFileSync(path.join(hermes, "RICK_INSPECTOR.json"), JSON.stringify({ enabled: true }));
  const args = { hermesHome: hermes, repoDir: dir, headSha: head, pr: 950, branch: "b", roadmapItem: "income-x", taskText: "t", prDescription: "d", changedFiles: ["a.ts"], redosSoFar: 0 };
  return { hermes, args };
}

describe("the inspection runs in the background so a 150 s pass is never killed mid-inspection", () => {
  it("a pass starts the job once, reports RUNNING while it lives, and uses the answer on a later pass", async () => {
    const { hermes, args } = setup();
    const spawned: string[] = [];
    const spawnJob = (file: string) => (spawned.push(file), process.pid); // this process stands in for the running job
    const first = await inspectInBackground({ ...args, spawnJob });
    assert.deepEqual([first.kind, (first as { reason?: string }).reason], ["queued", "RUNNING"]);
    assert.equal(spawned.length, 1);
    const second = await inspectInBackground({ ...args, spawnJob });
    assert.equal((second as { reason?: string }).reason, "RUNNING");
    assert.equal(spawned.length, 1, "a live job is not started twice");
    // the job finishes (in the real flow: another process)
    assert.equal((await runInspectionJob(hermes, args.pr, runner("B"))).kind, "pass");
    const third = await inspectInBackground({ ...args, spawnJob });
    assert.equal(third.kind, "pass");
    assert.equal(spawned.length, 1, "no new job once there is an answer");
  });

  it("the doctor's real path: the first pickup of a real PASS is news, every later retry is the SAVED result (fromCache), and no new job or Claude call happens (the 88-lines case)", async () => {
    const { hermes, args } = setup();
    let spawned = 0;
    const spawnJob = () => (spawned++, process.pid);
    await inspectInBackground({ ...args, spawnJob });
    let claudeCalls = 0;
    const counting: InspectorRunner = { id: "count", run: async (a) => (claudeCalls++, runner("B").run(a)) };
    assert.equal((await runInspectionJob(hermes, args.pr, counting)).kind, "pass");
    const picks = [];
    for (let i = 0; i < 4; i++) picks.push(await inspectInBackground({ ...args, spawnJob }));
    assert.deepEqual(picks.map((p) => p.kind), ["pass", "pass", "pass", "pass"]);
    assert.equal((picks[0] as { fromCache?: boolean }).fromCache, undefined, "the first pickup is the real news: it gets logged once");
    for (const later of picks.slice(1)) assert.equal((later as { fromCache?: boolean }).fromCache, true, "later retries are saved results: not logged again");
    assert.equal(claudeCalls, 1, "one real inspection in all");
    assert.equal(spawned, 1, "no new job was started for the retries");
    // a changed patch is inspected afresh and its first pickup is news again
    fs.writeFileSync(path.join(args.repoDir, "a.ts"), "y\n");
    sh(args.repoDir, "commit", "-qam", "change");
    const head2 = sh(args.repoDir, "rev-parse", "HEAD");
    const next = await inspectInBackground({ ...args, headSha: head2, spawnJob });
    assert.equal((next as { reason?: string }).reason, "RUNNING");
    assert.equal(spawned, 2);
    assert.equal((await runInspectionJob(hermes, args.pr, runner("B"))).kind, "pass");
    const fresh = await inspectInBackground({ ...args, headSha: head2, spawnJob });
    assert.equal((fresh as { fromCache?: boolean }).fromCache, undefined);
  });

  it("a dead job is started again; a FAIL answer is handed over exactly once", async () => {
    const { hermes, args } = setup();
    let n = 0;
    const dead = () => (n++, 2_147_000_000 + n); // a pid that is not running
    await inspectInBackground({ ...args, spawnJob: dead });
    await inspectInBackground({ ...args, spawnJob: dead });
    assert.equal(n, 2, "the dead job was replaced");
    assert.equal((await runInspectionJob(hermes, args.pr, runner("D"))).kind, "send_back");
    const got = await inspectInBackground({ ...args, spawnJob: dead });
    assert.equal(got.kind, "send_back");
    const again = await inspectInBackground({ ...args, spawnJob: dead });
    assert.equal((again as { reason?: string }).reason, "RUNNING", "the FAIL was consumed; a new inspection starts instead of counting the same failure twice");
    assert.equal(n, 3);
  });

  it("an unavailable Claude is not an answer: the next pass starts a new job", async () => {
    const { hermes, args } = setup();
    let n = 0;
    const spawnJob = () => (n++, 2_147_100_000 + n);
    await inspectInBackground({ ...args, spawnJob });
    const unavailable: InspectorRunner = { id: "u", run: async () => ({ kind: "unavailable", reason: "LIMIT", detail: "limit" }) };
    assert.equal((await runInspectionJob(hermes, args.pr, unavailable)).kind, "queued");
    await inspectInBackground({ ...args, spawnJob });
    assert.equal(n, 2);
  });

  it("the real detached process runs end to end and survives its parent's pass", async () => {
    const { hermes, args } = setup();
    const { spawn } = await import("node:child_process");
    const fakeClaude = path.join(tmp("bg-bin-"), "claude");
    fs.writeFileSync(fakeClaude, `#!/bin/sh\necho '${JSON.stringify({ result: verdictJson("A"), is_error: false, total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: { x: {} } })}'\n`, { mode: 0o755 });
    const script = path.resolve(path.dirname(new URL(import.meta.url).pathname), "job-main.ts");
    const spawnJob = () => {
      const c = spawn(process.execPath, [...process.execArgv, script, hermes, String(args.pr)], { detached: true, stdio: "ignore", env: { ...process.env, RICK_CLAUDE_BIN: fakeClaude } });
      c.unref();
      return c.pid ?? null;
    };
    assert.equal((await inspectInBackground({ ...args, spawnJob })).kind, "queued");
    let decision = await inspectInBackground({ ...args, spawnJob });
    for (let i = 0; i < 100 && decision.kind === "queued"; i++) {
      await new Promise((r) => setTimeout(r, 300));
      decision = await inspectInBackground({ ...args, spawnJob });
    }
    assert.equal(decision.kind, "pass", JSON.stringify(decision));
  });
});
