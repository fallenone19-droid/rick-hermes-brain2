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
import { buildAcceptanceRepairText, type AcceptanceResult } from "./acceptance";
import { PROJECT_MEMORY_FILE } from "./project-memory";
import { aiderArgs, aiderModelSettings } from "../rick-local-worker/aider";
import { runInSandbox } from "../rick-local-worker/agent";
import { BOX_SOCKET, IN_BOX_RELAY } from "../rick-local-worker/relay";
import { agentEnv, bwrapAvailable, checkEnv } from "../rick-local-worker/sandbox";
import { ANDROID_BUILD_CMD, buildAndroidProject, STANDING_ANDROID_DIRECTIVE, type AndroidBuildResult } from "../rick-android/android";
import { lintFailureText, type LintResult } from "../rick-android/lint";
import { assertContainedJobRepo } from "./containment";
import { startCloudModelRelay } from "./cloud-relay";
import { readRouting, type Routing } from "./routing";
import { logRepairCause, logUsage, repairCauseLabel } from "./usage";

export const JOB_BUILDER_MODEL = "gpt-oss:120b";
/**
 * litellm (Aider's model layer) refuses a model name it doesn't recognize unless it carries an explicit
 * provider prefix — without this, every turn failed instantly with "LLM Provider NOT provided" before any
 * network call, which is why Rick only ever wrote his own bookkeeping log and never real code. The cloud
 * relay (cloud-relay.ts) always re-pins the wire body's `model` back to JOB_BUILDER_MODEL regardless of what
 * Aider sends, so this prefix only has to satisfy litellm's own client-side routing, never Ollama Cloud itself.
 */
export const JOB_BUILDER_LITELLM_MODEL = `openai/${JOB_BUILDER_MODEL}`;
export const JOB_BUILDER_VENV_DIR = path.join(os.homedir(), ".rick-toolkit", "venvs", "code");
export const JOB_BUILDER_MAX_MINUTES = 10;
export const JOB_BUILDER_MAX_ADDED_LINES = 4000;
/** Arbitrary; meaningful only inside the box's own isolated network namespace (--unshare-net). */
const IN_BOX_RELAY_PORT = 11535;
/** Independent post-build check, not the agent's own --auto-test loop — short, since it runs once with no retries. */
const TEST_VERIFY_TIMEOUT_MS = 2 * 60_000;

export type BuildTurnRefusalReason =
  | "bwrap_unavailable"
  | "ollama_api_key_not_configured"
  | "instruction_required"
  | "change_too_large";

export type BuildTurnResult =
  | {
      ok: true;
      exitCode: number | null;
      timedOut: boolean;
      filesChanged: Array<{ status: string; path: string }>;
      addedLines: number;
      tail: string;
      commitSha: string | null;
      /** The test command found in the repo right after this turn's commit, or null if none exists yet. */
      testCmd: string | null;
      /** Independently re-run after the agent's own turn, decoupled from whatever it believed: true/false if testCmd
       * ran, null if there was no testCmd to run. This is the honest answer, not the agent's own say-so. */
      testsPassed: boolean | null;
      /** Tail of that independent run's output, for when Michael wants to see why. Null alongside testsPassed: null. */
      testTail: string | null;
      /** How many automatic "your tests fail, fix them" turns ran after the first one (0 when none were needed). */
      repairTurns?: number;
      /** The replay of acceptance.json in a real browser (acceptance.ts), after the last turn. Absent when the check was not wired in. */
      acceptance?: AcceptanceResult;
      /** Android builds only: the host's Gradle build of the project (compile + unit tests + debug APK). */
      android?: { ok: boolean; apkPath: string | null; apkBytes: number; seconds: number; /** PNG of the main screen drawn on the JVM, or null */ screenshotPath?: string | null; /** Android Lint on the built app, or null when it was not run */ lint?: LintResult | null };
    }
  | { ok: false; refusalReason: BuildTurnRefusalReason; detail: string };

/**
 * Appended to every instruction so "Done" means something beyond "the agent stopped," without the user having
 * to remember to ask for it every time. Harmless to repeat turn after turn — an already-tested, already-working
 * project just keeps passing its own tests.
 */
