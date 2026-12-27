/**
 * Job receipts (Michael, 2026-12-20): one small file per job in a folder BOTH assistants can reach, so Rick and Morty
 * never work on the same job. Each runs its own server with its own database, so the receipts cannot live in either one.
 *
 * A receipt says what the job is, who has it and where it stands:
 *   in_progress -> completed -> at_inspector -> (sent_back -> in_progress -> at_inspector)* -> passed | needs_michael
 * "Read before starting" is not left to the model: claimJob() is called by the code that creates a job, and it refuses
 * when the other assistant holds a job with the same or a very similar name. A receipt whose owner went quiet for an hour
 * while "in progress" is marked stale, which releases it and shows it to Michael.
 *
 * No dependencies. Writes are atomic (temp file + rename) and a claim holds a lock folder, so two servers checking at
 * the same moment cannot both win.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveRickVaultPath } from "./vault-session-context.js";

export const ACTIVE_STATUSES = new Set(["in_progress", "waiting", "at_inspector", "sent_back"]);
export const STATUS_LABELS = {
  in_progress: "In progress",
  waiting: "Waiting for Michael's answers",
  completed: "Completed (not inspected)",
  at_inspector: "At the Inspector",
  sent_back: "Sent back to fix",
  passed: "Passed inspection",
  needs_michael: "Needs Michael",
  stale: "Went quiet (released)",
  stopped: "Stopped",
};
/** An "in progress" receipt with no sign of life for this long is released. A build turn is killed at 50 minutes. */
export const STALE_AFTER_MS = 60 * 60_000;
const LOCK_STALE_MS = 15_000;
const SIMILAR = 0.6;
const FILLER = new Set("a an the and or for of to in on with my me app application program tool simple basic small little new please build make create that this it".split(" "));

/** Who this server is: "morty" or "rick". Set by the start script; Rick is the default. */
export function assistantId(env = process.env) {
  const v = String(env.ASSISTANT_ID || "").trim().toLowerCase();
  return /^[a-z][a-z0-9-]{1,20}$/.test(v) ? v : "rick";
}
export const assistantName = (id) => id.charAt(0).toUpperCase() + id.slice(1);

/** The shared folder. Outside OneDrive on purpose: a syncing folder can duplicate or delay the lock and the receipts. */
export function sharedDir(env = process.env) {
  if (env.RICK_MORTY_SHARED_DIR) return env.RICK_MORTY_SHARED_DIR;
  // Under `node --test` nothing may touch the real shared folder: a test that forgot to set one gets a throwaway.
  if (env.NODE_TEST_CONTEXT) return testSharedDir();
  if (env.LOCALAPPDATA) return path.join(env.LOCALAPPDATA, "rick-morty-shared");
  if (process.platform === "win32") return path.join(os.homedir(), "AppData", "Local", "rick-morty-shared");
  // WSL: the Windows user is the one who has Rick's Hermes home (%LOCALAPPDATA%\hermes); the shared folder sits beside it.
  const local = windowsLocalAppData(env.RICK_WINDOWS_USERS_DIR || "/mnt/c/Users");
  return local ? path.join(local, "rick-morty-shared") : path.join(os.homedir(), ".rick-morty-shared");
}
/** One fresh, empty folder per test process, removed when the process ends: a test never sees receipts another run left behind. */
let testDir = null;
function testSharedDir() {
  if (!testDir) {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-morty-shared-test-"));
    const made = testDir;
    process.once("exit", () => {
      try {
        fs.rmSync(made, { recursive: true, force: true });
      } catch {
        /* nothing to clean */
      }
    });
  }
  return testDir;
}
/** From WSL: the AppData\Local folder of the Windows user who has a Hermes home. Null when there is none (not WSL, or no Rick). */
export function windowsLocalAppData(usersDir) {
  let users = [];
  try {
    users = fs.readdirSync(usersDir).sort();
  } catch {
    return null;
  }
  for (const u of users) {
    const local = path.join(usersDir, u, "AppData", "Local");
    if (fs.existsSync(path.join(local, "hermes"))) return local;
  }
  return null;
}
const receiptsDir = (dir) => path.join(dir, "receipts");
const fileFor = (dir, owner, jobId) => path.join(receiptsDir(dir), `${owner}--${String(jobId).replace(/[^A-Za-z0-9_.-]/g, "_")}.json`);

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, file);
}
function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/** The words that make a job that job: "Build me a simple tip calculator app" and "Tip calculator" are the same job. */
export function jobKey(name) {
  return [...new Set(String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !FILLER.has(w)).map((w) => (w.length > 4 ? w.replace(/s$/, "") : w)))].sort();
}
export function sameJob(a, b) {
  const x = jobKey(a);
  const y = jobKey(b);
  if (!x.length || !y.length) return false;
  const both = x.filter((w) => y.includes(w)).length;
  return both / new Set([...x, ...y]).size >= SIMILAR || (both === Math.min(x.length, y.length) && both >= 2);
}

