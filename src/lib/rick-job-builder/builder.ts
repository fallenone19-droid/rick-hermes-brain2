/**
 * Level 2 (Michael, 2026-12-17): Rick writes real code for one Job, inside a sandbox, using Rick's OWN model
 * (gpt-oss:120b via Ollama Cloud) — never Claude or Cursor, so the transcript stays usable training data for Rick.
 *
 * No Inspector/gate for this: a turn can only write inside the ONE job's own already-isolated repo (containment.ts),
 * which is the sandbox boundary itself. The gate still applies to this feature's own code landing on main, and
 * would apply again to anything later promoted OUT of a job's repo into a real product or onto a wider audience —
 * promotion is not built here.
 *
 * Reuses the local-workers pilot's sandbox primitives (bubblewrap, no network, nothing inherited) and Aider
 * wrapper almost unchanged; the only new parts are the Ollama Cloud relay (cloud-relay.ts) and writing straight
 * into the job's own repo instead of an exported copy (there is no patch to apply back: the job's repo IS the
 * workspace, and it already has its own throwaway git history with no remote).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { aiderArgs, aiderEnv, aiderModelSettings } from "../rick-local-worker/aider";
import { runInSandbox } from "../rick-local-worker/agent";
import { BOX_SOCKET, IN_BOX_RELAY } from "../rick-local-worker/relay";
import { agentEnv, bwrapAvailable, checkEnv } from "../rick-local-worker/sandbox";
import { assertContainedJobRepo } from "./containment";
import { startCloudModelRelay } from "./cloud-relay";

export const JOB_BUILDER_MODEL = "gpt-oss:120b";
export const JOB_BUILDER_VENV_DIR = path.join(os.homedir(), ".rick-toolkit", "venvs", "code");
export const JOB_BUILDER_MAX_MINUTES = 10;
export const JOB_BUILDER_MAX_ADDED_LINES = 4000;
/** Arbitrary; meaningful only inside the box's own isolated network namespace (--unshare-net). */
const IN_BOX_RELAY_PORT = 11535;

export type BuildTurnRefusalReason =
  | "bwrap_unavailable"
  | "ollama_api_key_not_configured"
  | "instruction_required"
  | "change_too_large";

export type BuildTurnResult =
  | { ok: true; exitCode: number | null; timedOut: boolean; filesChanged: Array<{ status: string; path: string }>; addedLines: number; tail: string; commitSha: string | null }
  | { ok: false; refusalReason: BuildTurnRefusalReason; detail: string };

const GIT_HOST_TIMEOUT_MS = 60_000;

/**
 * Every host-side git call on a job repo the sandboxed agent just had write access to. `-c core.hooksPath`/`core.fsmonitor`
 * are belt-and-suspenders; the real wall is `restoreGitConfig` below, which wipes anything the agent wrote into
 * .git/config (a hook path, a diff/merge driver, core.pager, core.fsmonitor — all ways .git/config can make a plain
 * `git add`/`git diff`/`git commit` run an arbitrary command) before any of these run.
 */
function git(cwd: string, args: string[]) {
  return spawnSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: GIT_HOST_TIMEOUT_MS,
  });
}

/** Snapshots .git/config so it can be put back exactly as it was before the sandboxed agent touched the repo. Exported for tests. */
export function snapshotGitConfig(repoPath: string): string {
  return fs.readFileSync(path.join(repoPath, ".git", "config"), "utf8");
}

/**
 * Puts .git/config back before any host git call trusts it — defense in depth on top of .git being ro-bound in
 * the box below (so the agent should never be able to touch it in the first place). Never follows a symlink: if
 * the path is anything other than a plain file (including a symlink pointed outside the repo), it is removed
 * first, so the write always creates a fresh regular file rather than clobbering whatever a symlink points at.
 * Exported for tests.
 */
export function restoreGitConfig(repoPath: string, snapshot: string): void {
  const configPath = path.join(repoPath, ".git", "config");
  let isPlainFile = false;
  try {
    isPlainFile = fs.lstatSync(configPath).isFile();
  } catch {
    isPlainFile = false;
  }
  if (!isPlainFile) fs.rmSync(configPath, { force: true });
  fs.writeFileSync(configPath, snapshot, { encoding: "utf8", flag: isPlainFile ? "w" : "wx" });
}

export type RunBuildTurnOpts = {
  /** The job's repo path exactly as chat-jobs.js stored it (chat-jobs.js's `createJob`/`getJob`). */
  repoPath: string;
  /** chat-jobs.js's `jobsRepoRoot()` — the only folder a build turn is ever allowed to touch inside. */
  jobsRepoRoot: string;
  instruction: string;
  /** Defaults to process.env.OLLAMA_API_KEY (same source Rick's own chat uses) — injected for tests only. */
  apiKey?: string;
};