const STANDING_TEST_DIRECTIVE =
  "\n\nAlso: write real automated tests for what you build, using only what is already installed (you have no " +
  "network access, so nothing can be installed right now) — for JavaScript/TypeScript, Node's own built-in test " +
  "runner (files run via `node --test`, with a 'test' script in package.json set to exactly that; do not add " +
  "jest, mocha or vitest, they are not installed and cannot be); for Python, the standard library's own " +
  "unittest module (files named test_*.py or *_test.py; do not add pytest, it is not installed and cannot be). " +
  "Run them yourself and make sure they pass before you finish. If this is the first turn and there is nothing " +
  "to test yet, set up that test convention now, even with just one real test, so later turns can build on it. " +
  "If you truly cannot write or run a meaningful test for this (e.g. a GUI-only desktop app), say so plainly in " +
  "your summary instead of claiming it was tested.";

/**
 * What "an app for Windows" has to mean here: Michael is not a programmer and has nothing installed, so the first
 * real build came back as a Python command-line script he could not open. Everything Rick builds must open by
 * double-click unless the request clearly says otherwise. Plain classic <script> tags, because browsers block
 * ES modules loaded from file://.
 */
const STANDING_DELIVERABLE_DIRECTIVE =
  "\n\nAlso: unless the request clearly asks for something else, deliver it so a person on Windows can use it by " +
  "double-clicking one file, with nothing to install and no terminal: a web app made of plain HTML, CSS and " +
  "JavaScript files, with `index.html` in the repository root, that works when opened straight from disk (no " +
  "server, no build step, no network, no CDN or external links). Load scripts with ordinary <script src> tags, " +
  "not type=\"module\" (browsers block modules opened from disk). Keep the logic in a separate plain JavaScript " +
  "file with no dependencies that index.html loads and the tests import (end it with " +
  "`if (typeof module !== 'undefined') module.exports = { ... }` so Node can test it). A command-line-only or " +
  "Python-only program does not count as an app for Windows. Replace the stub README.md with how to open and use " +
  "it, starting with: double-click index.html.";

/**
 * Michael's calculator showed the answers can be wrong while every button "works". The agent must also write
 * acceptance.json: a few real-use cases that are replayed by clicking the page in a browser (acceptance.ts documents the format).
 */
export const STANDING_ACCEPTANCE_DIRECTIVE =
  "\n\nAlso: write `acceptance.json` in the repository root: 2 to 4 short real-use cases that a browser will replay by " +
  "clicking your page, to prove it gives the right results. Format: {\"cases\":[{\"name\":\"adds two numbers\",\"steps\":[" +
  "{\"click\":\"2\"},{\"click\":\"+\"},{\"click\":\"3\"},{\"click\":\"=\"},{\"expect\":\"5\",\"in\":\"#display\"}]}]}. " +
  "Step kinds: {\"click\": the visible text of a button or link, or a CSS selector starting with # . or [}, " +
  "{\"type\": text, \"into\": selector}, {\"select\": option text, \"in\": selector}, {\"expect\": text, \"in\": selector " +
  "(leave out \"in\" for the whole page)}, {\"expectNot\": text}. Every case must end with at least one expect that checks a real " +
  "result, using the exact labels and ids that are in your index.html. Update it whenever you change what the page does.";

/** Writes the task file Aider is given (request + standing rules) into homeDir and returns its path. Exported so a test can pin that runBuildTurn really uses it. */
export function writeTaskFile(homeDir: string, instruction: string, hasExistingProject = false, kind: ProjectKind = "web"): string {
  const messageFile = path.join(homeDir, "task.txt");
  fs.writeFileSync(messageFile, buildTaskText(instruction, hasExistingProject, kind), "utf8");
  return messageFile;
}

/** The full task text the sandboxed agent gets: the request, then the standing deliverable and test rules. Exported for tests. */
export function buildTaskText(instruction: string, hasExistingProject = false, kind: ProjectKind = "web"): string {
  // "code" = a plain code module or library (no page to open): the web-app rules would only add an index.html, a README
  // about double-clicking and an acceptance.json nobody asked for (the first benchmark's Kotlin and JS tasks got exactly that).
  if (kind === "android") return instruction + (hasExistingProject ? EXISTING_PROJECT_DIRECTIVE : "") + STANDING_ANDROID_DIRECTIVE;
  if (kind === "code") return instruction + (hasExistingProject ? EXISTING_PROJECT_DIRECTIVE : "") + STANDING_TEST_DIRECTIVE;
  return instruction + (hasExistingProject ? EXISTING_PROJECT_DIRECTIVE : "") + STANDING_DELIVERABLE_DIRECTIVE + STANDING_TEST_DIRECTIVE + STANDING_ACCEPTANCE_DIRECTIVE;
}

