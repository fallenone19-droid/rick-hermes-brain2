// A spare copy of each of Rick's repos, refreshed before his chat tools run.
//
// Why: the chat tools are free on purpose, and the short list of refused commands in rick-security-tools.js is a
// seat belt that another spelling of the same command gets past. So the promise is recovery, not prevention:
// if a repo or its .git folder is lost, every commit, every branch and the uncommitted edits to tracked files as
// of the last refresh can be cloned back from the spare copy.
// What it does not save: files git does not track, and anything changed after the last refresh. The spare copies
// sit on the same PC under the same user, so a command aimed at them can remove them too.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DEFAULT_REPOS = ["/home/omni/rick-dev", "/home/omni/rick-hermes-brain2", "/home/omni/rick-canonical-runtime"];
const MIN_INTERVAL_MS = 10 * 60 * 1000;

function git(args, opts = {}) {
  return new Promise((resolve) => {
    execFile("git", args, { timeout: 120_000, maxBuffer: 4 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || "").trim(), stderr: String(stderr || "").trim() });
    });
  });
}

export function backupConfig(env = process.env) {
  const repos = (env.RICK_BACKUP_REPOS ? String(env.RICK_BACKUP_REPOS).split(":") : DEFAULT_REPOS).map((s) => s.trim()).filter(Boolean);
  return { repos, dir: env.RICK_REPO_BACKUP_DIR || "/home/omni/rick-repo-backups", minIntervalMs: MIN_INTERVAL_MS };
}

/** The repo a file or folder belongs to, or null. */
export async function repoRootOf(p) {
  let dir = p;
  try {
    if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir);
  } catch {
    dir = path.dirname(dir);
  }
  if (!fs.existsSync(dir)) return null;
  const r = await git(["-C", dir, "rev-parse", "--show-toplevel"]);
  return r.ok && r.stdout ? r.stdout : null;
}

async function backupOne(repo, dir) {
  if (!fs.existsSync(path.join(repo, ".git"))) return { repo, ok: false, why: "not a repo" };
  const mirror = path.join(dir, `${path.basename(repo)}.git`);
  if (!fs.existsSync(mirror)) {
    fs.mkdirSync(dir, { recursive: true });
    const init = await git(["init", "-q", "--bare", mirror]);
    if (!init.ok) return { repo, ok: false, why: "could not make the spare copy" };
  }
  // Keep what is not on a branch: where HEAD is, and the uncommitted edits to tracked files.
  const head = await git(["-C", repo, "rev-parse", "-q", "--verify", "HEAD"]);
  if (head.ok && head.stdout) await git(["-C", repo, "update-ref", "refs/rick-backup/head", head.stdout]);
  const wip = await git(["-C", repo, "-c", "user.name=Rick backup", "-c", "user.email=rick-backup@local", "stash", "create"]);
  if (wip.ok && wip.stdout) await git(["-C", repo, "update-ref", "refs/rick-backup/uncommitted", wip.stdout]);
  const fetch = await git(["-C", mirror, "fetch", "-q", "--no-tags", repo, "+refs/heads/*:refs/heads/*", "+refs/tags/*:refs/tags/*", "+refs/rick-backup/*:refs/rick-backup/*"]);
  // A clone of the spare copy checks out the branch the repo was on.
  const branch = await git(["-C", repo, "symbolic-ref", "-q", "HEAD"]);
  if (fetch.ok && branch.ok && branch.stdout) await git(["-C", mirror, "symbolic-ref", "HEAD", branch.stdout]);
  return fetch.ok ? { repo, ok: true, mirror } : { repo, ok: false, why: fetch.stderr.slice(0, 200) || "fetch failed" };
}

let running = null;

/**
 * Refresh the spare copies when the last refresh is older than ten minutes. Never throws and never blocks a tool
 * call on a failure: the result says which repos were saved. `extraRepos` adds repos beyond the standing list.
 */
export async function backupReposIfDue(opts = {}) {
  const cfg = { ...backupConfig(opts.env), ...(opts.config || {}) };
  const now = opts.now ?? Date.now();
  const stamp = path.join(cfg.dir, "last-backup.json");
  const repos = [...new Set([...cfg.repos, ...(opts.extraRepos || [])])];
  let last = null;
  try {
    last = JSON.parse(fs.readFileSync(stamp, "utf8"));
  } catch {
    /* first run */
  }
  const covered = last && repos.every((r) => (last.saved || []).includes(r) || !fs.existsSync(path.join(r, ".git")));
  if (!opts.force && covered && now - Number(last.at || 0) < cfg.minIntervalMs) return { ran: false, saved: last.saved || [] };
  if (running) return running;
  running = (async () => {
    const results = [];
    for (const r of repos) {
      try {
        // eslint-disable-next-line no-await-in-loop
        results.push(await backupOne(r, cfg.dir));
      } catch (e) {
        results.push({ repo: r, ok: false, why: String(e?.message || e).slice(0, 200) });
      }
    }
    const saved = results.filter((r) => r.ok).map((r) => r.repo);
    try {
      fs.mkdirSync(cfg.dir, { recursive: true });
      fs.writeFileSync(stamp, JSON.stringify({ at: now, saved, failed: results.filter((r) => !r.ok) }, null, 1));
      fs.writeFileSync(
        path.join(cfg.dir, "HOW-TO-RESTORE.txt"),
        "Each <name>.git folder here is a spare copy of one of Rick's repos.\nTo get a repo back:   git clone <this folder>/<name>.git <new folder>\nUncommitted edits as of the last refresh:   git -C <new folder> fetch origin refs/rick-backup/uncommitted && git -C <new folder> stash apply FETCH_HEAD\n",
      );
    } catch {
      /* the copies themselves are what matters */
    }
    return { ran: true, saved, failed: results.filter((r) => !r.ok) };
  })();
  try {
    return await running;
  } finally {
    running = null;
  }
}
