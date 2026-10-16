import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";
import {
  createStudioJob,
  getStudioJob,
  gpuStatus,
  listStudioJobs,
  parseStudioRequest,
  studioChatReply,
  studioGallery,
  studioResultFile,
  queueDir,
  outDir,
} from "../lib/studio.js";
import { studioPageHtml } from "../lib/studio-page.js";
import { NAV_GROUPS } from "../lib/nav.js";

const MADE = [];
const mk = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "studio-t-"));
  MADE.push(d);
  return d;
};
after(() => MADE.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

test("chat requests: video and image asks are understood, ordinary talk is not", () => {
  assert.deepEqual(parseStudioRequest("make me a 5-second video of a fox in snow"), { kind: "video", mode: "quick", seconds: 5, prompt: "a fox in snow" });
  assert.deepEqual(parseStudioRequest("Make an image of a red barn."), { kind: "image", mode: "quick", seconds: undefined, prompt: "a red barn" });
  assert.equal(parseStudioRequest("generate me a best image of a castle").mode, "best");
  assert.equal(parseStudioRequest("please create a quick 3 second clip of waves").seconds, 3);
  assert.equal(parseStudioRequest("make me a 40 second video of a lake").seconds, 10, "capped at 10 seconds");
  for (const talk of ["do not make a video of a fox", "tell me about videos", "make me a video", "make a plan for the week", ""]) assert.equal(parseStudioRequest(talk), null, talk);
});

test("a job waits for the GPU until it is ready, then goes straight into the line", () => {
  const dir = mk();
  const env = { RICK_STUDIO_DIR: dir };
  assert.equal(gpuStatus(env).ready, false);
  const a = createStudioJob({ kind: "video", prompt: "a calm lake at dawn", mode: "best", size: "portrait", seconds: 4 }, env);
  assert.equal(a.ok, true);
  assert.equal(a.job.status, "waiting_for_gpu");
  assert.deepEqual([a.job.width, a.job.height, a.job.seconds, a.job.mode, a.job.personal], [704, 1280, 4, "best", true]);
  assert.match(studioChatReply(a.job, env), /waiting for GPU/);
  fs.writeFileSync(path.join(dir, "GPU_READY"), "");
  assert.equal(gpuStatus(env).ready, true);
  const b = createStudioJob({ kind: "image", prompt: "a red barn", requestedBy: "chat" }, env);
  assert.equal(b.job.status, "queued");
  assert.equal(b.job.seconds, undefined);
  assert.deepEqual(listStudioJobs(env).map((j) => j.id).sort(), [a.job.id, b.job.id].sort());
  assert.equal(getStudioJob(a.job.id, env).prompt, "a calm lake at dawn");
  assert.equal(getStudioJob("../../etc/passwd", env), null);
});

test("bad input is refused in plain words: no type, empty text, key-like text", () => {
  const env = { RICK_STUDIO_DIR: mk() };
  assert.match(createStudioJob({ kind: "audio", prompt: "hello there" }, env).error, /Video or Image/);
  assert.match(createStudioJob({ kind: "video", prompt: "  " }, env).error, /Describe/);
  assert.match(createStudioJob({ kind: "video", prompt: "api_key = abc123 draw a cat" }, env).error, /password or key/);
  const j = createStudioJob({ kind: "video", prompt: "a cat", seconds: 999, size: "nonsense", mode: "weird" }, env).job;
  assert.deepEqual([j.seconds, j.size, j.mode], [10, "landscape", "quick"]);
  assert.equal(listStudioJobs({ RICK_STUDIO_DIR: path.join(env.RICK_STUDIO_DIR, "nothing-here") }).length, 0);
});

test("only finished files inside the studio out folder can be downloaded", () => {
  const dir = mk();
  const env = { RICK_STUDIO_DIR: dir };
  fs.mkdirSync(outDir(env), { recursive: true });
  fs.writeFileSync(path.join(outDir(env), "fox.mock.mp4"), "MOCK");
  fs.writeFileSync(path.join(dir, "secret.txt"), "no");
  const done = (name, file, status = "done") => {
    const j = createStudioJob({ kind: "video", prompt: `clip ${name}` }, env).job;
    fs.writeFileSync(path.join(queueDir(env), `${j.id}.json`), JSON.stringify({ ...j, status, finishedAt: "2026-10-16T12:00:00Z", result: { path: file, mock: true } }));
    return j.id;
  };
  const good = done("good", path.join(outDir(env), "fox.mock.mp4"));
  const outside = done("outside", path.join(dir, "secret.txt"));
  const traversal = done("trav", path.join(outDir(env), "..", "secret.txt"));
  const missing = done("missing", path.join(outDir(env), "gone.mp4"));
  const running = done("running", path.join(outDir(env), "fox.mock.mp4"), "running");
  assert.equal(studioResultFile(good, env).mock, true);
  for (const id of [outside, traversal, missing, running]) assert.equal(studioResultFile(id, env), null, id);
  assert.deepEqual(studioGallery(env).map((j) => j.id), [good]);
});

test("the page: GPU status, create form with a token, queue and gallery, no inline styles", () => {
  const dir = mk();
  const env = { RICK_STUDIO_DIR: dir };
  const { job } = createStudioJob({ kind: "image", prompt: "a <b>red</b> barn" }, env);
  const html = studioPageHtml({ jobs: listStudioJobs(env), gallery: [], gpu: gpuStatus(env), csrf: "tok123", editorUrl: "", notice: "Saved." });
  assert.match(html, /data-studio-gpu="waiting"/);
  assert.match(html, /name="csrf" value="tok123"/);
  assert.match(html, /action="\/studio\/create"/);
  assert.match(html, /Waiting for GPU/);
  assert.match(html, /a &lt;b&gt;red&lt;\/b&gt; barn/);
  assert.match(html, /Nothing made yet\./);
  assert.match(html, /Image \(FLUX\.1 schnell\)/);
  assert.doesNotMatch(html, /<script|style="/);
  assert.ok(html.includes(job.id));
  const withEditor = studioPageHtml({ jobs: [], gallery: [], gpu: { ready: true, text: "Ready" }, csrf: "t", editorUrl: "http://localhost:5173" });
  assert.match(withEditor, /Open Rick Studio/);
});

test("Studio is in the main menu", () => {
  const hrefs = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.href));
  assert.ok(hrefs.includes("/studio"));
});