/** What is being built decides which standing rules apply. "web" (the default, and what every chat build was), "code" (a module with no page) or "android" (Kotlin + Compose from the starter project, compiled by the host). */
export type ProjectKind = "web" | "code" | "android";

/**
 * Follow-up turns: "make it more advanced" came back as a different, simpler app because the agent could not see the
 * project at all (no repo map with --no-git, no files in the chat). The files are now in the chat; this says what to do with them.
 */
const EXISTING_PROJECT_DIRECTIVE =
  "\n\nThis project already exists and its files are in this chat. Change and extend what is there as asked; keep " +
  "everything it already does and its look and layout unless told otherwise. Do not start over or replace it with " +
  "something simpler. Return every file you change in full, using its existing file name. `PROJECT_NOTES.md`, if it is " +
  "there, is Rick's own log of the earlier requests and what the checks said about each result: read it, use it to see " +
  "what was asked before and what is still failing, but do not edit it.";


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

/**
 * A best-effort test command from whatever is already in the repo (set up by an earlier turn, or scaffolded by
 * the agent this turn before this detection point — there is none for it to find on a brand-new, empty repo,
 * which is why the instruction sent to the agent separately asks it to set one up as part of its first turn).
 * Conservative on purpose: only recognizes conventions the sandbox can actually run with no network (its own
 * test runner already on PATH, no package install) — a convention it cannot run is not reported as one it can.
 */
export function detectTestCommand(repoPath: string): string | null {
  const pkgPath = path.join(repoPath, "package.json");
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      const script = pkg?.scripts?.test;
      if (typeof script === "string" && script.trim() && !/no test specified/i.test(script)) {
        return "npm test --silent";
      }
    } catch {
      // Not valid JSON, or no usable test script — fall through to the other conventions below.
    }
  }
  const hasPythonTestFiles = (dir: string, depth = 0): boolean => {
    if (depth > 3) return false;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if ([".git", "node_modules", "__pycache__", ".venv"].includes(e.name)) continue;
        if (hasPythonTestFiles(path.join(dir, e.name), depth + 1)) return true;
      } else if (/^(test_.*|.*_test)\.py$/.test(e.name)) {
        return true;
      }
    }
    return false;
  };
  // Not pytest: it isn't installed anywhere in this box and never can be (no network, nothing vendored for it —
  // checked directly against this sandbox, not assumed). Python's own built-in unittest needs no install at all;
  // its discover pattern below matches both the test_*.py and *_test.py conventions the standing directive asks for.
  if (hasPythonTestFiles(repoPath)) return "python3 -m unittest discover -p '*test*.py'";
  return null;
}

/**
 * The honest check: re-detects a test command against the repo AS IT NOW STANDS (after this turn's own commit,
 * so a convention the agent just set up this very turn is seen too) and runs it once, independently of whatever
 * the agent believed inside its own --auto-test loop. Needs the sandbox (same no-network, read-only-.git box as
 * the build itself) because the command came from the repo, which the agent just had full write access to.
 */
