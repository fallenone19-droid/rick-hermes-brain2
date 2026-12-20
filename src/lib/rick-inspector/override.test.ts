/**
 * Michael's password override: the real doctor entry point (inspectInBackground) on a real temp git repo.
 * A wrong password, a new commit, an expiry and a different pull request must all leave the failed verdict in force.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { inspectInBackground } from "./background";
import { passLogLine } from "./gate";
import { grantOverride, revokeOverride, setOverridePassword, validOverride, verifyOverridePassword, OVERRIDE_HOURS } from "./override";
import { patchIdOf } from "./pass-cache";

const made: string[] = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
const sh = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();

function fixture() {
  const repo = tmp("ovr-repo-");
  sh(repo, "init", "-q", "-b", "main");
  sh(repo, "config", "user.email", "t@t");
  sh(repo, "config", "user.name", "t");
  fs.writeFileSync(path.join(repo, "a.txt"), "one\n");
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", "base");
  sh(repo, "update-ref", "refs/remotes/origin/main", "HEAD");
  sh(repo, "checkout", "-q", "-b", "feature");
  fs.writeFileSync(path.join(repo, "b.txt"), "two\n");
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", "work");
  const hermes = tmp("ovr-hermes-");
  setOverridePassword(hermes, "correct horse 9");
  return { repo, hermes, head: sh(repo, "rev-parse", "HEAD") };
}

const gateArgs = (f: ReturnType<typeof fixture>, head = f.head, pr = 7) => ({
  hermesHome: f.hermes,
  repoDir: f.repo,
  headSha: head,
  pr,
  branch: "feature",
  roadmapItem: "item",
  taskText: "task",
  prDescription: "d",
  changedFiles: ["b.txt"],
  redosSoFar: 0,
  spawnJob: () => null,
});
const grant = (f: ReturnType<typeof fixture>, password = "correct horse 9", now?: Date, reason = "the checker's findings are the freedom I asked for") =>
  grantOverride({ hermesHome: f.hermes, pr: 7, patchId: patchIdOf(f.repo, f.head), headSha: f.head, reason, password, now });

describe("password override", () => {
  it("stores only a hash, never the password", () => {
    const f = fixture();
    const raw = fs.readFileSync(path.join(f.hermes, "RICK_INSPECTOR_OVERRIDE.json"), "utf8");
    assert.ok(!raw.includes("correct horse"));
    assert.ok(verifyOverridePassword(f.hermes, "correct horse 9"));
    assert.ok(!verifyOverridePassword(f.hermes, "wrong"));
  });

  it("with the password, the current patch passes the Inspector step and is labelled as an override", async () => {
    const f = fixture();
    assert.equal(grant(f).ok, true);
    const d = await inspectInBackground(gateArgs(f));
    assert.equal(d.kind, "pass");
    if (d.kind !== "pass") return;
    assert.equal(d.verdict.model, "override");
    assert.match(passLogLine(7, d) ?? "", /override.*not an Inspector pass/i);
    // later doctor passes get the saved result and do not log it again
    const again = await inspectInBackground(gateArgs(f));
    assert.equal(again.kind === "pass" && again.fromCache, true);
  });

  it("a wrong password grants nothing", async () => {
    const f = fixture();
    const r = grant(f, "a wrong guess");
    assert.equal(r.ok, false);
    assert.equal(r.ok === false && r.code, "WRONG_PASSWORD");
    const d = await inspectInBackground(gateArgs(f));
    assert.equal(d.kind, "queued"); // the normal path: an inspection is started, nothing is passed
  });

  it("5 wrong passwords lock even the right one for 15 minutes", () => {
    const f = fixture();
    const t0 = new Date("2026-12-20T12:00:00Z");
    for (let i = 0; i < 5; i++) grant(f, "nope", new Date(t0.getTime() + i * 1000));
    const locked = grant(f, "correct horse 9", new Date(t0.getTime() + 60_000));
    assert.equal(locked.ok === false && locked.code, "LOCKED");
    assert.equal(grant(f, "correct horse 9", new Date(t0.getTime() + 20 * 60_000)).ok, true);
  });

  it("needs a real reason and a patch id", () => {
    const f = fixture();
    assert.equal(grant(f, undefined, undefined, "ok").ok, false);
    const r = grantOverride({ hermesHome: f.hermes, pr: 7, patchId: null, headSha: f.head, reason: "a long enough reason here", password: "correct horse 9" });
    assert.equal(r.ok === false && r.code, "NO_PATCH");
  });

  it("a new commit voids it (it is bound to the exact patch)", async () => {
    const f = fixture();
    assert.equal(grant(f).ok, true);
    fs.writeFileSync(path.join(f.repo, "c.txt"), "three\n");
    sh(f.repo, "add", ".");
    sh(f.repo, "commit", "-q", "-m", "more");
    const head2 = sh(f.repo, "rev-parse", "HEAD");
    assert.equal(validOverride(f.hermes, 7, patchIdOf(f.repo, head2)), null);
    const d = await inspectInBackground(gateArgs(f, head2));
    assert.equal(d.kind, "queued");
  });

  it("expires after 24 hours", () => {
    const f = fixture();
    const t0 = new Date("2026-12-20T12:00:00Z");
    assert.equal(grant(f, undefined, t0).ok, true);
    const p = patchIdOf(f.repo, f.head);
    assert.ok(validOverride(f.hermes, 7, p, new Date(t0.getTime() + (OVERRIDE_HOURS - 1) * 3_600_000)));
    assert.equal(validOverride(f.hermes, 7, p, new Date(t0.getTime() + (OVERRIDE_HOURS + 1) * 3_600_000)), null);
  });

  it("does not carry over to another pull request, and can be revoked", async () => {
    const f = fixture();
    assert.equal(grant(f).ok, true);
    assert.equal((await inspectInBackground(gateArgs(f, f.head, 8))).kind, "queued");
    assert.equal(revokeOverride(f.hermes, 7), true);
    assert.equal((await inspectInBackground(gateArgs(f))).kind, "queued");
  });

  it("beats a saved FAIL for the same patch, and every step is in the audit log", async () => {
    const f = fixture();
    const patchId = patchIdOf(f.repo, f.head);
    const jobs = path.join(f.hermes, "rick-inspections", "jobs");
    fs.mkdirSync(jobs, { recursive: true });
    fs.writeFileSync(path.join(jobs, "pr-7.outcome.json"), JSON.stringify({ patchId, at: new Date().toISOString(), decision: { kind: "send_back", notes: "FAIL", verdict: {} } }));
    grant(f, "wrong");
    grant(f);
    const d = await inspectInBackground(gateArgs(f));
    assert.equal(d.kind, "pass");
    const log = fs.readFileSync(path.join(f.hermes, "rick-inspections", "override-audit.jsonl"), "utf8");
    for (const ev of ["password_set", "grant_refused", "granted", "used"]) assert.match(log, new RegExp(ev));
    assert.ok(!log.includes("correct horse"));
  });
});
