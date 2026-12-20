/**
 * Michael's password override: the real doctor entry point (inspectInBackground) on a real temp git repo.
 * A forged or edited record, a key the pull request brought itself, a wrong password, a new commit, an expiry and a different
 * pull request must all leave the normal inspection in force ("queued" here: an inspection is started, nothing is passed).
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { inspectInBackground } from "./background";
import { passLogLine } from "./gate";
import { OVERRIDE_HOURS, OVERRIDE_PUBLIC_KEY_REL, grantOverride, overrideKeyState, pinnedOverridePublicKey, resolveOverrideTarget, revokeOverride, setOverridePassword, validOverride, verifyOverridePassword } from "./override";
import { patchIdOf } from "./pass-cache";

const made: string[] = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
const sh = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();
const PW = "correct horse 9";

/** A repo whose origin/main carries the pinned public key, a feature branch with one commit, and a Hermes folder with the password set. */
function fixture(opts: { pinKey?: boolean } = {}) {
  const hermes = tmp("ovr-hermes-");
  const set = setOverridePassword(hermes, { newPassword: PW });
  assert.equal(set.ok, true);
  const publicKeyPem = set.ok ? set.publicKeyPem : "";
  const repo = tmp("ovr-repo-");
  sh(repo, "init", "-q", "-b", "main");
  sh(repo, "config", "user.email", "t@t");
  sh(repo, "config", "user.name", "t");
  fs.writeFileSync(path.join(repo, "a.txt"), "one\n");
  if (opts.pinKey !== false) {
    fs.mkdirSync(path.join(repo, path.dirname(OVERRIDE_PUBLIC_KEY_REL)), { recursive: true });
    fs.writeFileSync(path.join(repo, OVERRIDE_PUBLIC_KEY_REL), JSON.stringify({ publicKeyPem }));
  }
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", "base");
  sh(repo, "update-ref", "refs/remotes/origin/main", "HEAD");
  sh(repo, "checkout", "-q", "-b", "feature");
  fs.writeFileSync(path.join(repo, "b.txt"), "two\n");
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", "work");
  return { repo, hermes, head: sh(repo, "rev-parse", "HEAD"), publicKeyPem };
}
type Fx = ReturnType<typeof fixture>;