export async function verifyBuildTestsInSandbox(repoPath: string): Promise<{ testCmd: string | null; testsPassed: boolean | null; testTail: string | null }> {
  const testCmd = detectTestCommand(repoPath);
  if (!testCmd) return { testCmd: null, testsPassed: null, testTail: null };
  const r = await runInSandbox({
    workdir: repoPath,
    workdirMode: "rw",
    roBindsAfterWorkdir: [path.join(repoPath, ".git")],
    unshareNet: true,
    env: checkEnv({ PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/tmp", LANG: "C.UTF-8" }),
    argv: ["/bin/sh", "-c", testCmd],
    timeoutMs: TEST_VERIFY_TIMEOUT_MS,
  });
  return { testCmd, testsPassed: r.exitCode === 0 && !r.timedOut, testTail: r.out.slice(-1500) };
}

/**
 * The exact model name, settings and flags Aider is started with. The cloud relay only speaks the OpenAI-compatible
 * route (cloud-relay.ts's ALLOWED_PATH), so Aider is told to use that provider through CLI args, not OPENAI_* env vars
 * (checkEnv's FORBIDDEN_ENV bans "OPENAI" in any box env var name, on purpose). The key passed here is never checked:
 * the relay always forwards the real key server-side. Exported so a test can see what really reaches Aider.
 */
/** Limits on what goes into the chat so a big project cannot blow the model's context. */
export const JOB_BUILDER_CHAT_MAX_FILES = 20;
export const JOB_BUILDER_CHAT_MAX_FILE_BYTES = 40_000;
export const JOB_BUILDER_CHAT_MAX_TOTAL_BYTES = 100_000;

/**
 * The project's committed text files, as repo-relative names, to hand to Aider so the agent can see and edit what exists.
 * Skips Aider's own files, dependency folders, lockfiles, odd names (spaces, leading dash, e.g. a stray file called
 * "npm test"), binaries and anything over the size caps. Exported for tests.
 */
export function listProjectFilesForChat(repoPath: string): string[] {
  // tracked AND not-yet-committed files: PROJECT_NOTES.md is written after the last commit, and the next turn must see it
  const ls = git(repoPath, ["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  if (ls.status !== 0) return [];
  const out: string[] = [];
  let total = 0;
  for (const name of ls.stdout.split("\0").filter(Boolean).sort()) {
    if (out.length >= JOB_BUILDER_CHAT_MAX_FILES) break;
    if (/\s/.test(name) || name.startsWith("-") || name.startsWith(".aider") || /(^|\/)(node_modules|\.git)\//.test(name)) continue;
    if (/(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(name)) continue;
    let buf: Buffer;
    try {
      const abs = path.join(repoPath, name);
      const st = fs.lstatSync(abs);
      if (!st.isFile() || st.size > JOB_BUILDER_CHAT_MAX_FILE_BYTES || total + st.size > JOB_BUILDER_CHAT_MAX_TOTAL_BYTES) continue;
      buf = fs.readFileSync(abs);
    } catch { continue; }
    if (buf.includes(0)) continue;
    total += buf.length;
    out.push(name);
  }
  return out;
}

/**
 * Which project files to hand the model on a repair or fix turn (token saving, Michael 2026-12-19). A failing build or test names
 * the files at fault ("AppScreen.kt:12:5", "at /index.js:9"); sending the whole project on every repair turn costs input tokens
 * for nothing. Returns the files `text` mentions (by path or file name) plus `extra` (what the last turn changed, when that was few
 * files), or null when nothing matched, meaning "send everything as before". The notes file always goes along. Pure; exported for tests.
 */
export function focusFilesFor(all: string[], text: string, extra: string[] = []): string[] | null {
  const mentioned = all.filter((f) => {
    const base = f.split("/").pop() ?? f;
    return base.length >= 3 && (text.includes(f) || text.includes(base));
  });
  if (!mentioned.length) return null;
  const set = new Set<string>(mentioned);
  if (extra.length && extra.length <= 6) for (const f of extra) if (all.includes(f)) set.add(f);
  set.add(PROJECT_MEMORY_FILE);
  return all.filter((f) => set.has(f));
}

export function buildAiderInvocation(o: { venvDir: string; messageFile: string; settingsFile: string; testCmd: string | null; boxApiBase: string; files?: string[]; model?: string; editFormat?: Routing["editFormat"] }): { argv: string[]; settingsYaml: string } {
  const litellmModel = o.model ? `openai/${o.model}` : JOB_BUILDER_LITELLM_MODEL;
  return {
    argv: aiderArgs(
      { model: litellmModel },
      {
        venvDir: o.venvDir, messageFile: o.messageFile, settingsFile: o.settingsFile, testCmd: o.testCmd ?? undefined,
        // --no-git: the box keeps .git read-only on purpose, so Aider's own `git add` of every new file died there
        // (live Rick wrote nothing); the host commits the result itself in finalizeBuildTurn.
        extraArgs: [...(o.editFormat ? ["--edit-format", o.editFormat] : []), "--no-git", "--openai-api-base", `${o.boxApiBase}/v1`, "--openai-api-key", "unused-the-relay-injects-the-real-key",
          // The project's own files go into the chat so a follow-up turn can see and edit them ("--" ends the flags).
          ...(o.files?.length ? ["--", ...o.files] : [])],
      },
    ),
    settingsYaml: aiderModelSettings({ model: litellmModel, reasoningEffort: "low" }),
  };
}

/**
 * Everything one turn hands to Aider, in one place so a test can pin the real wiring: the task file (request plus
 * standing rules, plus the follow-up rule when the project already has files), the model settings file, the project
 * files that go into the chat, and the full argv. Writes task.txt and model-settings.yml into homeDir. Exported for tests.
 */
export function prepareTurnInputs(o: { repoPath: string; homeDir: string; instruction: string; testCmd: string | null; boxApiBase: string; kind?: ProjectKind; model?: string; editFormat?: Routing["editFormat"]; followupEditFormat?: Routing["editFormat"]; focusFiles?: string[] | null }): {
  messageFile: string; settingsFile: string; chatFiles: string[]; hasExistingProject: boolean; argv: string[];
} {
  const allFiles = listProjectFilesForChat(o.repoPath);
  const hasExistingProject = allFiles.some((f) => f !== "README.md" && f !== PROJECT_MEMORY_FILE);
  // a repair or fix turn that knows which files are at fault sends only those (the others are listed by name in the task)
  const chatFiles = o.focusFiles?.some((f) => f !== PROJECT_MEMORY_FILE) ? allFiles.filter((f) => o.focusFiles!.includes(f)) : allFiles;
  // Aider runs with --no-git here, so there is no repo map: a focused turn must be told the other files exist.
  const hidden = allFiles.filter((f) => !chatFiles.includes(f));
  const instruction = hidden.length ? `${o.instruction}\n\nThe project also has these other files, not shown here to save space (do not recreate them; only change one if the fix needs it):\n${hidden.join("\n")}` : o.instruction;
  const messageFile = writeTaskFile(o.homeDir, instruction, hasExistingProject, o.kind ?? "web");
  const settingsFile = path.join(o.homeDir, "model-settings.yml");
  const inv = buildAiderInvocation({ venvDir: JOB_BUILDER_VENV_DIR, messageFile, settingsFile, testCmd: o.testCmd, boxApiBase: o.boxApiBase, files: chatFiles, model: o.model, editFormat: hasExistingProject ? (o.followupEditFormat ?? o.editFormat) : o.editFormat });
  fs.writeFileSync(settingsFile, inv.settingsYaml, "utf8");
  return { messageFile, settingsFile, chatFiles, hasExistingProject, argv: inv.argv };
}

export type RunBuildTurnOpts = {
  /** The job's repo path exactly as chat-jobs.js stored it (chat-jobs.js's `createJob`/`getJob`). */
  repoPath: string;
  /** chat-jobs.js's `jobsRepoRoot()` — the only folder a build turn is ever allowed to touch inside. */
  jobsRepoRoot: string;
  instruction: string;
  /** Defaults to process.env.OLLAMA_API_KEY (same source Rick's own chat uses) — injected for tests only. */
  apiKey?: string;
  /** What is being built; defaults to "web". The planner (pipeline.ts) decides it for a new project. */
  kind?: ProjectKind;
  /** Files to put in the model's chat instead of the whole project (repair and fix turns). Unknown or absent = all files. */
  focusFiles?: string[] | null;
  /** Label for the token log: "build" (default), "review-fix"... A repair turn is logged as "repair". */
  stage?: string;
};

/**
 * What an Android turn's result says once the HOST has built the project: a failed build (compile error, failing unit test, no APK)
 * is reported as failing tests with the compiler's own words, which is exactly what makes runBuildTurnWithRepair send it back to the
 * model. Pulled out, with the build result passed in, so a test can pin that rule. Exported for tests.
 */
export function androidTurnResult(result: Extract<BuildTurnResult, { ok: true }>, b: AndroidBuildResult): Extract<BuildTurnResult, { ok: true }> {
  // Lint ERRORS on an app that builds are real defects: the repair loop gets them like a compile error. Warnings and "not run" never fail a build.
  const lintFailed = b.ok && b.lint?.status === "errors";
  return { ...result, testCmd: ANDROID_BUILD_CMD, testsPassed: lintFailed ? false : b.ok ? (b.testsPassed ?? true) : false, testTail: lintFailed ? lintFailureText(b.lint!).slice(-1500) : b.ok ? null : b.tail.slice(-1500), android: { ok: b.ok, apkPath: b.apkPath, apkBytes: b.apkBytes, seconds: b.seconds, screenshotPath: b.screenshotPath ?? null, lint: b.lint ?? null } };
}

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

  const testCmd = opts.kind === "android" ? null : detectTestCommand(repoPath);
  const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-home-"));
  try {
    const routing = readRouting();
    const { argv } = prepareTurnInputs({ repoPath, homeDir, instruction, testCmd, boxApiBase: `http://127.0.0.1:${IN_BOX_RELAY_PORT}`, kind: opts.kind, model: routing.buildModel, editFormat: routing.editFormat, followupEditFormat: routing.followupEditFormat, focusFiles: opts.focusFiles });

    const relay = await startCloudModelRelay({
      apiKey, allowedModel: routing.buildModel,
      onUsage: (u) => logUsage({ stage: opts.stage ?? "build", backend: "cloud", model: routing.buildModel, promptTokens: u.promptTokens, completionTokens: u.completionTokens, ...(u.cachedTokens !== undefined ? { cachedTokens: u.cachedTokens } : {}), job: path.basename(repoPath) }),
    });
    let runResult: { exitCode: number | null; timedOut: boolean; out: string };
    try {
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
          ...checkEnv({ AIDER_ANALYTICS: "false", AIDER_CHECK_UPDATE: "false" }),
        },
        argv: shellArgv,
        timeoutMs: routing.buildMaxMinutes * 60_000,
      });
    } finally {
      relay.close();
    }

    const result = finalizeBuildTurn({ repoPath, baseSha, instruction, gitConfigSnapshot, runResult, testCmd });
    if (!result.ok) return result;
    if (opts.kind === "android") return androidTurnResult(result, await buildAndroidProject(repoPath));
    const verified = await verifyBuildTestsInSandbox(repoPath);
    return { ...result, ...verified };
  } finally {
    fs.rmSync(homeDir, { recursive: true, force: true });
  }
}

/** How many times a failing test run is handed back to Rick before the result is reported as still failing. */
export const JOB_BUILDER_MAX_REPAIR_TURNS = 2;
/** Compile errors are routine for Kotlin written without a compiler in reach, so an Android build gets more repair turns. */
export const JOB_BUILDER_MAX_REPAIR_TURNS_ANDROID = 4;
export const repairCap = (kind?: ProjectKind): number => (kind === "android" ? JOB_BUILDER_MAX_REPAIR_TURNS_ANDROID : JOB_BUILDER_MAX_REPAIR_TURNS);

/** The instruction for a repair turn: the failing output plus the mistakes this model actually makes. Exported for tests. */
export function buildRepairInstruction(testCmd: string, testTail: string | null): string {
  return (
    `The automated tests for this project fail when run with \`${testCmd}\`. Fix the project so they pass. ` +
    "Do not delete tests or weaken them just to get a pass. Common causes: the test file uses `import`/`export` in a " +
    "CommonJS project (use `require` and `module.exports`, or the other way round consistently); it calls `expect(...)`, " +
    "which Node's test runner does not have (use `const assert = require('node:assert')` and `assert.strictEqual`); " +
    "it imports a name the module does not export. Here is the end of the test output:\n\n" +
    String(testTail ?? "(no output captured)").slice(-1500)
  );
}

/**
 * One build turn, then — only if Rick's own tests fail in the independent check — up to JOB_BUILDER_MAX_REPAIR_TURNS
 * more turns that hand the failure back to him. The result reports the final state honestly (testsPassed from the
 * last check), with files and added lines summed across turns. `runTurn` is injectable for tests only.
 */
export async function runBuildTurnWithRepair(
  opts: RunBuildTurnOpts,
  runTurn: (o: RunBuildTurnOpts) => Promise<BuildTurnResult> = runBuildTurn,
  /** Replays acceptance.json in a browser after each turn (acceptance.ts runAcceptance). Absent in tests that do not need it. */
  checkAcceptance?: (repoPath: string) => AcceptanceResult,
): Promise<BuildTurnResult> {
  let result = await runTurn(opts);
  let acceptance: AcceptanceResult | undefined = result.ok && checkAcceptance ? checkAcceptance(opts.repoPath) : undefined;
  let repairs = 0;
  const testsFailing = (r: BuildTurnResult) => r.ok && r.testsPassed === false && Boolean(r.testCmd);
  // A missing toolchain cannot be fixed by the model: say so once instead of spending repair turns on it.
  const toolsMissing = (r: BuildTurnResult) => r.ok && r.android !== undefined && r.android.seconds === 0 && !r.android.ok && /not found|not available/.test(r.testTail ?? "");
  while (result.ok && !toolsMissing(result) && (testsFailing(result) || acceptance?.status === "failed") && repairs < repairCap(opts.kind)) {
    const parts: string[] = [];
    if (testsFailing(result) && result.ok && result.testCmd) parts.push(buildRepairInstruction(result.testCmd, result.testTail));
    if (acceptance?.status === "failed") parts.push(buildAcceptanceRepairText(acceptance));
    const prev = result;
    const prevAcceptance = acceptance;
    if (testsFailing(result) && result.ok) logRepairCause({ kind: opts.kind ?? "web", label: repairCauseLabel(result.testTail), job: path.basename(opts.repoPath) });
    const repairText = parts.join("\n\n");
    const focusFiles = focusFilesFor(listProjectFilesForChat(opts.repoPath), repairText, prev.ok ? prev.filesChanged.map((f) => f.path) : []);
    const next = await runTurn({ ...opts, instruction: repairText, stage: "repair", focusFiles });
    if (!next.ok) break;
    repairs += 1;
    const byPath = new Map(prev.filesChanged.map((f) => [f.path, f]));
    for (const f of next.filesChanged) {
      const before = byPath.get(f.path);
      byPath.set(f.path, before?.status === "A" && f.status === "M" ? before : f); // first added in an earlier turn stays "A"
    }
    // A repair that makes the tests vanish (testsPassed null) must not turn "your tests failed" into "no tests".
    const testsRemoved = testsFailing(prev) && next.testsPassed === null;
    result = {
      ...next,
      ...(testsRemoved
        ? { testCmd: prev.testCmd, testsPassed: false as const, testTail: `${prev.testTail ?? ""}\n(a repair turn then removed the tests instead of fixing them; these are the failures from before)`.slice(-1500) }
        : {}),
      filesChanged: [...byPath.values()],
      addedLines: prev.addedLines + next.addedLines,
      commitSha: next.commitSha ?? prev.commitSha,
      repairTurns: repairs,
    };
    acceptance = checkAcceptance ? checkAcceptance(opts.repoPath) : undefined;
    // Same rule for the answer checks: deleting acceptance.json is not a fix, the earlier failures stand.
    // Breaking the file (bad JSON, no expect step) is no fix either: only a real pass or a real fail replaces an earlier failure.
    if (prevAcceptance?.status === "failed" && acceptance && (acceptance.status === "none" || acceptance.status === "could_not_run")) acceptance = prevAcceptance;
  }
  if (!result.ok) return result;
  return { ...result, repairTurns: repairs, ...(acceptance ? { acceptance } : {}) };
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
  testCmd?: string | null;
}): BuildTurnResult {
  const { repoPath, baseSha, instruction, gitConfigSnapshot, runResult, testCmd = null } = opts;

  // The agent had write access to .git too (belt-and-suspenders: it is also ro-bound in the box) — undo anything
  // it put in .git/config before any host git call below trusts it.
  restoreGitConfig(repoPath, gitConfigSnapshot);

  // The host's own project notes are the one thing a discarded turn must not take with it.
  let keptNotes: string | null = null;
  try {
    keptNotes = fs.readFileSync(path.join(repoPath, PROJECT_MEMORY_FILE), "utf8");
  } catch {
    keptNotes = null;
  }

  git(repoPath, ["add", "-A"]);
  const files = git(repoPath, ["diff", "--cached", "--name-status", "--no-renames", baseSha])
    .stdout.split("\n")
    .filter(Boolean)
    .map((l) => {
      const [status, ...rest] = l.split("\t");
      return { status: status![0]!, path: rest.join("\t") };
    })
    .filter((f) => f.path !== PROJECT_MEMORY_FILE); // Rick's own log, not something the request changed
  const addedLines = git(repoPath, ["diff", "--cached", "--numstat", "--no-renames", baseSha])
    .stdout.split("\n")
    .filter(Boolean)
    .reduce((sum, l) => sum + (Number(l.split("\t")[0]) || 0), 0);

  if (addedLines > JOB_BUILDER_MAX_ADDED_LINES) {
    git(repoPath, ["reset", "-q", "--hard", baseSha]);
    git(repoPath, ["clean", "-q", "-fd"]);
    if (keptNotes !== null) {
      try {
        fs.writeFileSync(path.join(repoPath, PROJECT_MEMORY_FILE), keptNotes, "utf8");
      } catch {
        /* the notes are a convenience */
      }
    }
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
    testCmd,
    // Overwritten by runBuildTurn's own independent check once it has a real sandbox to run one in; left honest
    // (not run) rather than guessed when finalizeBuildTurn is called directly, e.g. from a test with no sandbox.
    testsPassed: null,
    testTail: null,
  };
}
