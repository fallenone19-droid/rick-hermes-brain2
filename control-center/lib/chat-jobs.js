/**
 * Jobs sidebar — named, repo-backed lanes you can click between, each with
 * its own note log.
 *
 * Deliberately NOT built on chat_threads' USER/OPS lifecycle: that table
 * enforces exactly one ACTIVE USER thread per tenant (healStrayActiveUserThreads
 * archives every other one on switch, and an ARCHIVED thread is read-only
 * forever — see chat-threads.js). Jobs need many lanes open and resumable at
 * once, so each job gets its own thread_id string for identity only (no row
 * in chat_threads, no chat_active_pointers interaction) and its own
 * chat_job_notes log instead of chat_messages. This keeps the hardened USER
 * chat send path (which already refuses a client-supplied threadId —
 * "opts.threadId is ignored for send paths") completely untouched.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getDbInternal, getSchemaVersion } from "./db.js";
import { dataDir } from "./env.js";
import { newId } from "./security.js";
import { writeAudit } from "./audit.js";
import { normalizeTenantBindKey } from "./chat-threads.js";

export const JOBS_SCHEMA_VERSION = 15;
export const JOB_NAME_REQUIRED = "JOB_NAME_REQUIRED";
export const JOB_NAME_TOO_LONG = "JOB_NAME_TOO_LONG";
export const JOB_NOT_FOUND = "JOB_NOT_FOUND";
export const JOB_TENANT_MISMATCH = "JOB_TENANT_MISMATCH";
export const JOB_REPO_INIT_FAILED = "JOB_REPO_INIT_FAILED";
export const JOB_NOTE_REQUIRED = "JOB_NOTE_REQUIRED";

export const JOB_NAME_MAX = 80;
export const JOB_NOTE_MAX = 4000;

function fail(code, detail) {
  const err = new Error(code);
  err.code = code;
  if (detail) err.detail = detail;
  return err;
}

function ensureSchema() {
  if (getSchemaVersion() < JOBS_SCHEMA_VERSION) {
    throw new Error(`CHAT_JOBS_SCHEMA_REQUIRED: need migration v${JOBS_SCHEMA_VERSION}`);
  }
}

function slugify(name) {
  const base = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "job";
}

/** Where job repos live on disk: <data dir>/job-repos/<slug>. */
export function jobsRepoRoot() {
  return path.join(dataDir(), "job-repos");
}

/**
 * Slugs are unique across ALL tenants, not just the caller's own: the repo path
 * (<data dir>/job-repos/<slug>) has no tenant segment, so two tenants naming a
 * job the same thing must never land on the same folder. Also checks the
 * folder itself (not just the database row) so a leftover directory from a
 * deleted-row-but-undeleted-folder state can't be reused either.
 */
function uniqueSlug(name) {
  const db = getDbInternal();
  const base = slugify(name);
  let slug = base;
  let n = 2;
  const taken = (s) =>
    !!db.prepare("SELECT 1 FROM chat_jobs WHERE slug = ?").get(s) || existsSync(path.join(jobsRepoRoot(), s));
  while (taken(slug)) {
    slug = `${base}-${n}`;
    n += 1;
  }
  return slug;
}

function initRepo(repoPath, name) {
  mkdirSync(repoPath, { recursive: true });
  try {
    execFileSync("git", ["init", "--quiet"], { cwd: repoPath, stdio: "ignore" });
    const readme = path.join(repoPath, "README.md");
    if (!existsSync(readme)) {
      writeFileSync(readme, `# ${name}\n\nCreated by Rick Control Center's Jobs sidebar.\n`);
    }
    execFileSync("git", ["add", "README.md"], { cwd: repoPath, stdio: "ignore" });
    execFileSync(
      "git",
      ["-c", "user.email=rick@localhost", "-c", "user.name=Rick Control Center", "commit", "--quiet", "-m", "Job created"],
      { cwd: repoPath, stdio: "ignore" },
    );
  } catch (e) {
    throw fail(JOB_REPO_INIT_FAILED, e && e.message ? String(e.message) : "git_init_failed");
  }
}

