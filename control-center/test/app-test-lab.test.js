/**
 * Health > App Test Lab: the panel and the run page read the lab's RESULTS.json (the real shape, copied from the last hand run),
 * show the approved mockup's words, serve a run's pictures only from inside the lab folder, and the one button only writes a
 * request file. No run, a failed run and a run with a missing flow are shown plainly.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { picturePath, readAppTestLab, renderAppTestLabHtml, renderAppTestLabRunHtml, requestRun, tookLabel } from "../lib/app-test-lab.js";
import { extractCsrf, httpRequest, login, withTestServer } from "./helpers.js";

const REAL = JSON.parse(readFileSync(path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..", "android", "rick", "testlab", "last-run", "RESULTS.json"), "utf8"));
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5c0000000049454e44ae426082", "hex");

/** A lab folder like the runner leaves it: RESULTS.json plus runs/<stamp>/pictures/*.png. */
function lab(mutate = (r) => r) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "app-test-lab-"));
  const run = "2026-10-22T14-53-58";
  const r = mutate(JSON.parse(JSON.stringify({ ...REAL, runDir: `/somewhere/runs/${run}` })));
  writeFileSync(path.join(dir, "RESULTS.json"), JSON.stringify(r));
  const pics = path.join(dir, "runs", run, "pictures");
  mkdirSync(pics, { recursive: true });
  for (const f of r.flows) for (const name of f.screenshots) writeFileSync(path.join(pics, name), PNG);
  return { dir, run, env: { RICK_APP_TEST_LAB_DIR: dir } };
}

test("a passing run reads into plain words: headline, flows, phone, the three key pictures", () => {
  const { dir, run, env } = lab();
  const v = readAppTestLab(env);
  assert.equal(v.reported, true);
  assert.equal(v.ok, true);
  assert.equal(v.headline, "9 of 9 flows passed");
  assert.equal(v.flows[0].label, "Open the app and sign in");
  assert.equal(v.flows[3].label, "STOP EVERYTHING: only opens the confirm sheet");
  assert.equal(v.flows.find((f) => f.name === "08 pc down").label, "PC off: the app says it cannot reach Rick and stays alive");
  assert.deepEqual(v.pictures.map((p) => p.caption), ["Home", "Stop confirm", "Budget"]);
  assert.equal(v.pictures[0].url, `/health/app-test-lab/picture?run=${run}&name=02-home.png`);
  assert.equal(v.pictureCount, 15);
  assert.equal(v.build, "4");
  assert.equal(v.apkMb, "23.9");
  assert.equal(v.phone.android, "14");
  assert.equal(v.phone.accelOn, true);
  assert.equal(v.why, "");
  assert.equal(v.pendingRun, "");
  assert.equal(v.dir, dir);
  assert.equal(tookLabel(160), "2 min 40 s");
  assert.equal(tookLabel(9.4), "9 s");
});

test("a failed flow, a flow that never reported, and no run at all are each said plainly", () => {
  const failed = readAppTestLab(lab((r) => { r.ok = false; r.flows[4].passed = false; r.flows[4].failure = 'Assertion is false: "Save reading" is enabled'; r.flows[4].screenshots.push("05-failed-step-step-017.png"); return r; }).env);
  assert.equal(failed.headline, "1 of 9 flows failed");
  assert.match(failed.why, /^"Open Budget, type a reading, Save": Assertion is false: "Save reading" is enabled\. Rick stopped the flow there/);
  assert.ok(failed.allPictures.some((p) => p.failed && p.name === "05-failed-step-step-017.png"));
  const missing = readAppTestLab(lab((r) => { r.ok = false; r.missingFlows = ["08 pc down"]; r.flows = r.flows.filter((f) => f.name !== "08 pc down"); return r; }).env);
  assert.equal(missing.headline, "1 of 9 flows never reported");
  assert.match(missing.why, /never reported 08 pc down/);
  const crashed = readAppTestLab(lab((r) => { r.ok = false; r.crashes = ["E/ActivityManager: ANR in com.michaelhall.rick"]; return r; }).env);
  assert.equal(crashed.anr, 1);
  assert.match(crashed.why, /crashed or froze/);
  const none = readAppTestLab({ RICK_APP_TEST_LAB_DIR: mkdtempSync(path.join(os.tmpdir(), "app-test-lab-none-")) });
  assert.equal(none.reported, false);
  assert.match(renderAppTestLabHtml(none, "t"), /No run yet on this PC/);
  assert.match(renderAppTestLabRunHtml(none), /No run yet/);
  const broken = readAppTestLab(lab((r) => { r.error = "the virtual phone did not boot within 300 s"; r.ok = false; return r; }).env);
  assert.equal(broken.headline, "The run did not finish");
  assert.equal(broken.why, "the virtual phone did not boot within 300 s");
});

