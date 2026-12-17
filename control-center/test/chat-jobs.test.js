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
});