test("server: the page loads, creating needs the page's token, and a created job is saved as waiting for the GPU", async () => {
  const dir = mk();
  await withTestServer(
    async ({ base }) => {
      const { cookie } = await login(base);
      const get = await httpRequest(base, "GET", "/studio", { headers: { cookie } });
      assert.equal(get.status, 200);
      assert.match(get.body, /<h1>Studio<\/h1>/);
      const csrf = extractCsrf(get.body);
      const form = { cookie, "Content-Type": "application/x-www-form-urlencoded" };
      const bad = await httpRequest(base, "POST", "/studio/create", { headers: form, body: "csrf=wrong&kind=video&prompt=a+fox" });
      assert.notEqual(bad.status, 200);
      assert.equal(listStudioJobs({ RICK_STUDIO_DIR: dir }).length, 0);
      const ok = await httpRequest(base, "POST", "/studio/create", {
        headers: form,
        body: `csrf=${encodeURIComponent(csrf)}&kind=video&prompt=${encodeURIComponent("a fox in snow")}&mode=best&size_video=portrait&seconds=6`,
      });
      assert.equal(ok.status, 200);
      assert.match(ok.body, /waiting for the GPU PC/);
      const jobs = listStudioJobs({ RICK_STUDIO_DIR: dir });
      assert.equal(jobs.length, 1);
      assert.deepEqual([jobs[0].status, jobs[0].mode, jobs[0].width, jobs[0].seconds, jobs[0].requestedBy], ["waiting_for_gpu", "best", 704, 6, "michael"]);
      const empty = await httpRequest(base, "POST", "/studio/create", { headers: form, body: `csrf=${encodeURIComponent(csrf)}&kind=video&prompt=` });
      assert.match(empty.body, /Describe/);
      assert.equal(listStudioJobs({ RICK_STUDIO_DIR: dir }).length, 1);
      const nofile = await httpRequest(base, "GET", `/studio/file/${jobs[0].id}`, { headers: { cookie } });
      assert.equal(nofile.status, 404);
    },
    { serverEnv: { RICK_STUDIO_DIR: dir } },
  );
});

// Chat end to end: "make me a video of ..." queues a private Studio job and answers in plain words.
import { closeDb, runMigrations } from "../lib/db.js";
import { sendRickChat } from "../lib/rick-chat.js";

test("Rick chat: 'make me a 5-second video of ...' queues a Studio job and says it is private", async () => {
  const dataDir = mk();
  const studio = mk();
  const keep = { data: process.env.CONTROL_CENTER_DATA_DIR, studio: process.env.RICK_STUDIO_DIR };
  process.env.CONTROL_CENTER_DATA_DIR = dataDir;
  process.env.RICK_STUDIO_DIR = studio;
  closeDb();
  runMigrations();
  try {
    const result = await sendRickChat({ message: "make me a 5-second video of a fox in snow" });
    assert.equal(result.ok, true);
    assert.equal(result.localAction, true);
    assert.equal(result.grantsSensitiveAuthority, false);
    assert.match(result.reply.content, /Queued a 5-second video, quick \(draft\): "a fox in snow"/);
    assert.match(result.reply.content, /waiting for GPU/);
    assert.match(result.reply.content, /never published/);
    const jobs = listStudioJobs({ RICK_STUDIO_DIR: studio });
    assert.equal(jobs.length, 1);
    assert.deepEqual([jobs[0].kind, jobs[0].requestedBy, jobs[0].personal, jobs[0].status], ["video", "chat", true, "waiting_for_gpu"]);
  } finally {
    closeDb();
    if (keep.data === undefined) delete process.env.CONTROL_CENTER_DATA_DIR;
    else process.env.CONTROL_CENTER_DATA_DIR = keep.data;
    if (keep.studio === undefined) delete process.env.RICK_STUDIO_DIR;
    else process.env.RICK_STUDIO_DIR = keep.studio;
  }
});
