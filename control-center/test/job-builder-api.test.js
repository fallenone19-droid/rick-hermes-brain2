/**
 * Level 2 glue (Michael, 2026-12-17): only the deterministic, pre-spawn validation paths are covered here —
 * a real build turn needs bwrap + network + an Ollama Cloud key, none of which belong in this unit suite.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY } from "../lib/chat-threads.js";
import { createJob, listJobNotes, JOB_NOT_FOUND, JOB_TENANT_MISMATCH } from "../lib/chat-jobs.js";
import { writeKillSwitch } from "../lib/kill-switch.js";
import {
  startBuildTurn,
  jobBuildInFlight,
  previewStatusFor,
  startJobPreview,
  proxyJobPreview,
  stopJobPreview,
  summarizeBuildResult,
  resultContentWithZip,
  __setActivePreviewForTest,
  JOB_BUILD_INSTRUCTION_REQUIRED,
  JOB_BUILD_STOPPED,
} from "../lib/job-builder-api.js";
import { readChatFileBytes } from "../lib/chat-files.js";

function listenOnSocket(server, socketPath) {
  return new Promise((resolve) => server.listen(socketPath, resolve));
}

describe("job builder api (pre-spawn validation only)", () => {
  let dir;
  const BIND = LEGACY_TENANT_BIND_KEY;
  const OTHER_BIND = "TENANT:other-tenant";

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-jobbuild-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    delete process.env.RICK_KILL_SWITCH_FILE;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    delete process.env.RICK_KILL_SWITCH_FILE;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("refuses an empty or blank instruction before anything is spawned", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    assert.throws(() => startBuildTurn(job.jobId, BIND, "   ", {}), (e) => e.code === JOB_BUILD_INSTRUCTION_REQUIRED);
    assert.equal(jobBuildInFlight(job.jobId), false);
  });

  it("refuses a build for a job that doesn't exist, or belongs to another tenant", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    assert.throws(() => startBuildTurn("nope", BIND, "build it", {}), (e) => e.code === JOB_NOT_FOUND);
    assert.throws(() => startBuildTurn(job.jobId, OTHER_BIND, "build it", {}), (e) => e.code === JOB_TENANT_MISMATCH);
  });

  it("refuses to start a build while the kill switch is on", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    const killFile = path.join(dir, "kill.json");
    process.env.RICK_KILL_SWITCH_FILE = killFile;
    writeKillSwitch(true);
    assert.throws(() => startBuildTurn(job.jobId, BIND, "build it", {}), (e) => e.code === JOB_BUILD_STOPPED);
  });

  it("marks a job's build as in flight synchronously, before the (doomed, no real sandbox here) spawn resolves", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    assert.equal(jobBuildInFlight(job.jobId), false);
    startBuildTurn(job.jobId, BIND, "build it", {});
    assert.equal(jobBuildInFlight(job.jobId), true);
  });

  it("calls hooks.onResult once the (doomed) spawn finishes, with the build-result text and the job — this is what the chat auto-lane uses to post the result back into its thread", async () => {
    const job = createJob(BIND, "Calculator app", { audit: false });
    let called = null;
    startBuildTurn(job.jobId, BIND, "build it", {}, { onResult: (content, resultJob) => { called = { content, resultJob }; } });
    assert.equal(jobBuildInFlight(job.jobId), true);

    const deadline = Date.now() + 15_000;
    while (jobBuildInFlight(job.jobId) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(jobBuildInFlight(job.jobId), false, "the doomed spawn must finish well within 15s in this sandbox-less test env");
    assert.ok(called, "onResult must have fired");
    assert.equal(typeof called.content, "string");
    assert.ok(called.content.length > 0);
    assert.equal(called.resultJob.jobId, job.jobId);
  });

  it("a hook that throws never loses the build-result note it already wrote", async () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    startBuildTurn(job.jobId, BIND, "build it", {}, {
      onResult: () => { throw new Error("thread was archived"); },
    });
    const deadline = Date.now() + 15_000;
    while (jobBuildInFlight(job.jobId) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(jobBuildInFlight(job.jobId), false);
    assert.ok(listJobNotes(job.jobId, BIND).some((n) => n.role === "build-result"), "the note is written before the hook runs, so the hook throwing must not lose it");
  });

  it("reports no preview running for a job that never started one", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    assert.deepEqual(previewStatusFor(job.jobId), { running: false });
  });

  it("refuses to start a preview while the kill switch is on", async () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    const killFile = path.join(dir, "kill.json");
    process.env.RICK_KILL_SWITCH_FILE = killFile;
    writeKillSwitch(true);
    await assert.rejects(async () => startJobPreview(job.jobId, BIND), (e) => e.code === "JOB_PREVIEW_STOPPED");
  });

  describe("resultContentWithZip", () => {
    it("a refused/failed build gets the plain text only — never a file token", () => {
      const job = createJob(BIND, "Etsy listing refresh", { audit: false });
      const content = resultContentWithZip({ ok: false, refusalReason: "bwrap_unavailable" }, job, BIND);
      assert.doesNotMatch(content, /\[\[file:/);
      assert.match(content, /sandbox isn't available/);
    });

    it("a successful build with a truly empty repo gets the plain text only — nothing to hand back yet", () => {
      const job = createJob(BIND, "Etsy listing refresh", { audit: false });
      fs.rmSync(path.join(job.repoPath, "README.md")); // createJob seeds one; empty it out for this case
      const content = resultContentWithZip({ ok: true, filesChanged: [] }, job, BIND);
      assert.doesNotMatch(content, /\[\[file:/);
    });

    it("a release attaches the signed APK, the App Bundle and the checklist, and every temporary file is removed afterwards; a failed release attaches nothing but is still cleaned up", () => {
      const job = createJob(BIND, "Habit tracker", { audit: false });
      fs.writeFileSync(path.join(job.repoPath, "README.md"), "# Habits");
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rel-api-"));
      const mk = (name, bytes) => { const f = path.join(tmp, name); fs.writeFileSync(f, bytes); return f; };
      const zipish = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
      const rel = { ok: true, apkPath: mk("r.apk", zipish), aabPath: mk("r.aab", zipish), checklistPath: mk("c.md", "# Release checklist") };
      const content = resultContentWithZip({ ok: true, filesChanged: [{ path: "README.md" }], release: rel }, job, BIND);
      const names = [...content.matchAll(/\[\[file:cf_[0-9a-f]{24}\|([^\[\]|\n]+)\]\]/g)].map((m) => m[1]);
      assert.ok(names.some((n) => n.endsWith("-release.apk")), names.join(","));
      assert.ok(names.some((n) => n.endsWith("-release.aab")), names.join(","));
      assert.ok(names.some((n) => n.endsWith("-play-checklist.md")), names.join(","));
      for (const f of [rel.apkPath, rel.aabPath, rel.checklistPath]) assert.equal(fs.existsSync(f), false, `${f} must be removed`);
      const bad = { ok: false, apkPath: mk("b.apk", zipish), aabPath: null, checklistPath: mk("b.md", "x") };
      const none = resultContentWithZip({ ok: true, filesChanged: [{ path: "README.md" }], release: bad }, job, BIND);
      assert.doesNotMatch(none, /release\.apk|play-checklist/);
      assert.equal(fs.existsSync(bad.apkPath), false);
      assert.equal(fs.existsSync(bad.checklistPath), false);
    });

    it("a successful build with real files attaches a real, downloadable zip of the job's repo", () => {
      const job = createJob(BIND, "Calculator app", { audit: false });
      fs.mkdirSync(path.join(job.repoPath, "src"), { recursive: true });
      fs.writeFileSync(path.join(job.repoPath, "README.md"), "# Calculator app");
      fs.writeFileSync(path.join(job.repoPath, "src", "Calculator.cs"), "class Calculator {}");

      const content = resultContentWithZip({ ok: true, filesChanged: [{ path: "src/Calculator.cs" }] }, job, BIND);
      const m = /\[\[file:(cf_[0-9a-f]{24})\|([^\[\]|\n]+)\]\]/.exec(content);
      assert.ok(m, `expected a file token in: ${content}`);
      assert.equal(m[2], `${job.slug}.zip`);

      const got = readChatFileBytes(m[1], BIND);
      assert.ok(got, "the attached zip must be a real, readable chat file");
      assert.equal(got.row.ext, "zip");
      assert.deepEqual([...got.bytes.subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
    });

    it("the browser check's sentence and screenshot reach the chat reply: screenshot first as a real PNG file, then the zip", () => {
      const job = createJob(BIND, "Calculator app", { audit: false });
      fs.writeFileSync(path.join(job.repoPath, "index.html"), "<p>hi</p>");
      const shot = path.join(os.tmpdir(), `look-test-${process.pid}.png`);
      fs.writeFileSync(shot, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]));
      const content = resultContentWithZip({ ok: true, filesChanged: [{ path: "index.html" }], testsPassed: true, testCmd: "npm test", lookNote: " I opened it in a real browser: it loads; no script errors.", look: { ran: true, screenshotPath: shot } }, job, BIND);
      assert.match(content, /I opened it in a real browser: it loads; no script errors\./);
      const tokens = [...content.matchAll(/\[\[file:(cf_[0-9a-f]{24})\|([^\[\]|\n]+)\]\]/g)];
      assert.equal(tokens.length, 2);
      assert.equal(tokens[0][2], `${job.slug}-screenshot.png`);
      assert.equal(tokens[1][2], `${job.slug}.zip`);
      assert.deepEqual([...readChatFileBytes(tokens[0][1], BIND).bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
      assert.equal(fs.existsSync(shot), false, "the temporary screenshot is removed once it is stored");
    });

    it("an Android build's APK reaches the chat reply as its own file, the pipeline sentence is in the text, and the temporary APK is removed", () => {
      const job = createJob(BIND, "Habit app", { audit: false });
      fs.writeFileSync(path.join(job.repoPath, "README.md"), "# Habit app");
      const apk = path.join(os.tmpdir(), `apk-test-${process.pid}.apk`);
      fs.writeFileSync(apk, Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(2000, 7)]));
      const content = resultContentWithZip({ ok: true, filesChanged: [{ path: "app/src/main/kotlin/Logic.kt" }], testsPassed: true, testCmd: "gradle", android: { ok: true, apkPath: apk, apkBytes: 2004, seconds: 30 }, pipelineNote: " I planned it as 1 step. The app compiles, its unit tests pass, and a debug APK (0.0 MB) is attached." }, job, BIND);
      assert.match(content, /I planned it as 1 step/);
      const tokens = [...content.matchAll(/\[\[file:(cf_[0-9a-f]{24})\|([^\[\]|\n]+)\]\]/g)];
      assert.deepEqual(tokens.map((t) => t[2]), [`${job.slug}-debug.apk`, `${job.slug}.zip`]);
      assert.equal(readChatFileBytes(tokens[0][1], BIND).bytes.length, 2004);
      assert.equal(fs.existsSync(apk), false, "the temporary APK is removed once stored");
    });

    it("an Android build's main-screen picture is attached too (before the APK) and its temporary file is removed", () => {
      const job = createJob(BIND, "Habit app", { audit: false });
      fs.writeFileSync(path.join(job.repoPath, "README.md"), "# Habit app");
      const shot = path.join(os.tmpdir(), `andr-shot-${process.pid}.png`);
      fs.writeFileSync(shot, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(500, 1)]));
      const apk = path.join(os.tmpdir(), `andr-shot-apk-${process.pid}.apk`);
      fs.writeFileSync(apk, Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(2000, 7)]));
      const content = resultContentWithZip({ ok: true, filesChanged: [{ path: "a.kt" }], testsPassed: true, testCmd: "gradle", android: { ok: true, apkPath: apk, apkBytes: 2004, seconds: 30, screenshotPath: shot } }, job, BIND);
      const tokens = [...content.matchAll(/\[\[file:(cf_[0-9a-f]{24})\|([^\[\]|\n]+)\]\]/g)];
      assert.deepEqual(tokens.map((t) => t[2]), [`${job.slug}-screenshot.png`, `${job.slug}-debug.apk`, `${job.slug}.zip`]);
      assert.deepEqual([...readChatFileBytes(tokens[0][1], BIND).bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
      assert.equal(fs.existsSync(shot), false);
      assert.equal(fs.existsSync(apk), false);
    });

    it("a failed Android build says so plainly and attaches no APK, and still removes a stale temp APK", () => {
      const job = createJob(BIND, "Habit app", { audit: false });
      fs.writeFileSync(path.join(job.repoPath, "README.md"), "# x");
      const apk = path.join(os.tmpdir(), `apk-stale-${process.pid}.apk`);
      fs.writeFileSync(apk, "x");
      const content = resultContentWithZip({ ok: true, filesChanged: [{ path: "a.kt" }], testsPassed: false, testCmd: "gradle", android: { ok: false, apkPath: null, apkBytes: 0, seconds: 20 } }, job, BIND);
      assert.match(content, /does not build yet/);
      assert.doesNotMatch(content, /-debug\.apk/);
      const stale = resultContentWithZip({ ok: true, filesChanged: [], android: { ok: false, apkPath: apk, apkBytes: 1, seconds: 1 } }, job, BIND);
      assert.ok(stale);
      assert.equal(fs.existsSync(apk), false);
    });

    it("the temporary screenshot is deleted even when the reply ends up with no zip (empty repo)", () => {
      const job = createJob(BIND, "Etsy listing refresh", { audit: false });
      fs.rmSync(path.join(job.repoPath, "README.md"));
      const shot = path.join(os.tmpdir(), `look-test-empty-${process.pid}.png`);
      fs.writeFileSync(shot, "x");
      resultContentWithZip({ ok: true, filesChanged: [], look: { ran: true, screenshotPath: shot } }, job, BIND);
      assert.equal(fs.existsSync(shot), false);
    });

    it("a missing screenshot file is not a lost build: the zip and the sentence still land", () => {
      const job = createJob(BIND, "Calculator app", { audit: false });
      fs.writeFileSync(path.join(job.repoPath, "index.html"), "<p>hi</p>");
      const content = resultContentWithZip({ ok: true, filesChanged: [{ path: "index.html" }], lookNote: " (look)", look: { ran: true, screenshotPath: "/nonexistent/shot.png" } }, job, BIND);
      assert.match(content, /\(look\)/);
      assert.equal([...content.matchAll(/\[\[file:/g)].length, 1);
    });

    it("a zip that would be too big is skipped — the text result still lands, no file token", () => {
      const job = createJob(BIND, "Etsy listing refresh", { audit: false });
      fs.writeFileSync(path.join(job.repoPath, "huge.bin"), Buffer.alloc(30 * 1024 * 1024));
      const content = resultContentWithZip({ ok: true, filesChanged: [{ path: "huge.bin" }] }, job, BIND);
      assert.doesNotMatch(content, /\[\[file:/);
      assert.match(content, /Rick changed 1 file/);
    });
  });

  it("summarizeBuildResult never shows a raw refusalReason code to Michael", () => {
    for (const refusalReason of ["bwrap_unavailable", "ollama_api_key_not_configured", "instruction_required", "change_too_large", "something_new_and_unmapped"]) {
      const text = summarizeBuildResult({ ok: false, refusalReason });
      assert.doesNotMatch(text, /_/, `refusalReason "${refusalReason}" leaked an underscore code: ${text}`);
    }
  });

  it("summarizeBuildResult says plainly whether tests passed, failed, or never existed — never a guessed verdict", () => {
    const passed = summarizeBuildResult({ ok: true, filesChanged: [{ path: "calc.py" }], testCmd: "python3 -m unittest discover -p '*test*.py'", testsPassed: true });
    assert.match(passed, /tests pass/);
    assert.match(passed, /unittest discover/);

    const failed = summarizeBuildResult({ ok: true, filesChanged: [{ path: "calc.py" }], testCmd: "python3 -m unittest discover -p '*test*.py'", testsPassed: false });
    assert.match(failed, /still failing/);
    assert.doesNotMatch(failed, /tests pass/);

    const untested = summarizeBuildResult({ ok: true, filesChanged: [{ path: "calc.py" }], testCmd: null, testsPassed: null });
    assert.match(untested, /No automated tests exist/);
    assert.doesNotMatch(untested, /tests pass|still failing/);
  });

  it("summarizeBuildResult never reports a crashed, timed-out, or do-nothing build as an ordinary success", () => {
    // The exact real-world case this catches: the agent process errors out before writing any real code, and
    // the only thing that changed is its own internal log file — ok:true alone must never read as "it worked".
    const onlyLogFile = summarizeBuildResult({
      ok: true,
      exitCode: 1,
      timedOut: false,
      filesChanged: [{ status: "A", path: ".aider.chat.history.md" }],
      testCmd: null,
      testsPassed: null,
    });
    assert.match(onlyLogFile, /went wrong/);
    assert.match(onlyLogFile, /error \(code 1\)/);
    assert.match(onlyLogFile, /never actually wrote any real code/);
    assert.doesNotMatch(onlyLogFile, /Rick changed 1 file/, "must not be phrased like an ordinary successful turn");

    const timedOut = summarizeBuildResult({
      ok: true,
      exitCode: null,
      timedOut: true,
      filesChanged: [{ status: "M", path: "calc.py" }],
      testCmd: null,
      testsPassed: null,
    });
    assert.match(timedOut, /timed out/);
    assert.doesNotMatch(timedOut, /Rick changed 1 file/, "a timeout is never reported as a clean success even if something changed");

    // Exit 0, no timeout, but still only the bookkeeping file — the agent ran clean and simply did nothing real.
    const didNothing = summarizeBuildResult({
      ok: true,
      exitCode: 0,
      timedOut: false,
      filesChanged: [{ status: "A", path: ".aider.chat.history.md" }],
      testCmd: null,
      testsPassed: null,
    });
    assert.match(didNothing, /did not do what was asked/);

    // A normal successful turn that touched real files must NOT be flagged.
    const realSuccess = summarizeBuildResult({
      ok: true,
      exitCode: 0,
      timedOut: false,
      filesChanged: [{ status: "A", path: "calc.py" }],
      testCmd: null,
      testsPassed: null,
    });
    assert.doesNotMatch(realSuccess, /went wrong|did not do what was asked/);
    assert.match(realSuccess, /Rick changed 1 file/);
  });

  describe("proxyJobPreview (fake sandboxed server on a unix socket)", () => {
    let backend;
    let frontend;
    let frontendBase;
    let socketPath;
    let seenRequestHeaders;

    beforeEach(async () => {
      socketPath = path.join(dir, "fake-preview.sock");
      seenRequestHeaders = null;
      backend = http.createServer((req, res) => {
        seenRequestHeaders = req.headers;
        res.writeHead(200, { "content-type": "text/html", "set-cookie": "evil=1", "x-made-up": "should not cross" });
        res.end("<h1>built page</h1>");
      });
      await listenOnSocket(backend, socketPath);
      frontend = http.createServer((req, res) => {
        proxyJobPreview("the-job", BIND, "/", req, res);
      });
      await new Promise((resolve) => frontend.listen(0, "127.0.0.1", resolve));
      frontendBase = `http://127.0.0.1:${frontend.address().port}`;
    });
    afterEach(async () => {
      __setActivePreviewForTest(null);
      await new Promise((resolve) => backend.close(resolve));
      await new Promise((resolve) => frontend.close(resolve));
    });

    it("never forwards Michael's cookie to the sandboxed server, and never lets it set one back", async () => {
      const job = createJob(BIND, "the-job-name", { audit: false });
      __setActivePreviewForTest({ jobId: job.jobId, proc: { pid: process.pid }, hostSocketPath: socketPath });
      frontend.removeAllListeners("request");
      frontend.on("request", (req, res) => proxyJobPreview(job.jobId, BIND, "/", req, res));

      const res = await fetch(`${frontendBase}/`, { headers: { cookie: "session=michael-secret", accept: "text/html" } });
      assert.equal(seenRequestHeaders.cookie, undefined, "the sandboxed server must never see Michael's cookie");
      assert.equal(seenRequestHeaders.accept, "text/html", "an allowlisted header must still cross");
      assert.equal(res.headers.get("set-cookie"), null, "a cookie the sandboxed page tried to set must never reach Michael's browser");
      assert.equal(res.headers.get("x-made-up"), null, "only the response header allowlist may cross");
      const csp = res.headers.get("content-security-policy");
      assert.equal(csp, "sandbox allow-scripts", "the CSP must match the iframe's own sandbox=\"allow-scripts\" attribute exactly");
      assert.ok(!csp.includes("allow-same-origin"), "allow-same-origin must never be added — it would let the sandboxed content break out of its opaque origin");
      assert.equal(await res.text(), "<h1>built page</h1>");
    });

    it("refuses with a 404 (same as no preview running) when the caller's tenant does not own the job", async () => {
      const job = createJob(BIND, "the-job-name-2", { audit: false });
      __setActivePreviewForTest({ jobId: job.jobId, proc: { pid: process.pid }, hostSocketPath: socketPath });
      frontend.removeAllListeners("request");
      frontend.on("request", (req, res) => proxyJobPreview(job.jobId, "TENANT:other-tenant", "/", req, res));
      const res = await fetch(`${frontendBase}/`);
      assert.equal(res.status, 404);
    });
  });

  it("stopJobPreview refuses a wrong-tenant caller rather than stopping (or revealing) another tenant's preview", () => {
    const job = createJob(BIND, "the-job-name-3", { audit: false });
    __setActivePreviewForTest({ jobId: job.jobId, proc: { pid: process.pid, kill: () => {} } });
    assert.throws(() => stopJobPreview(job.jobId, "TENANT:other-tenant"), (e) => e.code === JOB_TENANT_MISMATCH);
    assert.equal(previewStatusFor(job.jobId).running, true, "a refused stop must not have touched the running preview");
    __setActivePreviewForTest(null);
  });
});
