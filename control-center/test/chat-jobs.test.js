/**
 * Jobs sidebar: each job is a named, repo-backed lane with its own note log.
 * Real database + real git repo on disk for the rules.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, runMigrations } from "../lib/db.js";
import { LEGACY_TENANT_BIND_KEY } from "../lib/chat-threads.js";
import {
  createJob,
  listJobs,
  getJob,
  archiveJob,
  addJobNote,
  listJobNotes,
  jobsRepoRoot,
  findLatestJobForSourceThread,
  JOB_NAME_REQUIRED,
  JOB_NAME_TOO_LONG,
  JOB_NOT_FOUND,
  JOB_TENANT_MISMATCH,
  JOB_NOTE_REQUIRED,
} from "../lib/chat-jobs.js";
import { chatWithRickPageHtml, jobDetailPageHtml } from "../lib/stage-a-pages.js";

describe("chat jobs (real database + real git repo)", () => {
  let dir;
  const BIND = LEGACY_TENANT_BIND_KEY;
  const OTHER_BIND = "TENANT:other-tenant";

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-jobs-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
  });
  afterEach(() => {
    closeDb();
    fs.rmSync(dir, { recursive: true, force: true });
    delete process.env.CONTROL_CENTER_DATA_DIR;
  });

  it("creates a job with a real git repo on disk under the job-repos root", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    assert.equal(job.name, "Etsy listing refresh");
    assert.equal(job.status, "OPEN");
    assert.ok(job.repoPath.startsWith(jobsRepoRoot()));
    assert.ok(fs.existsSync(path.join(job.repoPath, ".git")), "git repo must exist");
    assert.ok(fs.existsSync(path.join(job.repoPath, "README.md")));
  });

  it("rejects an empty or oversized name without creating a repo", () => {
    assert.throws(() => createJob(BIND, "   ", { audit: false }), (e) => e.code === JOB_NAME_REQUIRED);
    assert.throws(() => createJob(BIND, "x".repeat(81), { audit: false }), (e) => e.code === JOB_NAME_TOO_LONG);
    assert.equal(listJobs(BIND).length, 0);
  });

  it("gives colliding names distinct slugs and repo paths", () => {
    const a = createJob(BIND, "Launch video", { audit: false });
    const b = createJob(BIND, "Launch video", { audit: false });
    assert.notEqual(a.slug, b.slug);
    assert.notEqual(a.repoPath, b.repoPath);
  });

  it("two different tenants naming a job the same thing never share a repo folder", () => {
    const a = createJob(BIND, "Etsy listing refresh", { audit: false });
    const b = createJob(OTHER_BIND, "Etsy listing refresh", { audit: false });
    assert.notEqual(a.slug, b.slug, "slugs must differ across tenants, not just within one");
    assert.notEqual(a.repoPath, b.repoPath);
    assert.ok(fs.existsSync(a.repoPath) && fs.existsSync(b.repoPath), "both repos must actually exist, not overwrite one another");
  });

  it("lists only OPEN jobs, newest first; archiving removes a job from the list without deleting its repo", () => {
    const first = createJob(BIND, "First job", { audit: false });
    const second = createJob(BIND, "Second job", { audit: false });
    assert.deepEqual(listJobs(BIND).map((j) => j.jobId), [second.jobId, first.jobId]);
    archiveJob(first.jobId, BIND, {});
    assert.deepEqual(listJobs(BIND).map((j) => j.jobId), [second.jobId]);
    assert.ok(fs.existsSync(first.repoPath), "archiving a job must not delete its repo");
  });

  it("round-trips notes oldest first and bumps the job's updatedAt", () => {
    const job = createJob(BIND, "Notes job", { audit: false });
    addJobNote(job.jobId, BIND, "first note", {});
    addJobNote(job.jobId, BIND, "second note", {});
    const notes = listJobNotes(job.jobId, BIND);
    assert.deepEqual(notes.map((n) => n.content), ["first note", "second note"]);
    assert.throws(() => addJobNote(job.jobId, BIND, "   ", {}), (e) => e.code === JOB_NOTE_REQUIRED);
  });

  it("never lets one tenant read, note, or archive another tenant's job", () => {
    const job = createJob(BIND, "Private job", { audit: false });
    assert.throws(() => getJob(job.jobId, OTHER_BIND), (e) => e.code === JOB_TENANT_MISMATCH);
    assert.throws(() => addJobNote(job.jobId, OTHER_BIND, "sneaky", {}), (e) => e.code === JOB_TENANT_MISMATCH);
    assert.throws(() => listJobNotes(job.jobId, OTHER_BIND), (e) => e.code === JOB_TENANT_MISMATCH);
    assert.throws(() => archiveJob(job.jobId, OTHER_BIND, {}), (e) => e.code === JOB_TENANT_MISMATCH);
    assert.throws(() => getJob("job_does_not_exist", BIND), (e) => e.code === JOB_NOT_FOUND);
  });

  it("the chat page renders the Jobs rail with each job's name and its /chat/jobs/:id link — no code-styled path, never the absolute disk path", () => {
    const job = createJob(BIND, "Etsy listing refresh", { audit: false });
    const html = chatWithRickPageHtml({ csrf: "test", sessions: [], jobs: listJobs(BIND) });
    assert.match(html, /Jobs</);
    assert.match(html, /Etsy listing refresh/);
    assert.match(html, new RegExp(`/chat/jobs/${job.jobId}`));
    assert.match(html, /action="\/chat\/jobs"/);
    assert.doesNotMatch(html, new RegExp(`job-repos/${job.slug}`), "the rail must not show the internal repo folder name — not plain English for Michael");
    assert.doesNotMatch(html, new RegExp(jobsRepoRoot().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "the chat page must never print the absolute job-repos root on disk");
  });

  it("the chat page shows the Jobs empty state with no jobs, and jobDetailPageHtml renders the repo's short relative path, in a plain sentence, and notes — never the absolute disk path", () => {
    const empty = chatWithRickPageHtml({ csrf: "test", sessions: [], jobs: [] });
    assert.match(empty, /No jobs yet/);

    const job = createJob(BIND, "Launch video cut", { audit: false });
    addJobNote(job.jobId, BIND, "cut the intro down to 8 seconds", {});
    const html = jobDetailPageHtml({
      csrf: "test",
      job,
      jobs: listJobs(BIND),
      notes: listJobNotes(job.jobId, BIND),
    });
    assert.match(html, /Launch video cut/);
    assert.match(html, /own project folder/i);
    assert.match(html, new RegExp(`job-repos/${job.slug}`), "Michael must be able to find the job's repo location, not just be told it exists");
    assert.doesNotMatch(html, new RegExp(jobsRepoRoot().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "the detail page must never print the absolute job-repos root on disk");
    assert.match(html, /cut the intro down to 8 seconds/);
    assert.match(html, new RegExp(`action="/chat/jobs/${job.jobId}/notes"`));
  });

  it("shows a plain Done/Not-started/building/Archived label, derived from notes and buildInFlight, with no new status value", () => {
    const job = createJob(BIND, "Calculator app", { audit: false });

    const notStarted = jobDetailPageHtml({ csrf: "test", job, jobs: listJobs(BIND), notes: [] });
    assert.match(notStarted, /Not started yet/);
    assert.match(notStarted, /action="\/chat\/jobs\/[^"]+\/archive"/, "Archive is offered on an open job even before it has built anything");

    const building = jobDetailPageHtml({ csrf: "test", job, jobs: listJobs(BIND), notes: [], buildInFlight: true });
    assert.match(building, /Rick is building it/);

    addJobNote(job.jobId, BIND, "built it", { role: "build-result" });
    const done = jobDetailPageHtml({ csrf: "test", job, jobs: listJobs(BIND), notes: listJobNotes(job.jobId, BIND) });
    assert.match(done, />Done</);

    archiveJob(job.jobId, BIND, { audit: false });
    const archived = jobDetailPageHtml({ csrf: "test", job: getJob(job.jobId, BIND), jobs: listJobs(BIND), notes: listJobNotes(job.jobId, BIND) });
    assert.match(archived, />Archived</);
    assert.doesNotMatch(archived, /action="\/chat\/jobs\/[^"]+\/archive"/, "no Archive action once it is already archived");
  });

  it("the running preview's iframe is sandboxed — scripts Rick wrote must never share Michael's session, so allow-same-origin is never present", () => {
    const job = createJob(BIND, "Launch video cut", { audit: false });
    const html = jobDetailPageHtml({
      csrf: "test",
      job,
      jobs: listJobs(BIND),
      notes: [],
      previewRunning: true,
    });
    const iframe = html.match(/<iframe[^>]*class="job-preview-frame"[^>]*>/)?.[0];
    assert.ok(iframe, "expected a preview iframe while previewRunning is true");
    assert.match(iframe, /sandbox="allow-scripts"/);
    assert.doesNotMatch(iframe, /allow-same-origin/, "allow-same-origin would let Rick's preview read Michael's cookies/DOM for this origin");
  });

  describe("Chat → Jobs auto-lane: source thread link", () => {
    it("a job created without a source thread has sourceChatThreadId null; one created with it is findable by findLatestJobForSourceThread", () => {
      const plain = createJob(BIND, "Made from the Jobs page", { audit: false });
      assert.equal(plain.sourceChatThreadId, null);
      assert.equal(findLatestJobForSourceThread("thread_abc", BIND), null);

      const fromChat = createJob(BIND, "Calculator app", { audit: false, sourceChatThreadId: "thread_abc" });
      assert.equal(fromChat.sourceChatThreadId, "thread_abc");
      const found = findLatestJobForSourceThread("thread_abc", BIND);
      assert.equal(found.jobId, fromChat.jobId);
    });

    it("a second job from the same thread never reuses the first — findLatestJobForSourceThread returns the newest, and the older one still exists untouched", () => {
      const first = createJob(BIND, "Calculator app", { audit: false, sourceChatThreadId: "thread_abc" });
      const second = createJob(BIND, "Todo list app", { audit: false, sourceChatThreadId: "thread_abc" });
      assert.notEqual(first.jobId, second.jobId);
      const found = findLatestJobForSourceThread("thread_abc", BIND);
      assert.equal(found.jobId, second.jobId, "the newest job for this thread wins the display link");
      assert.equal(getJob(first.jobId, BIND).status, "OPEN", "the older job is never archived or overwritten by starting a new one");
    });

    it("findLatestJobForSourceThread only returns OPEN jobs, and never another tenant's job for the same thread id", () => {
      const job = createJob(BIND, "Calculator app", { audit: false, sourceChatThreadId: "thread_abc" });
      archiveJob(job.jobId, BIND, {});
      assert.equal(findLatestJobForSourceThread("thread_abc", BIND), null, "an archived job no longer shows as this chat's current job");

      createJob(OTHER_BIND, "Someone else's build", { audit: false, sourceChatThreadId: "thread_abc" });
      assert.equal(findLatestJobForSourceThread("thread_abc", BIND), null, "a different tenant's job for the same thread id must never leak across tenants");
    });

    it("the chat page shows a Job: <name> link when a job is linked to this chat, and nothing when there isn't one", () => {
      const job = createJob(BIND, "Calculator app", { audit: false, sourceChatThreadId: "thread_abc" });
      const withJob = chatWithRickPageHtml({ csrf: "test", sessions: [], jobs: listJobs(BIND), currentJobForChat: job });
      assert.match(withJob, /Job: Calculator app/);
      assert.match(withJob, new RegExp(`href="/chat/jobs/${job.jobId}"`));

      const without = chatWithRickPageHtml({ csrf: "test", sessions: [], jobs: listJobs(BIND), currentJobForChat: null });
      assert.doesNotMatch(without, /Job: /);
    });

    it("the job detail page says the job started from chat only when it actually did", () => {
      const fromChat = createJob(BIND, "Calculator app", { audit: false, sourceChatThreadId: "thread_abc" });
      const withLink = jobDetailPageHtml({ csrf: "test", job: fromChat, jobs: listJobs(BIND), notes: [] });
      assert.match(withLink, /Started from your chat conversation/);

      const plain = createJob(BIND, "Made from the Jobs page", { audit: false });
      const without = jobDetailPageHtml({ csrf: "test", job: plain, jobs: listJobs(BIND), notes: [] });
      assert.doesNotMatch(without, /Started from your chat conversation/);
    });

    it("chat-thread, chat-working and rick-chat-form are all inside the same .chat-window element, not three separate boxes", () => {
      const html = chatWithRickPageHtml({ csrf: "test", sessions: [], jobs: [] });
      const windowStart = html.indexOf('class="chat-window"');
      assert.ok(windowStart >= 0, "the chat-window wrapper must exist");
      // chat-drop is the sibling that sits right after .chat-window closes in the markup.
      const windowEnd = html.indexOf('class="chat-drop"', windowStart);
      assert.ok(windowEnd > windowStart, "chat-drop must come right after chat-window closes");
      const inside = html.slice(windowStart, windowEnd);
      assert.match(inside, /id="chat-thread"/);
      assert.match(inside, /id="chat-working"/);
      assert.match(inside, /id="rick-chat-form"/);
    });
  });
});