const gateArgs = (f: Fx, head = f.head, pr = 7) => ({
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
const grant = (f: Fx, password = PW, now?: Date, reason = "the checker's findings are the freedom I asked for") =>
  grantOverride({ hermesHome: f.hermes, pr: 7, patchId: patchIdOf(f.repo, f.head), headSha: f.head, reason, password, now });
const recordFile = (f: Fx, pr = 7) => path.join(f.hermes, "rick-inspections", "overrides", `pr-${pr}.json`);
const gateKind = async (f: Fx, head = f.head, pr = 7) => (await inspectInBackground(gateArgs(f, head, pr))).kind;

describe("password override", () => {
  it("the password is stored nowhere and the private key only encrypted", () => {
    const f = fixture();
    const raw = fs.readFileSync(path.join(f.hermes, "RICK_INSPECTOR_OVERRIDE.json"), "utf8");
    assert.ok(!raw.includes("correct horse") && !raw.includes("PRIVATE KEY"));
    assert.ok(verifyOverridePassword(f.hermes, PW));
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
    const again = await inspectInBackground(gateArgs(f));
    assert.equal(again.kind === "pass" && again.fromCache, true); // later doctor passes do not log it again
  });

  it("FORGED: a hand-written record with no signature is ignored", async () => {
    const f = fixture();
    const now = new Date();
    fs.mkdirSync(path.dirname(recordFile(f)), { recursive: true });
    fs.writeFileSync(recordFile(f), JSON.stringify({ pr: 7, patchId: patchIdOf(f.repo, f.head), headSha: f.head, reason: "forged by a worker", grantedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 3_600_000).toISOString() }));
    assert.equal(await gateKind(f), "queued");
  });

  it("FORGED: a record signed with somebody else's key is ignored", async () => {
    const f = fixture();
    const { privateKey } = generateKeyPairSync("ed25519");
    const now = new Date();
    const body = { pr: 7, patchId: patchIdOf(f.repo, f.head)!, headSha: f.head, reason: "forged with my own key", grantedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 3_600_000).toISOString() };
    const signature = sign(null, Buffer.from(JSON.stringify([body.pr, body.patchId, body.headSha, body.reason, body.grantedAt, body.expiresAt])), privateKey).toString("base64");
    fs.mkdirSync(path.dirname(recordFile(f)), { recursive: true });
    fs.writeFileSync(recordFile(f), JSON.stringify({ ...body, signature }));
    assert.equal(await gateKind(f), "queued");
  });

  it("TAMPERED: a real record with its expiry, reason, pull request or patch edited afterwards is ignored", async () => {
    for (const edit of [
      (r: Record<string, unknown>) => ({ ...r, expiresAt: new Date(Date.now() + 23 * 3_600_000 + 60_000).toISOString() }),
      (r: Record<string, unknown>) => ({ ...r, reason: "a different reason than the one signed" }),
    ]) {
      const f = fixture();
      assert.equal(grant(f).ok, true);
      fs.writeFileSync(recordFile(f), JSON.stringify(edit(JSON.parse(fs.readFileSync(recordFile(f), "utf8")))));
      assert.equal(await gateKind(f), "queued");
    }
    const f = fixture();
    assert.equal(grant(f).ok, true);
    const real = JSON.parse(fs.readFileSync(recordFile(f), "utf8"));
    fs.writeFileSync(recordFile(f, 8), JSON.stringify({ ...real, pr: 8 }));
    assert.equal(await gateKind(f, f.head, 8), "queued");
    fs.writeFileSync(path.join(f.repo, "c.txt"), "three\n");
    sh(f.repo, "add", ".");
    sh(f.repo, "commit", "-q", "-m", "more");
    const head2 = sh(f.repo, "rev-parse", "HEAD");
    fs.writeFileSync(recordFile(f), JSON.stringify({ ...real, patchId: patchIdOf(f.repo, head2), headSha: head2 }));
    assert.equal(await gateKind(f, head2), "queued");
  });

  it("the public key comes from origin/main only: a pull request cannot bring its own", async () => {
    const f = fixture({ pinKey: false });
    assert.equal(pinnedOverridePublicKey(f.repo), null);
    assert.equal(grant(f).ok, true);
    assert.equal(await gateKind(f), "queued"); // correctly signed, but no key is pinned on main
    fs.mkdirSync(path.join(f.repo, path.dirname(OVERRIDE_PUBLIC_KEY_REL)), { recursive: true });
    fs.writeFileSync(path.join(f.repo, OVERRIDE_PUBLIC_KEY_REL), JSON.stringify({ publicKeyPem: f.publicKeyPem }));
    sh(f.repo, "add", ".");
    sh(f.repo, "commit", "-q", "-m", "bring my own key");
    const head2 = sh(f.repo, "rev-parse", "HEAD");
    assert.equal(grantOverride({ hermesHome: f.hermes, pr: 7, patchId: patchIdOf(f.repo, head2), headSha: head2, reason: "trying my own key file", password: PW }).ok, true);
    assert.equal(await gateKind(f, head2), "queued");
  });

  it("swapping the key file in the Hermes folder does not help: main still pins the old public key", async () => {
    const f = fixture();
    fs.rmSync(path.join(f.hermes, "RICK_INSPECTOR_OVERRIDE.json"));
    assert.equal(setOverridePassword(f.hermes, { newPassword: "attacker password" }).ok, true);
    assert.equal(grantOverride({ hermesHome: f.hermes, pr: 7, patchId: patchIdOf(f.repo, f.head), headSha: f.head, reason: "signed with the swapped key", password: "attacker password" }).ok, true);
    assert.equal(await gateKind(f), "queued");
  });

  it("a wrong password grants nothing", async () => {
    const f = fixture();
    const r = grant(f, "a wrong guess");
    assert.equal(r.ok === false && r.code, "WRONG_PASSWORD");
    assert.ok(!fs.existsSync(recordFile(f)));
    assert.equal(await gateKind(f), "queued");
  });

  it("5 wrong passwords lock even the right one for 15 minutes", () => {
    const f = fixture();
    const t0 = new Date("2026-12-20T12:00:00Z");
    for (let i = 0; i < 5; i++) grant(f, "nope", new Date(t0.getTime() + i * 1000));
    const locked = grant(f, PW, new Date(t0.getTime() + 60_000));
    assert.equal(locked.ok === false && locked.code, "LOCKED");
    assert.equal(grant(f, PW, new Date(t0.getTime() + 20 * 60_000)).ok, true);
  });

  it("a damaged key file is refused, never treated as 'no password yet'", () => {
    const f = fixture();
    fs.writeFileSync(path.join(f.hermes, "RICK_INSPECTOR_OVERRIDE.json"), "{ not json");
    assert.equal(overrideKeyState(f.hermes), "damaged");
    const set = setOverridePassword(f.hermes, { newPassword: "a brand new password" });
    assert.equal(set.ok === false && set.code, "KEY_FILE_DAMAGED");
    const g = grant(f);
    assert.equal(g.ok === false && g.code, "KEY_FILE_DAMAGED");
    assert.equal(fs.readFileSync(path.join(f.hermes, "RICK_INSPECTOR_OVERRIDE.json"), "utf8"), "{ not json"); // left as found
  });

  it("changing the password needs the old one, and keeps the old key file", () => {
    const f = fixture();
    const bad = setOverridePassword(f.hermes, { oldPassword: "wrong", newPassword: "another password" });
    assert.equal(bad.ok === false && bad.code, "WRONG_PASSWORD");
    assert.ok(verifyOverridePassword(f.hermes, PW));
    assert.equal(setOverridePassword(f.hermes, { oldPassword: PW, newPassword: "another password" }).ok, true);
    assert.ok(verifyOverridePassword(f.hermes, "another password"));
    assert.equal(fs.readdirSync(f.hermes).filter((n) => n.startsWith("RICK_INSPECTOR_OVERRIDE.json.replaced-")).length, 1);
    const short = setOverridePassword(tmp("ovr-short-"), { newPassword: "elevenchars" });
    assert.equal(short.ok === false && short.code, "PASSWORD_TOO_SHORT");
  });

  it("needs a real reason and a patch id", () => {
    const f = fixture();
    assert.equal(grant(f, undefined, undefined, "ok").ok, false);
    const r = grantOverride({ hermesHome: f.hermes, pr: 7, patchId: null, headSha: f.head, reason: "a long enough reason here", password: PW });
    assert.equal(r.ok === false && r.code, "NO_PATCH");
  });

  it("a new commit voids it (it is bound to the exact patch)", async () => {
    const f = fixture();
    assert.equal(grant(f).ok, true);
    fs.writeFileSync(path.join(f.repo, "c.txt"), "three\n");
    sh(f.repo, "add", ".");
    sh(f.repo, "commit", "-q", "-m", "more");
    assert.equal(await gateKind(f, sh(f.repo, "rev-parse", "HEAD")), "queued");
  });

  it("expires after 24 hours", async () => {
    const f = fixture();
    const t0 = new Date("2026-12-20T12:00:00Z");
    assert.equal(grant(f, undefined, t0).ok, true);
    const p = patchIdOf(f.repo, f.head);
    assert.ok(validOverride(f.hermes, 7, p, f.publicKeyPem, new Date(t0.getTime() + (OVERRIDE_HOURS - 1) * 3_600_000)));
    assert.equal(validOverride(f.hermes, 7, p, f.publicKeyPem, new Date(t0.getTime() + (OVERRIDE_HOURS + 1) * 3_600_000)), null);
    // and through the doctor's real step: a minute before the 24 hours it passes, a minute after it does not
    const f2 = fixture();
    assert.equal(grant(f2, undefined, t0).ok, true);
    const at = async (ms: number) => (await inspectInBackground({ ...gateArgs(f2), now: new Date(t0.getTime() + ms) })).kind;
    assert.equal(await at(OVERRIDE_HOURS * 3_600_000 - 60_000), "pass");
    assert.equal(await at(OVERRIDE_HOURS * 3_600_000 + 60_000), "queued");
  });

  it("does not carry over to another pull request; revoke moves the record instead of deleting it", async () => {
    const f = fixture();
    assert.equal(grant(f).ok, true);
    assert.equal(await gateKind(f, f.head, 8), "queued");
    // the genuine, untouched record copied under pull request 8 (same patch): still pull request 7's
    fs.copyFileSync(recordFile(f), recordFile(f, 8));
    assert.equal(await gateKind(f, f.head, 8), "queued");
    assert.equal(revokeOverride(f.hermes, 7), true);
    assert.ok(!fs.existsSync(recordFile(f)));
    assert.equal(fs.readdirSync(path.join(path.dirname(recordFile(f)), "revoked")).length, 1);
    assert.equal(await gateKind(f), "queued");
  });

  it("beats a saved FAIL for the same patch, and every step is in the audit log", async () => {
    const f = fixture();
    const jobs = path.join(f.hermes, "rick-inspections", "jobs");
    fs.mkdirSync(jobs, { recursive: true });
    fs.writeFileSync(path.join(jobs, "pr-7.outcome.json"), JSON.stringify({ patchId: patchIdOf(f.repo, f.head), at: new Date().toISOString(), decision: { kind: "send_back", notes: "FAIL", verdict: {} } }));
    grant(f, "wrong");
    grant(f);
    assert.equal(await gateKind(f), "pass");
    const log = fs.readFileSync(path.join(f.hermes, "rick-inspections", "override-audit.jsonl"), "utf8");
    for (const ev of ["password_set", "grant_refused", "granted", "used"]) assert.match(log, new RegExp(ev));
    assert.ok(!log.includes("correct horse"));
  });

  it("grant only signs the doctor's own repository at the branch's real head on origin", () => {
    const f = fixture();
    const origin = tmp("ovr-origin-");
    sh(origin, "init", "-q", "--bare");
    sh(f.repo, "remote", "add", "origin", origin);
    sh(f.repo, "push", "-q", "origin", "feature");
    const jobs = path.join(f.hermes, "rick-inspections", "jobs");
    fs.mkdirSync(jobs, { recursive: true });
    const job = (o: Record<string, unknown>) => fs.writeFileSync(path.join(jobs, "pr-7.job.json"), JSON.stringify({ headSha: f.head, repoDir: f.repo, branch: "feature", ...o }));
    const target = () => resolveOverrideTarget({ hermesHome: f.hermes, pr: 7, doctorRepo: f.repo });
    job({});
    const good = target();
    assert.equal(good.ok && good.patchId, patchIdOf(f.repo, f.head));
    job({ headSha: sh(f.repo, "rev-parse", "origin/main") }); // a head that is not the branch's head on origin
    const stale = target();
    assert.equal(stale.ok === false && stale.code, "HEAD_MISMATCH");
    job({ repoDir: tmp("ovr-fake-repo-") }); // a job file pointing at some other repository
    const fake = target();
    assert.equal(fake.ok === false && fake.code, "WRONG_REPO");
    fs.rmSync(path.join(jobs, "pr-7.job.json"));
    const none = target();
    assert.equal(none.ok === false && none.code, "NO_JOB_FILE");
  });

  it("the command refuses a password that is piped in instead of typed at a terminal", () => {
    const hermes = tmp("ovr-cli-");
    const r = spawnSync("npx", ["tsx", path.resolve(__dirname, "..", "..", "..", "scripts", "rick-inspector-override.mts"), "set-password"], { encoding: "utf8", input: "piped in by a script\npiped in by a script\n", env: { ...process.env, HERMES_HOME: hermes }, timeout: 120_000 });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /OVERRIDE_REFUSED: this needs a real terminal/);
    assert.ok(!fs.existsSync(path.join(hermes, "RICK_INSPECTOR_OVERRIDE.json")));
  });
});