function row(r) {
  if (!r) return null;
  return {
    jobId: r.job_id,
    name: r.name,
    slug: r.slug,
    threadId: r.thread_id,
    repoPath: r.repo_path,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    sourceChatThreadId: r.source_chat_thread_id || null,
  };
}

/**
 * Create a job: validate the name, mint a slug + thread id, create a real
 * git repo on disk, and record it. Atomic enough for Stage 1 (single-writer
 * SQLite; a failed git init leaves no row behind).
 *
 * `opts.sourceChatThreadId`: the main chat thread this job was auto-started from (Chat → Jobs auto-lane), or
 * omitted/null for a job made directly from the Jobs page's own "+ New Job" form. Never reused to find-or-update
 * an existing job for that thread — a second build request from the same chat always gets its own new lane
 * (see findLatestJobForSourceThread for "which job does this chat currently point at").
 */
export function createJob(tenantBindKey, name, opts = {}) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  const trimmed = String(name || "").trim();
  if (!trimmed) throw fail(JOB_NAME_REQUIRED);
  if (trimmed.length > JOB_NAME_MAX) throw fail(JOB_NAME_TOO_LONG);

  const slug = uniqueSlug(trimmed);
  const jobId = newId("job");
  const threadId = newId("job_thr");
  const repoPath = path.join(jobsRepoRoot(), slug);
  const sourceChatThreadId = typeof opts.sourceChatThreadId === "string" && opts.sourceChatThreadId ? opts.sourceChatThreadId : null;
  initRepo(repoPath, trimmed);

  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO chat_jobs (
         job_id, tenant_bind_key, name, slug, thread_id, repo_path, status, created_at, updated_at, source_chat_thread_id
       ) VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)`,
    )
    .run(jobId, bind, trimmed, slug, threadId, repoPath, now, now, sourceChatThreadId);

  if (opts.audit !== false) {
    writeAudit({
      actor: opts.auditOpts?.actor || "michael",
      action: "CHAT_JOB_CREATED",
      target: jobId,
      detail: `slug=${slug}|bind=${bind}`,
      ip: opts.auditOpts?.ip || "",
      tenantContext: opts.auditOpts?.tenantContext,
      allowLegacyUnbound: opts.auditOpts?.allowLegacyUnbound,
    });
  }
  return row(getDbInternal().prepare("SELECT * FROM chat_jobs WHERE job_id = ?").get(jobId));
}

/** Open jobs for the sidebar, newest first. */
export function listJobs(tenantBindKey) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  return getDbInternal()
    .prepare(
      "SELECT * FROM chat_jobs WHERE tenant_bind_key = ? AND status = 'OPEN' ORDER BY created_at DESC",
    )
    .all(bind)
    .map(row);
}

/**
 * Open jobs whose newest build-related note is a build REQUEST with no result after it, with the tenant that owns each. At server start
 * nothing is running yet, so each of these is a build that the restart (or a crash) cut off; job-builder-api.js recoverInterruptedBuilds
 * tells the person. Plain notes (role "note") are ignored; questions Rick is waiting on (role "clarify-questions") are not interrupted builds.
 */
export function listInterruptedBuildJobs() {
  ensureSchema();
  return getDbInternal()
    .prepare(
      `SELECT j.*, (SELECT n.role FROM chat_job_notes n WHERE n.job_id = j.job_id AND n.role != 'note' ORDER BY n.created_at DESC, n.rowid DESC LIMIT 1) AS last_role
       FROM chat_jobs j WHERE j.status = 'OPEN'`,
    )
    .all()
    .filter((r) => r.last_role === "build-request")
    .map((r) => ({ job: row(r), tenantBindKey: r.tenant_bind_key }));
}

/**
 * The job a main chat thread currently points at: the newest OPEN job whose sourceChatThreadId is this thread,
 * or null if this chat never auto-started one (or every job it started is archived). Read-only — never creates
 * or reuses a job; a new build request from the same chat always gets its own fresh lane via createJob.
 */
export function findLatestJobForSourceThread(sourceChatThreadId, tenantBindKey) {
  ensureSchema();
  if (typeof sourceChatThreadId !== "string" || !sourceChatThreadId) return null;
  const bind = normalizeTenantBindKey(tenantBindKey);
  const r = getDbInternal()
    .prepare(
      "SELECT * FROM chat_jobs WHERE source_chat_thread_id = ? AND tenant_bind_key = ? AND status = 'OPEN' ORDER BY created_at DESC, rowid DESC LIMIT 1",
    )
    .get(sourceChatThreadId, bind);
  return row(r);
}

/** One job the caller's tenant owns, or throws JOB_NOT_FOUND / JOB_TENANT_MISMATCH. */
export function getJob(jobId, tenantBindKey) {
  ensureSchema();
  const bind = normalizeTenantBindKey(tenantBindKey);
  const r = getDbInternal().prepare("SELECT * FROM chat_jobs WHERE job_id = ?").get(jobId);
  if (!r) throw fail(JOB_NOT_FOUND);
  if (normalizeTenantBindKey(r.tenant_bind_key) !== bind) throw fail(JOB_TENANT_MISMATCH);
  return row(r);
}

/** Soft-close a job (keeps its repo and notes; just leaves the open list). */
export function archiveJob(jobId, tenantBindKey, opts = {}) {
  ensureSchema();
  getJob(jobId, tenantBindKey); // tenant + existence check
  const now = new Date().toISOString();
  getDbInternal()
    .prepare("UPDATE chat_jobs SET status = 'ARCHIVED', updated_at = ? WHERE job_id = ?")
    .run(now, jobId);
  writeAudit({
    actor: opts.auditOpts?.actor || "michael",
    action: "CHAT_JOB_ARCHIVED",
    target: jobId,
    ip: opts.auditOpts?.ip || "",
    tenantContext: opts.auditOpts?.tenantContext,
    allowLegacyUnbound: opts.auditOpts?.allowLegacyUnbound,
  });
}

/** Roles a note may carry. "note" (Michael's own, the default) plus the two Level 2 build-turn transcript rows and the questions Rick asked before building (clarify.ts). */
export const JOB_NOTE_ROLES = new Set(["note", "build-request", "build-result", "clarify-questions"]);

/** Append a note to a job's log. `opts.role` defaults to "note" (a Michael-written note); see JOB_NOTE_ROLES. */
export function addJobNote(jobId, tenantBindKey, content, opts = {}) {
  ensureSchema();
  getJob(jobId, tenantBindKey); // tenant + existence check
  const trimmed = String(content || "").trim();
  if (!trimmed) throw fail(JOB_NOTE_REQUIRED);
  const role = JOB_NOTE_ROLES.has(opts.role) ? opts.role : "note";
  const noteId = newId("job_note");
  const now = new Date().toISOString();
  getDbInternal()
    .prepare(
      `INSERT INTO chat_job_notes (note_id, job_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)`,
    )
    .run(noteId, jobId, role, trimmed.slice(0, JOB_NOTE_MAX), now);
  getDbInternal().prepare("UPDATE chat_jobs SET updated_at = ? WHERE job_id = ?").run(now, jobId);
  writeAudit({
    actor: opts.auditOpts?.actor || "michael",
    action: "CHAT_JOB_NOTE_ADDED",
    target: jobId,
    ip: opts.auditOpts?.ip || "",
    tenantContext: opts.auditOpts?.tenantContext,
    allowLegacyUnbound: opts.auditOpts?.allowLegacyUnbound,
  });
  return { noteId, jobId, content: trimmed.slice(0, JOB_NOTE_MAX), createdAt: now };
}

/** A job's notes, oldest first. */
export function listJobNotes(jobId, tenantBindKey, limit = 200) {
  ensureSchema();
  getJob(jobId, tenantBindKey); // tenant + existence check
  return getDbInternal()
    .prepare(
      "SELECT * FROM chat_job_notes WHERE job_id = ? ORDER BY created_at ASC LIMIT ?",
    )
    .all(jobId, Math.max(1, Math.min(1000, Number(limit) || 200)))
    .map((r) => ({ noteId: r.note_id, jobId: r.job_id, role: r.role, content: r.content, createdAt: r.created_at }));
}