test("the panel and the run page carry the approved mockup's words and nothing that stops or spends", () => {
  const v = readAppTestLab(lab().env);
  const html = renderAppTestLabHtml(v, "tok");
  for (const words of ["App Test Lab", "Last run", "9 of 9 flows passed", "crash log clean", "no frozen screens", "15 pictures", "Virtual phone", "Ready", "fast mode on", "Apps in the lab", "iPhone: needs a Mac (not set up)", "Test flows (the taps Rick makes)", "Open the app and sign in", "What the last run saw", "Click a picture to open it full size", "Run all flows now", "Asks you first. Runs only on the virtual phone.", "Rick stops nothing and spends nothing because of these results"]) assert.ok(html.includes(words), words);
  assert.equal((html.match(/<tr><td>/g) || []).length, 9);
  assert.equal((html.match(/<img /g) || []).length, 3);
  assert.match(html, /<form method="post" action="\/health\/app-test-lab\/run"/);
  assert.match(html, /name="csrf" value="tok"/);
  const run = renderAppTestLabRunHtml(v);
  assert.match(run, /Step by step \(the picture after each tap\)/);
  assert.equal((run.match(/<img /g) || []).length, 15);
  assert.match(run, /no crash, no ANR, no unexpected error line/);
  assert.match(run, /What the stand-in PC received/);
  const failedRun = renderAppTestLabRunHtml(readAppTestLab(lab((r) => { r.ok = false; r.flows[4].passed = false; r.flows[4].failure = "the sheet stayed open"; return r; }).env));
  assert.match(failedRun, /<h1>1 of 9 flows failed: "Open Budget, type a reading, Save"<\/h1>/);
  assert.match(failedRun, /What went wrong, in plain words:/);
  const pending = renderAppTestLabHtml({ ...v, pendingRun: "2026-10-22T15:30:00.000Z" }, "tok");
  assert.match(pending, /Run requested .* waiting for Rick/);
  assert.doesNotMatch(pending, /Run all flows now/);
});

test("pictures come only from inside the lab's runs folder, by plain names", () => {
  const { dir, run, env } = lab();
  assert.equal(picturePath(run, "02-home.png", env), path.join(dir, "runs", run, "pictures", "02-home.png"));
  assert.equal(picturePath(run, "nope.png", env), null, "a missing file");
  assert.equal(picturePath("..", "02-home.png", env), null, "no walking up");
  assert.equal(picturePath(run, "../RESULTS.json", env), null);
  assert.equal(picturePath(run, "02-home.txt", env), null, "only png");
  assert.equal(picturePath("", "", env), null);
});

test("Health shows the panel; the run page, a picture and the one button work through the real server", async () => {
  const { dir, run, env } = lab();
  await withTestServer(
    async ({ base }) => {
      const { cookie } = await login(base);
      const health = await httpRequest(base, "GET", "/health", { headers: { cookie } });
      assert.equal(health.status, 200);
      assert.match(health.body, /<section class="panel lab"/);
      assert.match(health.body, /9 of 9 flows passed/);
      const runPage = await httpRequest(base, "GET", "/health/app-test-lab", { headers: { cookie } });
      assert.equal(runPage.status, 200);
      assert.match(runPage.body, /Step by step/);
      const pic = await httpRequest(base, "GET", `/health/app-test-lab/picture?run=${run}&name=02-home.png`, { headers: { cookie } });
      assert.equal(pic.status, 200);
      assert.equal(pic.headers["content-type"], "image/png");
      const bad = await httpRequest(base, "GET", `/health/app-test-lab/picture?run=${run}&name=..%2FRESULTS.json`, { headers: { cookie } });
      assert.equal(bad.status, 404);
      const signedOut = await httpRequest(base, "GET", `/health/app-test-lab/picture?run=${run}&name=02-home.png`);
      assert.notEqual(signedOut.status, 200, "pictures need the sign-in");
      const csrf = extractCsrf(health.body);
      const refused = await httpRequest(base, "POST", "/health/app-test-lab/run", { headers: { cookie, "content-type": "application/x-www-form-urlencoded" }, body: "nothing=1" });
      assert.equal(refused.status, 403);
      assert.equal(existsSync(path.join(dir, "RUN-REQUEST.json")), false);
      const asked = await httpRequest(base, "POST", "/health/app-test-lab/run", { headers: { cookie, "content-type": "application/x-www-form-urlencoded" }, body: `csrf=${encodeURIComponent(csrf)}` });
      assert.equal(asked.status, 200);
      assert.match(asked.body, /Run requested/);
      const req = JSON.parse(readFileSync(path.join(dir, "RUN-REQUEST.json"), "utf8"));
      assert.equal(req.by, "michael");
      assert.equal(req.flows, "all");
      const again = await httpRequest(base, "GET", "/health", { headers: { cookie } });
      assert.match(again.body, /waiting for Rick/);
    },
    { serverEnv: env },
  );
  assert.equal(requestRun({ RICK_APP_TEST_LAB_DIR: path.join(dir, "missing") }).ok, false, "no lab folder means nothing to ask");
});