function withLock(dir, fn) {
  const lock = path.join(dir, "claim.lock");
  fs.mkdirSync(dir, { recursive: true });
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch {
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) fs.rmdirSync(lock); // its holder died
      } catch {
        /* someone else just released it */
      }
      if (Date.now() > deadline) throw Object.assign(new Error("JOB_RECEIPTS_BUSY"), { code: "JOB_RECEIPTS_BUSY" });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
  try {
    return fn();
  } finally {
    try {
      fs.rmdirSync(lock);
    } catch {
      /* already gone */
    }
  }
}

/** Every receipt, newest first. A quiet "in progress" receipt is marked stale here, so any reader releases it. */
export function listReceipts(opts = {}) {
  const dir = opts.dir || sharedDir();
  const now = opts.now || new Date();
  let names = [];
  try {
    names = fs.readdirSync(receiptsDir(dir)).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  const out = [];
  for (const n of names) {
    const r = readJson(path.join(receiptsDir(dir), n));
    if (!r || !r.owner || !r.jobId) continue;
    if (r.status === "in_progress" && now.getTime() - new Date(r.heartbeatAt || r.updatedAt).getTime() > STALE_AFTER_MS) {
      r.status = "stale";
      r.line = `No sign of life since ${r.heartbeatAt || r.updatedAt}; released so the job is not blocked.`;
      r.updatedAt = now.toISOString();
      try {
        writeAtomic(path.join(receiptsDir(dir), n), `${JSON.stringify(r, null, 1)}\n`);
      } catch {
        /* read-only reader: still report it as stale */
      }
    }
    out.push(r);
  }
  return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

/** The other assistant's live receipt for this job, or null. */
export function heldByOther(name, opts = {}) {
  const me = opts.owner || assistantId();
  return listReceipts(opts).find((r) => r.owner !== me && ACTIVE_STATUSES.has(r.status) && sameJob(r.name, name)) || null;
}

/**
 * Claim a job before it is created. Refused when the other assistant has it; the refusal names who and since when.
 * @returns {{ ok: true, claimId: string } | { ok: false, heldBy: object, message: string }}
 */
export function claimJob(name, opts = {}) {
  const dir = opts.dir || sharedDir();
  const owner = opts.owner || assistantId();
  const now = opts.now || new Date();
  return withLock(dir, () => {
    const held = heldByOther(name, { dir, owner, now });
    if (held) {
      return { ok: false, heldBy: held, message: `${assistantName(held.owner)} already has this job: "${held.name}" (${STATUS_LABELS[held.status] || held.status}, since ${held.createdAt}). I left it alone so we do not both work on it.` };
    }
    const claimId = `claim_${now.getTime().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const receipt = { schemaVersion: 1, owner, jobId: claimId, name: String(name).slice(0, 200), status: "in_progress", round: 0, repoPath: null, threadId: null, createdAt: now.toISOString(), updatedAt: now.toISOString(), heartbeatAt: now.toISOString(), line: "Claimed; the job is being set up." };
    writeAtomic(fileFor(dir, owner, claimId), `${JSON.stringify(receipt, null, 1)}\n`);
    return { ok: true, claimId };
  });
}

/** Give a claim its real job id (the claim is made before the job row exists). */
export function bindClaim(claimId, job, opts = {}) {
  const dir = opts.dir || sharedDir();
  const owner = opts.owner || assistantId();
  const r = readJson(fileFor(dir, owner, claimId));
  if (!r) return upsertReceipt(job, { ...opts, status: "in_progress" });
  const next = { ...r, jobId: job.jobId, name: job.name, repoPath: job.repoPath || null, threadId: job.sourceChatThreadId || null };
  writeAtomic(fileFor(dir, owner, job.jobId), `${JSON.stringify(next, null, 1)}\n`);
  try {
    fs.rmSync(fileFor(dir, owner, claimId));
  } catch {
    /* already replaced */
  }
  writeBoard(dir, opts);
  return next;
}

export function getReceipt(jobId, opts = {}) {
  return readJson(fileFor(opts.dir || sharedDir(), opts.owner || assistantId(), jobId));
}

/** Create or update this assistant's receipt for a job. Only the owner's own file is ever written. */
export function upsertReceipt(job, patch = {}) {
  const { dir: d, owner: o, now: n, ...fields } = patch;
  const dir = d || sharedDir();
  const owner = o || assistantId();
  const now = n || new Date();
  const prev = readJson(fileFor(dir, owner, job.jobId));
  const next = {
    schemaVersion: 1,
    owner,
    jobId: job.jobId,
    name: job.name || prev?.name || "",
    status: "in_progress",
    round: 0,
    repoPath: job.repoPath || prev?.repoPath || null,
    threadId: job.sourceChatThreadId || prev?.threadId || null,
    createdAt: prev?.createdAt || now.toISOString(),
    line: "",
    ...(prev || {}),
    ...fields,
    updatedAt: now.toISOString(),
    heartbeatAt: now.toISOString(),
  };
  writeAtomic(fileFor(dir, owner, job.jobId), `${JSON.stringify(next, null, 1)}\n`);
  writeBoard(dir, { now });
  return next;
}

/**
 * Michael's Delete button on the Jobs page (2026-12-27): takes this assistant's receipt for a job off the shared board.
 * Only the owner's own file is removed; the job's folder, its chat and the other assistant's receipts are not touched.
 */
export function deleteReceipt(jobId, opts = {}) {
  const dir = opts.dir || sharedDir();
  const file = fileFor(dir, opts.owner || assistantId(), jobId);
  if (!fs.existsSync(file)) return false;
  fs.rmSync(file, { force: true });
  writeBoard(dir, { now: opts.now });
  return true;
}

/** "Still working": keeps an in-progress receipt from going stale during a long build. */
export function heartbeat(jobId, opts = {}) {
  const dir = opts.dir || sharedDir();
  const file = fileFor(dir, opts.owner || assistantId(), jobId);
  const r = readJson(file);
  if (!r) return;
  r.heartbeatAt = (opts.now || new Date()).toISOString();
  try {
    writeAtomic(file, `${JSON.stringify(r, null, 1)}\n`);
  } catch {
    /* the next beat tries again */
  }
}

/** A readable board for Michael: RECEIPTS.md in the shared folder, copied into the Obsidian vault when it is there. */
export function boardMarkdown(receipts, now = new Date()) {
  const rows = receipts.map((r) => `| ${assistantName(r.owner)} | ${String(r.name).replace(/\|/g, "/")} | ${STATUS_LABELS[r.status] || r.status} | ${r.round || 0} | ${String(r.updatedAt).slice(0, 16).replace("T", " ")} | ${String(r.line || "").replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 140)} |`);
  return `# Job receipts\n\nWritten by Rick and Morty. Updated ${now.toISOString().slice(0, 16).replace("T", " ")} UTC. Do not edit: it is rewritten on every change.\n\n| Who | Job | Status | Inspections | Updated (UTC) | Latest |\n|---|---|---|---|---|---|\n${rows.join("\n") || "| | No jobs yet | | | | |"}\n`;
}
/** The vault copy is only for the real shared folder: a test, or a server pointed at some other folder, never writes into Michael's vault. */
export function vaultJobsDir(env = process.env) {
  if (!env.RICK_VAULT_PATH && (env.NODE_TEST_CONTEXT || env.RICK_MORTY_SHARED_DIR)) return null;
  const root = env.RICK_VAULT_PATH ? (fs.existsSync(env.RICK_VAULT_PATH) ? env.RICK_VAULT_PATH : null) : resolveRickVaultPath(); // the same vault the rest of the Control Center reads
  return root ? path.join(root, "02 Current State", "Jobs") : null;
}
function writeBoard(dir, opts = {}) {
  try {
    const md = boardMarkdown(listReceipts({ dir, now: opts.now }), opts.now);
    writeAtomic(path.join(dir, "RECEIPTS.md"), md);
    const vault = opts.vaultDir === undefined ? (dir === sharedDir() ? vaultJobsDir() : null) : opts.vaultDir;
    if (vault) writeAtomic(path.join(vault, "RECEIPTS.md"), md);
  } catch {
    /* the board is a convenience; the receipts themselves are the record */
  }
}

/** A few lines for the chat prompt, so each assistant sees what the other is doing before it answers. */
export function receiptsForPrompt(opts = {}) {
  const me = opts.owner || assistantId();
  const live = listReceipts(opts).filter((r) => ACTIVE_STATUSES.has(r.status) || Date.now() - new Date(r.updatedAt).getTime() < 24 * 3_600_000).slice(0, 12);
  if (!live.length) return "";
  return `Job receipts (shared by Rick and Morty; a job another assistant holds is NOT yours to work on, say who has it instead):\n${live.map((r) => `- ${r.owner === me ? "yours" : assistantName(r.owner) + "'s"}: "${r.name}" — ${STATUS_LABELS[r.status] || r.status}`).join("\n")}`;
}
