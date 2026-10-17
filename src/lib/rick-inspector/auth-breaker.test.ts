import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { BREAKER_OPEN_AFTER, checkInspectorLogin, loginGate, readBreaker, type ProbeResult } from "./auth-breaker";
import { writeBackLogin } from "./runner";
import { inspectInBackground } from "./background";

const made: string[] = [];
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const bad: ProbeResult = { ok: false, reason: "NOT_SIGNED_IN", detail: "OAuth session expired" };
const good: ProbeResult = { ok: true };
const at = (min: number) => new Date(Date.UTC(2026, 9, 17, 12, min));
const probeOf = (r: ProbeResult) => { const calls = { n: 0 }; return { calls, probe: async () => { calls.n += 1; return r; } }; };

describe("Inspector ready means a real authenticated call worked, with a circuit breaker", () => {
  it("is ready only after a real probe, and reuses it for 5 minutes without calling Claude again", async () => {
    const h = tmp("br-");
    const p = probeOf(good);
    assert.equal((await checkInspectorLogin({ hermesHome: h, probe: p.probe, now: at(0) })).ready, true);
    assert.equal((await checkInspectorLogin({ hermesHome: h, probe: p.probe, now: at(4) })).ready, true);
    assert.equal(p.calls.n, 1);
    await checkInspectorLogin({ hermesHome: h, probe: p.probe, now: at(6) });
    assert.equal(p.calls.n, 2);
  });

  it("a failed probe overwrites 'ready' immediately, and a login FILE alone never makes it ready", async () => {
    const h = tmp("br-");
    await checkInspectorLogin({ hermesHome: h, probe: probeOf(good).probe, now: at(0) });
    const r = await checkInspectorLogin({ hermesHome: h, probe: probeOf(bad).probe, now: at(6) });
    assert.equal(r.ready, false);
    assert.equal(loginGate(h, at(6)).ready, false);
  });

  it("opens after 3 auth failures with ONE 'lost' transition, probes on a 1, 5, 15, 30 minute backoff, never 137 alerts", async () => {
    const h = tmp("br-");
    const p = probeOf(bad);
    const transitions: string[] = [];
    let t = 0;
    for (let i = 0; i < BREAKER_OPEN_AFTER; i++) { transitions.push((await checkInspectorLogin({ hermesHome: h, probe: p.probe, now: at(t) })).transition); t += 6; }
    assert.deepEqual(transitions, ["none", "none", "lost"]);
    assert.equal(readBreaker(h).state, "open");
    // inside the backoff window no new Claude call is made
    const callsBefore = p.calls.n;
    const quiet = await checkInspectorLogin({ hermesHome: h, probe: p.probe, now: at(t - 6) });
    assert.equal(quiet.transition, "none");
    assert.equal(p.calls.n, callsBefore);
    // later probes keep failing: still no second 'lost'
    const later = await checkInspectorLogin({ hermesHome: h, probe: p.probe, now: at(t + 40) });
    assert.equal(later.transition, "none");
    assert.equal(later.ready, false);
  });

  it("closes only on a real probe success and says 'recovered' once", async () => {
    const h = tmp("br-");
    let t = 0;
    for (let i = 0; i < 3; i++) { await checkInspectorLogin({ hermesHome: h, probe: probeOf(bad).probe, now: at(t) }); t += 6; }
    const back = await checkInspectorLogin({ hermesHome: h, probe: probeOf(good).probe, now: at(t + 40) });
    assert.equal(back.ready, true);
    assert.equal(back.transition, "recovered");
    assert.equal(readBreaker(h).state, "closed");
    assert.equal((await checkInspectorLogin({ hermesHome: h, probe: probeOf(good).probe, now: at(t + 41) })).transition, "none");
  });

  it("a Claude usage limit is not an auth failure: it never opens the circuit", async () => {
    const h = tmp("br-");
    for (let i = 0; i < 5; i++) await checkInspectorLogin({ hermesHome: h, probe: probeOf({ ok: false, reason: "LIMIT", detail: "limit" }).probe, now: at(i * 6) });
    assert.equal(readBreaker(h).state, "closed");
  });

  it("with the login lost, no background inspection process is started (it used to be restarted every pass)", async () => {
    const h = tmp("br-");
    let spawned = 0;
    const repo = tmp("br-repo-");
    const sh = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: repo, encoding: "utf8" }).trim();
    sh("init", "-q", "-b", "main", ".");
    fs.writeFileSync(path.join(repo, "a.ts"), "x\n");
    sh("add", "-A");
    sh("commit", "-qm", "c");
    const args = { hermesHome: h, repoDir: repo, headSha: sh("rev-parse", "HEAD"), pr: 951, branch: "b", roadmapItem: "x", taskText: "t", prDescription: "d", changedFiles: ["a.ts"], redosSoFar: 0 };
    const d = await inspectInBackground({ ...args, spawnJob: () => { spawned += 1; return 1234; }, loginGate: () => ({ ready: false, detail: "login lost" }) });
    assert.equal(d.kind, "queued");
    assert.equal(spawned, 0);
    const ok = await inspectInBackground({ ...args, spawnJob: () => { spawned += 1; return 1234; }, loginGate: () => ({ ready: true, detail: "ok" }) });
    assert.equal(spawned, 1);
    assert.equal(ok.kind, "queued");
  });
});

describe("a login refreshed inside an inspection is not thrown away", () => {
  const cred = (exp: number, tag: string) => JSON.stringify({ claudeAiOauth: { accessToken: tag, refreshToken: tag, expiresAt: exp } });
  it("writes the newer login back to the real file (mode 600) and never when the real one is newer", () => {
    const d = tmp("wb-");
    const real = path.join(d, "real.json");
    const copy = path.join(d, "copy.json");
    fs.writeFileSync(real, cred(1000, "old"));
    fs.writeFileSync(copy, cred(2000, "new"));
    assert.equal(writeBackLogin(real, copy), true);
    assert.match(fs.readFileSync(real, "utf8"), /"new"/);
    assert.equal(fs.statSync(real).mode & 0o777, 0o600);
    fs.writeFileSync(real, cred(9000, "newest"));
    assert.equal(writeBackLogin(real, copy), false);
    assert.match(fs.readFileSync(real, "utf8"), /newest/);
  });
  it("ignores an unreadable or expiry-less copy", () => {
    const d = tmp("wb-");
    const real = path.join(d, "real.json");
    const copy = path.join(d, "copy.json");
    fs.writeFileSync(real, cred(1000, "old"));
    fs.writeFileSync(copy, "not json");
    assert.equal(writeBackLogin(real, copy), false);
    fs.writeFileSync(copy, cred(0, "zero"));
    assert.equal(writeBackLogin(real, copy), false);
  });
});
