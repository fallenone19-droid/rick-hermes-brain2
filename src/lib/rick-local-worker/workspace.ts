/** The agent works on a COPY of the repo that is its own tiny git repository (no link to the real .git, no remote). Its result comes back as a patch. */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Every git call here runs with hooks switched off: a hook in the tree is code the agent could have written. */
const run = (cwd: string, args: string[], input?: string | Buffer) => spawnSync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd, encoding: "utf8", input, maxBuffer: 256 * 1024 * 1024 });

/** `git archive` of the ref into dest, then a fresh repo with one base commit. node_modules is a link to the real one and is kept out of the patch. */
export function exportRepo(repo: string, ref: string, dest: string): { baseSha: string } {
  fs.mkdirSync(dest, { recursive: true });
  const tar = spawnSync("git", ["archive", "--format=tar", ref], { cwd: repo, maxBuffer: 1024 * 1024 * 1024 });
  if (tar.status !== 0) throw new Error(`git archive failed: ${String(tar.stderr).slice(0, 200)}`);
  const x = spawnSync("tar", ["-x", "-C", dest], { input: tar.stdout, maxBuffer: 1024 * 1024 * 1024 });
  if (x.status !== 0) throw new Error(`tar failed: ${String(x.stderr).slice(0, 200)}`);
  for (const a of [["init", "-q", "-b", "agent"], ["config", "user.email", "agent@local"], ["config", "user.name", "local agent"], ["config", "commit.gpgsign", "false"]]) run(dest, a);
  // node_modules is a link to the real one; .aider* is Aider's own chat history and tag cache. None of it belongs in the patch.
  fs.appendFileSync(path.join(dest, ".git", "info", "exclude"), "node_modules\n.aider*\n");
  const nm = path.join(repo, "node_modules");
  // linked to the REAL folder: the box hides /tmp and /home, so a link that goes through the repo's own path would point at nothing
  if (fs.existsSync(nm) && !fs.existsSync(path.join(dest, "node_modules"))) fs.symlinkSync(fs.realpathSync(nm), path.join(dest, "node_modules"), "dir");
  run(dest, ["add", "-A"]);
  const c = run(dest, ["commit", "-q", "-m", "base", "--allow-empty"]);
  if (c.status !== 0) throw new Error(`base commit failed: ${(c.stderr || "").slice(0, 200)}`);
  return { baseSha: run(dest, ["rev-parse", "HEAD"]).stdout.trim() };
}

/** Everything the agent changed since the base (new, edited, deleted, binary), as one patch, and the list of files. */
export function agentPatch(dest: string, baseSha: string): { patch: string; files: Array<{ status: string; path: string }>; addedLines: number; stats: Record<string, { added: number; removed: number }> } {
  run(dest, ["add", "-A"]);
  const patch = run(dest, ["diff", "--binary", "--cached", "--no-color", baseSha]).stdout;
  const files = run(dest, ["diff", "--cached", "--name-status", "--no-renames", baseSha]).stdout.split("\n").filter(Boolean).map((l) => {
    const [status, ...rest] = l.split("\t");
    return { status: status![0]!, path: rest.join("\t") };
  });
  const stats: Record<string, { added: number; removed: number }> = {};
  for (const l of run(dest, ["diff", "--cached", "--numstat", "--no-renames", baseSha]).stdout.split("\n").filter(Boolean)) {
    const [a, r, ...rest] = l.split("\t");
    stats[rest.join("\t")] = { added: Number(a) || 0, removed: Number(r) || 0 };
  }
  const addedLines = Object.values(stats).reduce((s, x) => s + x.added, 0);
  return { patch, files, addedLines, stats };
}

/** A real worktree of the real repo on a new branch from ref, with node_modules linked so the tests can run. */
export function makeWorktree(repo: string, branch: string, dest: string, ref: string): void {
  const r = run(repo, ["worktree", "add", "-q", "-b", branch, dest, ref]);
  if (r.status !== 0) throw new Error(`git worktree add failed: ${(r.stderr || "").slice(0, 200)}`);
  const nm = path.join(repo, "node_modules");
  if (fs.existsSync(nm) && !fs.existsSync(path.join(dest, "node_modules"))) fs.symlinkSync(fs.realpathSync(nm), path.join(dest, "node_modules"), "dir");
}

export function applyPatch(worktree: string, patch: string): { ok: boolean; error: string } {
  if (!patch.trim()) return { ok: true, error: "" };
  const r = run(worktree, ["apply", "--binary", "--whitespace=nowarn", "-"], patch);
  return r.status === 0 ? { ok: true, error: "" } : { ok: false, error: (r.stderr || "").slice(0, 300) };
}

export function resetWorktree(worktree: string, ref: string): void {
  run(worktree, ["reset", "-q", "--hard", ref]);
  run(worktree, ["clean", "-q", "-fd", "-e", "node_modules"]);
}

export function removeWorktree(repo: string, dest: string): void {
  run(repo, ["worktree", "remove", "--force", dest]);
}

export function commitAll(worktree: string, message: string): string {
  run(worktree, ["add", "-A", "--", ".", ":(exclude)node_modules"]);
  const c = run(worktree, ["-c", "user.name=Rick local worker", "-c", "user.email=local-worker@rick.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", message]);
  if (c.status !== 0) throw new Error(`commit failed: ${(c.stderr || c.stdout || "").slice(0, 200)}`);
  return run(worktree, ["rev-parse", "HEAD"]).stdout.trim();
}