/** One turn: Rick (gpt-oss:120b, sandboxed) edits the job's own repo per `instruction`, then the host commits the result. */
export async function runBuildTurn(opts: RunBuildTurnOpts): Promise<BuildTurnResult> {
  const instruction = String(opts.instruction || "").trim();
  if (!instruction) return { ok: false, refusalReason: "instruction_required", detail: "no instruction given" };

  const repoPath = assertContainedJobRepo(opts.repoPath, opts.jobsRepoRoot);
  if (!bwrapAvailable()) {
    return { ok: false, refusalReason: "bwrap_unavailable", detail: "the sandbox (bubblewrap) is not available on this machine; refusing to run the agent unsandboxed" };
  }
  const apiKey = (opts.apiKey ?? process.env.OLLAMA_API_KEY ?? "").trim();
  if (!apiKey) {
    return { ok: false, refusalReason: "ollama_api_key_not_configured", detail: "OLLAMA_API_KEY is not configured in this process" };
  }

  // Hooks off, persistently: a hook in a job's repo would be code Rick's own sandboxed agent wrote.
  git(repoPath, ["config", "core.hooksPath", "/dev/null"]);
  git(repoPath, ["config", "core.fsmonitor", "false"]);
  const baseSha = git(repoPath, ["rev-parse", "HEAD"]).stdout.trim();
  const gitConfigSnapshot = snapshotGitConfig(repoPath);

  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-home-"));
  try {
    const messageFile = path.join(homeDir, "task.txt");
    const settingsFile = path.join(homeDir, "model-settings.yml");
    fs.writeFileSync(messageFile, instruction, "utf8");
    fs.writeFileSync(settingsFile, aiderModelSettings({ model: JOB_BUILDER_MODEL, reasoningEffort: "low" }), "utf8");

    const relay = await startCloudModelRelay({ apiKey, allowedModel: JOB_BUILDER_MODEL });
    let runResult: { exitCode: number | null; timedOut: boolean; out: string };
    try {
      const boxApiBase = `http://127.0.0.1:${IN_BOX_RELAY_PORT}`;
      const argv = aiderArgs({ model: JOB_BUILDER_MODEL }, { venvDir: JOB_BUILDER_VENV_DIR, messageFile, settingsFile });
      const shellArgv = ["/bin/sh", "-c", `${JOB_BUILDER_VENV_DIR}/bin/python3.12 -c "$MODEL_RELAY_SRC" & sleep 0.5; exec "$@"`, "sh", ...argv];
      runResult = await runInSandbox({
        workdir: repoPath,
        workdirMode: "rw",
        // .git is carved out read-only even though the rest of the repo is read-write: the agent must never be
        // able to write a hook, a config-based command trigger, or turn .git itself into a symlink (L-009 follow-up).
        roBindsAfterWorkdir: [path.join(repoPath, ".git")],
        homeDir,
        venvDir: JOB_BUILDER_VENV_DIR,
        unshareNet: true,
        binds: [[relay.socketPath, BOX_SOCKET]],
        env: {
          ...agentEnv({ venvDir: JOB_BUILDER_VENV_DIR, homeDir, relayPort: IN_BOX_RELAY_PORT, relaySource: IN_BOX_RELAY }),
          ...checkEnv(aiderEnv(boxApiBase)),
        },
        argv: shellArgv,
        timeoutMs: JOB_BUILDER_MAX_MINUTES * 60_000,
      });
    } finally {
      relay.close();
    }

    return finalizeBuildTurn({ repoPath, baseSha, instruction, gitConfigSnapshot, runResult });
  } finally {
    fs.rmSync(homeDir, { recursive: true, force: true });
  }
}

/**
 * Everything that happens to the repo after the sandboxed agent exits: restore .git/config, see what changed,
 * discard an over-large turn, commit a kept one. Pulled out of runBuildTurn so it can be tested directly against a
 * real git repo without needing a sandbox, a model key or a network call — only the agent step itself needs those.
 * Exported for tests.
 */
export function finalizeBuildTurn(opts: {
  repoPath: string;
  baseSha: string;
  instruction: string;
  gitConfigSnapshot: string;
  runResult: { exitCode: number | null; timedOut: boolean; out: string };
}): BuildTurnResult {
  const { repoPath, baseSha, instruction, gitConfigSnapshot, runResult } = opts;

  // The agent had write access to .git too (belt-and-suspenders: it is also ro-bound in the box) — undo anything
  // it put in .git/config before any host git call below trusts it.
  restoreGitConfig(repoPath, gitConfigSnapshot);

  git(repoPath, ["add", "-A"]);
  const files = git(repoPath, ["diff", "--cached", "--name-status", "--no-renames", baseSha])
    .stdout.split("\n")
    .filter(Boolean)
    .map((l) => {
      const [status, ...rest] = l.split("\t");
      return { status: status![0]!, path: rest.join("\t") };
    });
  const addedLines = git(repoPath, ["diff", "--cached", "--numstat", "--no-renames", baseSha])
    .stdout.split("\n")
    .filter(Boolean)
    .reduce((sum, l) => sum + (Number(l.split("\t")[0]) || 0), 0);

  if (addedLines > JOB_BUILDER_MAX_ADDED_LINES) {
    git(repoPath, ["reset", "-q", "--hard", baseSha]);
    git(repoPath, ["clean", "-q", "-fd"]);
    return { ok: false, refusalReason: "change_too_large", detail: `this turn added ${addedLines} lines (limit ${JOB_BUILDER_MAX_ADDED_LINES}); discarded, nothing was kept` };
  }

  let commitSha: string | null = null;
  if (files.length > 0) {
    const commit = git(repoPath, ["-c", "user.email=rick@localhost", "-c", "user.name=Rick (Level 2)", "commit", "-q", "-m", `Rick: ${instruction.slice(0, 72)}`]);
    commitSha = commit.status === 0 ? git(repoPath, ["rev-parse", "HEAD"]).stdout.trim() : null;
  }

  return {
    ok: true,
    exitCode: runResult.exitCode,
    timedOut: runResult.timedOut,
    filesChanged: files,
    addedLines,
    tail: runResult.out.slice(-1500),
    commitSha,
  };
}
