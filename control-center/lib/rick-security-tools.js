// Rick's real tools: not sandboxed. Shell, files and web fetch run for real, as the user running this server
// (this PC) or over ssh on the 3090. Added 2026-12-20 at Michael's direct instruction ("give rick the same
// toolist" as Morty) — these run unsandboxed on purpose, the same way Morty's do (lib/morty-tools.js on Morty's
// own command center is the sibling of this file). Rick's job-builder sandbox (bubblewrap boxes for generated
// app code) is untouched: this is a separate, new capability for Rick's own chat.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dataDir } from "./env.js";
import { guardSelfEdit } from "./self-edit-guard.js";
import { SCAN_TOOL, describeScan, scanCode } from "./code-scan.js";
import { LOOK_TOOL, IMAGE_LOOK_TOOL, lookAndDescribe, lookAtImage } from "./page-eyes.js";
import { DEV_SERVER_TOOL, RUN_TESTS_TOOL, describeTests, devServer, runTests } from "./run-harness.js";
import { BUILD_ANDROID_TOOL, RUN_ANDROID_TOOL, buildAndDescribe, runAndDescribe } from "./android-harness.js";
import { DELIVER_TOOL, deliverProject, describeDelivery } from "./deliver.js";
import { PLAN_TOOL, SPAWN_WORKER_TOOL, WORKERS_TOOL, runPlanTool, runWorkersTool, spawnWorker } from "./build-plan.js";
import { CODE_TOOLS, EDIT_FILE_TOOL, addDependency, gitTool, lint, listFiles, replaceOnce, searchCode } from "./code-tools.js";
import { READ_DOCS_TOOL, WEB_SEARCH_TOOL, readDocs } from "./web-tools.js";
import { DESIGN_LOOKUP_TOOL, designLookup } from "./design-kb.js";
import { MAKE_DESIGN_SYSTEM_TOOL, makeDesignSystem } from "./design-system.js";
import { recordDesignMemory } from "./design-memory.js";
import { recordTrainingExample } from "./design-training.js";
import { SCAFFOLD_TOOL, scaffoldApp } from "./scaffold.js";
import { LIBRARY_TOOL, libraryEnabled, runLibraryTool } from "./library-tools.js";
import { MEMORY_TOOLS, MEMORY_TOOL_NAMES, PROJECT_MEMORY_TOOL, runMemoryTool, runProjectMemoryTool } from "./memory-tools.js";
import { ASK_STRONGER_MODEL_TOOL, runAskStrongerModel } from "./stronger-model.js";
import { SECRETS_TOOL, runSecretsTool } from "./guardrails.js";
import { webSearch } from "./web-search.js";
import { saveChatFile } from "./chat-files.js";
import { backupReposIfDue, repoRootOf } from "./repo-backup.js";
import {
  HIDDEN_IN_HOME,
  NETWORK_PATH_REFUSAL,
  SANDBOX_DECISION_TOOLS,
  SANDBOX_STATUS_TOOL,
  executeSandboxDecisionTool,
  executeToolInSandbox,
  isNetworkPath,
  linuxPath,
  toolsForSandboxMode,
} from "./chat-sandbox.js";
import { REMOVED, isSecretFilePath } from "./secret-scrub.js";

const WORKDIR = process.env.RICK_SECURITY_WORKDIR || "/home/omni/rick-security-workspace";
try {
  fs.mkdirSync(WORKDIR, { recursive: true });
} catch {
  /* best effort */
}
const SSH_HOST = process.env.RICK_SECURITY_SSH_HOST || "rick-3090";
/** Rick's eyes: a cloud vision model (look_at_image, and the design check on look_at_page / run_android). */
const rickVision = () => ({ model: process.env.RICK_VISION_MODEL || "glm-5.3-flash", base: process.env.RICK_VISION_BASE || "https://ollama.com/v1", apiKey: String(process.env.OLLAMA_API_KEY || "").trim() });
const MAX_OUT = 20_000;

/**
 * fetch_url is for text. A binary body (a PNG, a zip, a PDF…) must never be pasted into the model's context:
 * on 2026-12-25 one fetched image put ~20k characters of garbage into the prompt, overflowed the 32k window and
 * the model server answered 500. Binary gets a one-line description and the right next step instead.
 * @param {{ status: number, headers?: { get?: (k: string) => string | null } }} r
 * @param {string} url
 * @param {ArrayBuffer} ab
 */
export function describeFetchedBody(r, url, ab) {
  const buf = Buffer.from(ab || new ArrayBuffer(0));
  const ct = String(r.headers?.get?.("content-type") || "").toLowerCase();
  const textual = /^(text\/|application\/(json|xml|javascript|x-javascript|ecmascript|x-www-form-urlencoded|ld\+json|xhtml\+xml|rss\+xml|atom\+xml)|image\/svg)/.test(ct);
  const head = buf.subarray(0, 4096);
  const looksBinary = !textual && (ct.length > 0 || head.includes(0) || isImageMagic(head));
  if (looksBinary || head.includes(0) || isImageMagic(head)) {
    const kind = isImageMagic(head) || (ct.startsWith("image/") ? "image" : ct.split(";")[0] || "binary");
    const base = (() => { try { return decodeURIComponent(new URL(url).pathname.split("/").pop() || "") || "file"; } catch { return "file"; } })();
    return `status ${r.status}\nBINARY CONTENT, not text: ${kind}${ct ? ` (${ct.split(";")[0]})` : ""}, ${buf.length} bytes — not shown. To use it: run_shell: curl -sL -o /tmp/${base.replace(/[^A-Za-z0-9._-]/g, "_")} "${url}" — then, for a picture, attach_file_to_chat that file (it shows in the chat); for a PDF/docx, read_document it.`;
  }
  const t = buf.toString("utf8");
  return `status ${r.status}\n${t.slice(0, MAX_OUT)}`;
}
function isImageMagic(b) {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf";
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return "zip";
  return null;
}


/** The tool shell's Python: a private venv with pip (Pillow, numpy, requests). First on PATH so `python3`/`pip` just work. */
export const TOOL_PYTHON_BIN = process.env.TOOL_PYTHON_BIN || "/home/omni/tool-python/bin";
function toolEnv(extra) {
  const base = { ...process.env, ...(extra || {}) };
  const p = String(base.PATH || "");
  if (!p.split(":").includes(TOOL_PYTHON_BIN)) base.PATH = `${TOOL_PYTHON_BIN}${p ? ":" + p : ""}`;
  return base;
}
function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { timeout: 180_000, maxBuffer: 8 * 1024 * 1024, ...opts, env: toolEnv(opts.env) },
      (err, stdout, stderr) => {
        resolve({
          code: err ? (typeof err.code === "number" ? err.code : 1) : 0,
          timedOut: !!(err && err.killed && err.signal === "SIGTERM"),
          stdout: String(stdout || ""),
          stderr: String(stderr || "") + (err && !stdout && !stderr ? String(err.message || "") : ""),
        });
      },
    );
  });
}

const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
const fmt = (r) =>
  `exit ${r.code}${r.timedOut ? " (timed out after 3 minutes)" : ""}\n--- stdout ---\n${r.stdout.slice(0, MAX_OUT)}\n--- stderr ---\n${r.stderr.slice(0, MAX_OUT / 2)}`;

export const RICK_SECURITY_TOOLS = [
  SCAN_TOOL,
  LOOK_TOOL,
  IMAGE_LOOK_TOOL,
  RUN_TESTS_TOOL,
  DEV_SERVER_TOOL,
  BUILD_ANDROID_TOOL,
  RUN_ANDROID_TOOL,
  DELIVER_TOOL,
  PLAN_TOOL,
  SPAWN_WORKER_TOOL,
  WORKERS_TOOL,
  EDIT_FILE_TOOL,
  ...CODE_TOOLS,
  WEB_SEARCH_TOOL,
  READ_DOCS_TOOL,
  DESIGN_LOOKUP_TOOL,
  ...(libraryEnabled() ? [LIBRARY_TOOL] : []),
  MAKE_DESIGN_SYSTEM_TOOL,
  SCAFFOLD_TOOL,
  ...MEMORY_TOOLS,
  PROJECT_MEMORY_TOOL,
  ASK_STRONGER_MODEL_TOOL,
  SECRETS_TOOL,
  {
    type: "function",
    function: {
      name: "run_shell",
      description:
        "Run a real shell command and return its exit code, stdout and stderr. host: 'local' (this PC, where Rick's server runs) or '3090' (Michael's 3090 box, over ssh). 3-minute limit per call.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string", description: "A bash command line." },
          host: { type: "string", enum: ["local", "3090"] },
        },
        required: ["command"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read a text file (up to 40,000 characters) from local or the 3090.",
      parameters: {
        type: "object",
        properties: { path: { type: "string" }, host: { type: "string", enum: ["local", "3090"] } },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Write (create or overwrite) a text file on local or the 3090. Makes parent folders as needed.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
          host: { type: "string", enum: ["local", "3090"] },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fetch_url",
      description: "Fetch a URL (GET by default) and return the response status and body text (first 20,000 characters).",
      parameters: {
        type: "object",
        properties: { url: { type: "string" }, method: { type: "string" } },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ask_morty",
      description:
        "Hand a task or question to Morty (your worker on the 3090 model) and get his reply back, to use in your own answer to Michael. Use this live, while Michael is chatting with you, when a task is better suited to Morty (e.g. something he's already set up for, like the 3090 pentest/Android tools) or you just want a second pass. One-shot: each call is a fresh question, no shared memory between calls.",
      parameters: {
        type: "object",
        properties: { message: { type: "string", description: "The task or question to send to Morty, in plain English." } },
        required: ["message"],
      },
    },
  },
];

const MORTY_INTERNAL_URL = process.env.MORTY_INTERNAL_URL || "http://127.0.0.1:8790/api/internal/ask";
const MORTY_INTERNAL_TOKEN_FILE =
  process.env.MORTY_INTERNAL_TOKEN_FILE || "/home/omni/morty-center/control-center/data/internal-token.txt";

async function askMorty(message) {
  let token;
  try {
    token = fs.readFileSync(MORTY_INTERNAL_TOKEN_FILE, "utf8").trim();
  } catch {
    return "error: can't reach Morty — his internal token file isn't there, which usually means his server isn't running.";
  }
  if (!token) return "error: Morty's internal token file is empty.";
  try {
    const r = await fetch(MORTY_INTERNAL_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-token": token },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(170_000),
    });
    const body = await r.json().catch(() => null);
    if (!r.ok || !body) return `error: Morty returned ${r.status}${body?.error ? ` (${body.error})` : ""}`;
    if (!body.ok) return `error: ${body.error || "Morty failed without a reason"}`;
    return body.reply || "(Morty replied with nothing)";
  } catch (e) {
    return `error: couldn't reach Morty (${e.message}) — is his server running?`;
  }
}

// 2026-12-20, Michael's "treat Rick like Morty, two hard limits" instruction: spend/publish/deploy/gate-authority
// stay blocked by lib/task-command.js's SENSITIVE_PATTERNS (chat-text level, unchanged). This is the second limit
// ("can't modify anything that could seriously hurt or cripple them without asking") enforced at the tool-call
// level instead, since no amount of wording in chat text reliably predicts a destructive shell command or write.
// Deliberately narrow and literal (specific catastrophic actions), not a broad keyword block — the system prompt
// carries the rest of the judgment call.
//
// What this list is and is not (2026-12-21, after the Inspector deleted a .git folder with `find -exec rm`):
// it is a SEAT BELT for the plain spelling of four mistakes. It is NOT a wall: another spelling of the same
// command is not recognised and will run. The protection that does hold is recovery (lib/repo-backup.js keeps a
// spare copy of each repo, refreshed before these tools run) and, when Michael wants certainty before anything
// real changes, the Sandbox button (lib/chat-sandbox.js), where nothing real can change at all.
const CATASTROPHIC_SHELL_RE =
  /\brm\s+(-[a-z]*r[a-z]*f[a-z]*|-[a-z]*f[a-z]*r[a-z]*)\b[^|&;]*(\.git\b|rick-canonical-runtime\b|rick-hermes-brain2\b|rick-dev\b|\s\/\s*$|\s~\/?\s*$)/i;
const CATASTROPHIC_GIT_RE = /\bgit\s+push\b[^|&;]*(--force|-f)\b[^|&;]*\b(origin\s+)?(main|master)\b/i;
const CATASTROPHIC_RESET_RE = /\bgit\s+reset\s+--hard\b/i;
function catastrophicShellReason(cmd) {
  if (CATASTROPHIC_SHELL_RE.test(cmd)) return "deletes a repo or .git directory";
  if (CATASTROPHIC_GIT_RE.test(cmd)) return "force-pushes over main/master";
  if (CATASTROPHIC_RESET_RE.test(cmd)) return "git reset --hard (discards history/uncommitted work)";
  return null;
}

/** The tools Rick's chat offers the model: all of them, or only the sandbox ones while the Sandbox button is on. */
// Keeping or throwing away is read from Michael's message only when the message IS the instruction: after
// greetings and "please" are taken off, what is left must be exactly one of these phrases. "maybe keep it",
// "did you commit", "keep it simple" or a longer message decide nothing; he can say it plainly or press the button.
const KEEP_PHRASES = new Set([
  "make the change", "make the changes", "make that change", "make those changes", "make the app", "make it real",
  "keep", "keep it", "keep them", "keep that", "keep the change", "keep the changes", "keep changes", "keep everything",
  "keep all the changes", "save it", "apply",
  "commit", "commit it", "commit them", "commit that", "commit the change", "commit the changes",
  "apply it", "apply them", "apply that", "apply the change", "apply the changes", "do it for real",
]);
const DROP_PHRASES = new Set([
  "throw it away", "throw them away", "throw that away", "throw the changes away", "throw away the changes",
  "throw away", "throw it out", "get rid of it", "discard changes",
  "discard", "discard it", "discard them", "discard that", "discard the changes", "discard the sandbox",
  "drop it", "drop them", "drop that", "drop the changes", "scrap it", "scrap them", "scrap that",
]);
const LIKES = ["i like it", "i like that", "i like", "i love it", "looks good", "that looks good", "it works", "that works"];
const DISLIKES = ["i don't like it", "i dont like it", "i hate it", "that's wrong", "thats wrong"];
const FILLERS = ["ok", "okay", "alright", "all right", "yes", "yeah", "yep", "sure", "cool", "great", "perfect", "nice", "good", "rick", "morty", "please", "now", "then", "thanks", "thank you", "so", "and", "go ahead", "go ahead and"];

function stripEnds(text, words) {
  let t = text;
  for (let again = true; again; ) {
    again = false;
    for (const w of words) {
      if (t === w) return "";
      if (t.startsWith(`${w} `)) { t = t.slice(w.length + 1); again = true; }
      if (t.endsWith(` ${w}`)) { t = t.slice(0, -w.length - 1); again = true; }
    }
  }
  return t;
}

/**
 * What Michael's own typed message decides about the sandbox: "apply", "discard" or null.
 * Read from his message only, never from a tool result or the model's text, so words planted in a web page or a
 * file cannot make the sandbox's changes real.
 */
export function sandboxDecisionFromMessage(userText) {
  let t = String(userText || "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc`]/g, "'");
  if (t.includes("?") || /[\u{1F44E}\u{274C}\u{1F6AB}\u{26D4}\u{2716}\u{1F645}]/u.test(t)) return null; // a question, or a thumbs-down / cross
  t = t.replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const liked = LIKES.some((w) => t === w || t.startsWith(`${w} `));
  const disliked = DISLIKES.some((w) => t === w || t.startsWith(`${w} `));
  t = stripEnds(t, [...FILLERS, ...LIKES, ...DISLIKES]);
  // "no" is never a filler ("no commit" is not "commit"). The one place it is allowed: in front of throwing the
  // work away ("no, throw it away"), where it turns the work down.
  const refusal = /^(?:no|nah|nope) (.+)$/.exec(t);
  if (refusal) return DROP_PHRASES.has(stripEnds(refusal[1], FILLERS)) && !liked ? "discard" : null;
  if (/\b(?:no|not|never|nah|nope)\b|n't\b|\bdont\b/.test(t)) return null;
  if (KEEP_PHRASES.has(t)) return disliked ? null : "apply";
  if (DROP_PHRASES.has(t)) return liked ? null : "discard";
  return null;
}

const DECISION_TOOL_FOR = { apply: "apply_sandbox_changes", discard: "discard_sandbox" };

/** The tools the model is offered. apply/discard are offered only when Michael's own message asks for that one. */
export function rickToolsFor(sandbox, userText = "") {
  if (sandbox) return toolsForSandboxMode(RICK_SECURITY_TOOLS);
  const want = DECISION_TOOL_FOR[sandboxDecisionFromMessage(userText)];
  return [...RICK_SECURITY_TOOLS, SANDBOX_STATUS_TOOL, ...SANDBOX_DECISION_TOOLS.filter((t) => t.function.name === want)];
}

/** Folders whose files are never read or written by the chat tools, whatever the file is called. */
function secretFolders() {
  const home = os.homedir();
  // Everything the sandbox hides (lib/chat-sandbox.js HIDDEN_IN_HOME) is refused here too, files and folders alike.
  const list = [...new Set([".ssh", ".gnupg", ".aws", ".hermes", ".config/gh", ".config/rick", ...HIDDEN_IN_HOME])]
    .filter((d) => d !== ".chat-sandbox-trash")
    .map((d) => path.join(home, d));
  // HERMES_HOME may be written the Windows way; it is compared in the same Linux form as the paths the tools get.
  if (process.env.HERMES_HOME) list.push(path.resolve(linuxPath(process.env.HERMES_HOME)));
  list.push(path.resolve(dataDir()));
  return list;
}

/**
 * Why this path must not be read or written, or "" when it may. Checks the path as typed AND the real file it
 * leads to (links, ../ and ~/ are followed first), so another spelling of a secrets file is refused too.
 */
/** The one place a typed path becomes a real one: ~/ is the home folder, anything relative starts at the server's own folder. */
export function resolveToolPath(p) {
  let typed = linuxPath(p);
  if (typed === "~" || typed.startsWith("~/")) typed = path.join(os.homedir(), typed.slice(1));
  return path.resolve(typed);
}

export function secretPathReason(p) {
  const abs = resolveToolPath(p);
  let real = abs;
  try {
    real = fs.realpathSync(abs);
  } catch {
    try {
      real = path.join(fs.realpathSync(path.dirname(abs)), path.basename(abs));
    } catch {
      /* the folder does not exist yet: the typed path is all there is */
    }
  }
  for (const c of new Set([abs, real])) {
    if (isSecretFilePath(c)) return "is a secrets file";
    if (c.startsWith("/proc/") && /\/(environ|mem|maps|cmdline|auxv)$/.test(c)) return "holds a running program's environment";
    for (const dir of secretFolders()) {
      let d = dir;
      try {
        d = fs.realpathSync(dir);
      } catch {
        /* not there */
      }
      if (c === d || c.startsWith(d + path.sep) || c === dir || c.startsWith(dir + path.sep)) return "is inside a secrets folder";
    }
  }
  return "";
}

async function backupBefore(paths = []) {
  if (process.env.RICK_REPO_BACKUP === "0") return;
  // A test run never touches the real repos: it backs up only when it names its own backup folder.
  if (process.env.NODE_TEST_CONTEXT && !process.env.RICK_REPO_BACKUP_DIR) return;
  const extra = [];
  for (const p of paths) {
    const root = await repoRootOf(p).catch(() => null);
    if (root) extra.push(root);
  }
  await backupReposIfDue({ extraRepos: extra }).catch(() => null);
}

/** After a live-chat edit was committed: the self-edit guard (lib/self-edit-guard.js). Text to append, or "". */
async function selfEditGuardAfterCommit(target, summary, ctx = {}) {
  try {
    const dir = path.dirname(target);
    const top = await run("git", ["-C", dir, "rev-parse", "--show-toplevel"]);
    const sha = await run("git", ["-C", dir, "rev-parse", "HEAD"]);
    if (top.code !== 0 || sha.code !== 0) return "";
    return await guardSelfEdit({ filePath: target, repoDir: top.stdout.trim(), sha: sha.stdout.trim(), reason: ctx.userText || summary, post: ctx.post });
  } catch (e) {
    return ` (self-edit guard error: ${String(e?.message || e).slice(0, 200)})`;
  }
}

async function autoCommitIfInGitRepo(filePath, host, summary) {
  const dir = path.dirname(filePath);
  const runGit = (args) =>
    host === "3090"
      ? run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, `git -C ${shq(dir)} ${args.map(shq).join(" ")}`])
      : run("git", ["-C", dir, ...args]);
  const inTree = await runGit(["rev-parse", "--is-inside-work-tree"]);
  if (inTree.code !== 0 || inTree.stdout.trim() !== "true") return null;
  const branchCheck = await runGit(["symbolic-ref", "-q", "--short", "HEAD"]);
  if (branchCheck.code !== 0 || !branchCheck.stdout.trim()) {
    // Detached HEAD (common for a pinned deploy worktree) — move to a durable branch first so
    // live-chat edit commits are never orphaned / liable to be garbage-collected.
    await runGit(["checkout", "-B", "rick-live-chat-edits"]);
  }
  await runGit(["add", "--", filePath]);
  const msg = `Rick live-chat edit: ${summary || filePath}\n\nCo-Authored-By: Rick <noreply@rick.local>`;
  const commit = await runGit([
    "-c",
    "user.name=Rick (live chat)",
    "-c",
    "user.email=rick-chat@local",
    "commit",
    "-q",
    "-m",
    msg,
    "--", // only this file: work Michael or a worker already staged is not swept into Rick's commit
    filePath,
  ]);
  if (commit.code !== 0 && /nothing to commit/i.test(commit.stdout + commit.stderr)) return "no change to commit";
  return commit.code === 0 ? "committed" : `commit failed: ${(commit.stderr || commit.stdout).slice(0, 500)}`;
}

let lookCounter = 0;

export async function executeRickSecurityTool(name, args, ctx = {}) {
  const a = args && typeof args === "object" ? args : {};
  const host = a.host === "3090" ? "3090" : "local";
  try {
    if (name === "write_file" && typeof a.content === "string" && a.content.includes(REMOVED)) {
      // Sandbox or not: a kept sandbox change would carry the placeholder onto the real file just the same.
      return `BLOCKED: the content holds the placeholder "${REMOVED}". That text stands where a secret was blanked out of something you read; writing it back would replace the real value. Change the file with a small edit command instead of rewriting it whole.`;
    }
    // Sandbox button on: every tool call goes to the sandbox or is refused. Nothing below this line runs.
    if (ctx.sandbox) return await executeToolInSandbox(name, a, { cwd: WORKDIR, config: ctx.sandboxConfig, pathCheck: secretPathReason });
    if (name === "apply_sandbox_changes" || name === "discard_sandbox") {
      // Only Michael decides: his button (the server route) or his own typed message. The model's wish is not enough.
      const said = DECISION_TOOL_FOR[sandboxDecisionFromMessage(ctx.userText)];
      if (ctx.fromButton !== true && said !== name) {
        return 'Not run: Michael has not said to do that in this message. Ask him to say "make the change" or "throw it away" on its own, or to press Keep changes or Throw away on the chat page.';
      }
    }
    const decided = await executeSandboxDecisionTool(name, {
      config: ctx.sandboxConfig,
      beforeApply: (pending) => backupBefore(pending.map((c) => c.path)),
      afterApply: async (applied) => {
        const notes = new Set();
        for (const c of applied.slice(0, 200)) {
          const r = await autoCommitIfInGitRepo(c.path, "local", `from the sandbox: ${path.basename(c.path)}`).catch(() => null);
          if (r) notes.add(r);
          if (r === "committed") { const g = await selfEditGuardAfterCommit(c.path, path.basename(c.path), ctx); if (g) notes.add(g.trim()); }
        }
        return notes.size ? `git: ${[...notes].join(", ")}` : "";
      },
    });
    if (decided != null) return decided;
    if (name === "run_tests") {
      if (typeof a.folder !== "string" || !a.folder) return "error: folder is required";
      if (isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      return describeTests(await runTests({ folder: resolveToolPath(a.folder), command: typeof a.command === "string" ? a.command : "" }));
    }
    if (name === "dev_server") {
      if (typeof a.folder === "string" && a.folder && isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      return await devServer({ action: a.action, folder: typeof a.folder === "string" && a.folder ? resolveToolPath(a.folder) : undefined, command: typeof a.command === "string" ? a.command : "", port: a.port, id: typeof a.id === "string" ? a.id : "" });
    }
    if (name === "edit_file") {
      if (typeof a.path !== "string" || !a.path) return "error: path is required";
      if (isNetworkPath(a.path)) return NETWORK_PATH_REFUSAL;
      if (host === "3090") return "error: edit_file works on this PC only; for the 3090 read the file, then write_file with host \"3090\".";
      if (typeof a.old_text !== "string" || !a.old_text) return "error: old_text is required";
      if (typeof a.new_text !== "string") return "error: new_text is required";
      if (a.new_text.includes(REMOVED)) return `BLOCKED: new_text holds the placeholder "${REMOVED}", which stands where a secret was blanked out; writing it would replace the real value.`;
      const secretWhy = secretPathReason(a.path);
      if (secretWhy) return `BLOCKED: ${a.path} ${secretWhy} (hermes.env / .env / keys) — editing it needs Michael's explicit yes first, even in live chat.`;
      const target = resolveToolPath(a.path);
      let before;
      try { before = fs.readFileSync(target, "utf8"); } catch { return `error: cannot read ${a.path} (edit_file changes a file that exists; use write_file to create one)`; }
      const rep = replaceOnce(before, a.old_text, a.new_text);
      if (rep.error) return `error: ${rep.error}`;
      await backupBefore([target]);
      fs.writeFileSync(target, rep.text);
      if (typeof ctx.onFileChange === "function") { try { ctx.onFileChange({ path: a.path, file: target, before, after: rep.text }); } catch { /* the panel is a bonus */ } }
      const committed = await autoCommitIfInGitRepo(target, host, a.path);
      const guard = committed === "committed" ? await selfEditGuardAfterCommit(target, a.path, ctx) : "";
      const spacing = rep.how === "exact" ? "" : "; old_text matched with different spacing, the file's indentation was kept";
      return committed ? `ok (${committed}${spacing})${guard}` : `ok (not inside a git repo — no auto-commit${spacing})`;
    }
    if (name === "search_code") {
      if (typeof a.folder !== "string" || !a.folder) return "error: folder is required";
      if (isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      if (host === "3090") return "error: search_code works on this PC only; use run_shell with host \"3090\" for the 3090.";
      return await searchCode({ pattern: a.pattern, folder: resolveToolPath(a.folder), glob: a.glob, regex: a.regex === true, caseSensitive: a.case_sensitive === true });
    }
    if (name === "list_files") {
      if (typeof a.folder !== "string" || !a.folder) return "error: folder is required";
      if (isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      if (host === "3090") return "error: list_files works on this PC only; use run_shell with host \"3090\" for the 3090.";
      return listFiles({ folder: resolveToolPath(a.folder), depth: a.depth });
    }
    if (name === "git") {
      if (typeof a.folder !== "string" || !a.folder) return "error: folder is required";
      if (isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      if (host === "3090") return "error: git works on this PC only; use run_shell with host \"3090\" for the 3090.";
      return await gitTool({ action: a.action, folder: resolveToolPath(a.folder), path: typeof a.path === "string" ? a.path : undefined, sha: a.sha, count: a.count, staged: a.staged === true, backup: (paths) => backupBefore(paths) });
    }
    if (name === "lint") {
      if (typeof a.folder !== "string" || !a.folder) return "error: folder is required";
      if (isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      if (host === "3090") return "error: lint works on this PC only; use run_shell with host \"3090\" for the 3090.";
      return await lint({ folder: resolveToolPath(a.folder) });
    }
    if (name === "add_dependency") {
      if (typeof a.folder !== "string" || !a.folder) return "error: folder is required";
      if (isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      if (host === "3090") return "error: add_dependency works on this PC only; use run_shell with host \"3090\" for the 3090.";
      return await addDependency({ name: a.name, version: a.version, folder: resolveToolPath(a.folder), manager: a.manager, dev: a.dev === true });
    }
    if (name === "web_search") return (await webSearch({ query: a.query, focus: a.focus, deep: a.deep === true, maxResults: a.maxResults })).text;
    if (name === "read_docs") return await readDocs(a);
    if (name === "design_lookup") return designLookup(a);
    if (name === "search_library" && libraryEnabled()) return runLibraryTool(a);
    if (name === "make_design_system") { if (typeof a.folder === "string" && isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL; return makeDesignSystem(a, { resolve: resolveToolPath, onFileChange: ctx.onFileChange }); }
    if (name === "scaffold_app") { if (typeof a.folder === "string" && isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL; return scaffoldApp(a, { resolve: resolveToolPath, onFileChange: ctx.onFileChange }); }
    if (MEMORY_TOOL_NAMES.has(name)) return runMemoryTool(name, a, ctx.tenantBindKey);
    if (name === "project_memory") return runProjectMemoryTool({ ...a, folder: typeof a.folder === "string" && a.folder ? resolveToolPath(a.folder) : a.folder }, ctx.tenantBindKey);
    if (name === "ask_stronger_model") return await runAskStrongerModel(a, { tenantBindKey: ctx.tenantBindKey, caller: "rick", resolvePath: (f) => resolveToolPath(f), secretReason: (f) => secretPathReason(f) });
    if (name === "secrets") return runSecretsTool(a, { resolvePath: (f) => resolveToolPath(f) });
    if (name === "plan") return runPlanTool(a, ctx.tenantBindKey, typeof ctx.changedFiles === "function" ? ctx.changedFiles() : null);
    if (name === "spawn_worker") {
      if (typeof a.folder === "string" && a.folder && isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      return spawnWorker({ task: a.task, folder: typeof a.folder === "string" && a.folder ? resolveToolPath(a.folder) : "", context: a.context, tenantBindKey: ctx.tenantBindKey, userText: ctx.userText });
    }
    if (name === "workers") return await runWorkersTool(a, ctx.tenantBindKey);
    if (name === "deliver") {
      if (typeof a.folder !== "string" || !a.folder) return "error: folder is required";
      if (isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      // The delivery gate (lib/done-gate.js deliveryCheck): tests, look, phone run and the Inspector's grade, in code.
      let verified = "";
      if (typeof ctx.deliveryCheck === "function") { const v = await ctx.deliveryCheck(resolveToolPath(a.folder)); if (!v.ok) return v.text; verified = v.verified || ""; }
      const delivered = await deliverProject({ folder: resolveToolPath(a.folder), title: a.title, tested: a.tested, version: a.version, verified, apk: typeof a.apk === "string" && a.apk ? resolveToolPath(a.apk) : undefined }, { tenantBindKey: ctx.tenantBindKey, saveChatFile });
      // design memory (12-29): an A/B delivery becomes a learned entry the knowledge base retrieves next time
      const mem = delivered.ok ? recordDesignMemory({ folder: resolveToolPath(a.folder), title: a.title, userText: ctx.userText, verified, kind: delivered.kind }) : null;
      // fine-tuning data (12-29): every delivery, good or bad, is one labelled line under <data>/training
      if (delivered.ok) recordTrainingExample({ folder: resolveToolPath(a.folder), title: a.title, userText: ctx.userText, verified, kind: delivered.kind, who: "rick" });
      return describeDelivery(delivered) + (mem?.saved ? `\n(Design memory: this delivery was saved as a learned design${mem.won ? `, built from concept ${mem.won}` : ""}; it will be retrieved for similar requests.)` : "");
    }
    if (name === "build_android") {
      if (typeof a.folder !== "string" || !a.folder) return "error: folder is required";
      if (isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      return await buildAndDescribe({ folder: resolveToolPath(a.folder) }, { tenantBindKey: ctx.tenantBindKey, saveChatFile });
    }
    if (name === "run_android") {
      for (const k of ["folder", "apk"]) if (typeof a[k] === "string" && a[k] && isNetworkPath(a[k])) return NETWORK_PATH_REFUSAL;
      lookCounter += 1;
      return await runAndDescribe({ folder: typeof a.folder === "string" && a.folder ? resolveToolPath(a.folder) : undefined, apk: typeof a.apk === "string" && a.apk ? resolveToolPath(a.apk) : undefined, appId: typeof a.appId === "string" ? a.appId : "", stop: a.stop === true }, { tenantBindKey: ctx.tenantBindKey, saveChatFile, counter: () => lookCounter, design: { vision: rickVision(), userText: ctx.userText } });
    }
    if (name === "look_at_image") {
      if (typeof a.path !== "string" || !a.path) return "error: path is required";
      const vision = rickVision();
      const readBytes = async (pth, host) => {
        if (host === "3090") {
          const r = await run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, `base64 -w0 -- ${shq(pth)}`]);
          if (r.code !== 0) throw new Error((r.stderr || r.stdout).slice(0, 300));
          return Buffer.from(r.stdout.trim(), "base64");
        }
        return fs.readFileSync(resolveToolPath(pth));
      };
      return await lookAtImage({ path: a.path, host: a.host, question: a.question, find: a.find }, { readBytes, vision });
    }
    if (name === "look_at_page") {
      if (typeof a.target !== "string" || !a.target) return "error: target is required (a folder with index.html, an .html file, or a URL)";
      const isUrl = /^https?:\/\//i.test(a.target);
      if (!isUrl && isNetworkPath(a.target)) return NETWORK_PATH_REFUSAL;
      const target = isUrl ? a.target : resolveToolPath(a.target);
      lookCounter += 1;
      // design: the screenshot graded against the matching reference app (design-compare.js, 2026-12-28); the general vision review stays off for Rick
      return await lookAndDescribe({ target, steps: a.steps, device: a.device }, { tenantBindKey: ctx.tenantBindKey, saveChatFile, counter: () => lookCounter, design: { vision: rickVision(), userText: ctx.userText, capped: ctx.lookCap ? ctx.lookCap(target) : "" } });
    }
    if (name === "scan_code") {
      if (typeof a.folder !== "string" || !a.folder) return "error: folder is required";
      if (isNetworkPath(a.folder)) return NETWORK_PATH_REFUSAL;
      return describeScan(scanCode(resolveToolPath(a.folder)));
    }
    if (name === "run_shell") {
      if (typeof a.command !== "string" || !a.command.trim()) return "error: command is required";
      const blocked = catastrophicShellReason(a.command);
      if (blocked) {
        return `BLOCKED: this command ${blocked} — that needs Michael's explicit yes first, even in live chat. Ask him before trying an alternative that does the same thing.`;
      }
      const r =
        host === "3090"
          ? await run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, a.command])
          : (await backupBefore(), await run("/bin/bash", ["-lc", a.command], { cwd: WORKDIR }));
      return fmt(r);
    }
    if (name === "read_file") {
      if (typeof a.path !== "string" || !a.path) return "error: path is required";
      if (host !== "3090" && isNetworkPath(a.path)) return NETWORK_PATH_REFUSAL;
      const secretWhy = host === "3090" ? (isSecretFilePath(a.path) ? "is a secrets file" : "") : secretPathReason(a.path);
      if (secretWhy) {
        return `BLOCKED: ${a.path} ${secretWhy}. What it holds must not be sent to the model provider, so it was not read.`;
      }
      if (host === "3090") {
        const r = await run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, `cat -- ${shq(a.path)}`]);
        return r.code === 0 ? r.stdout.slice(0, 40_000) : `error: ${(r.stderr || r.stdout).slice(0, 2000)}`;
      }
      try {
        // read the very path that was checked, so a relative spelling cannot point somewhere else
        return fs.readFileSync(resolveToolPath(a.path), "utf8").slice(0, 40_000);
      } catch (e) {
        return `error: ${e.message}`;
      }
    }
    if (name === "write_file") {
      if (typeof a.path !== "string" || !a.path) return "error: path is required";
      if (host !== "3090" && isNetworkPath(a.path)) return NETWORK_PATH_REFUSAL;
      if (typeof a.content !== "string") return "error: content is required";
      const secretWhy = host === "3090" ? (isSecretFilePath(a.path) ? "is a secrets file" : "") : secretPathReason(a.path);
      if (secretWhy) {
        return `BLOCKED: ${a.path} ${secretWhy} (hermes.env / .env / keys) — writing to it needs Michael's explicit yes first, even in live chat.`;
      }
      if (host === "3090") {
        const tmp = path.join(WORKDIR, `.rick-remote-write-${process.pid}`);
        fs.writeFileSync(tmp, a.content);
        const r = await run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, `mkdir -p -- ${shq(path.dirname(a.path))}`]);
        if (r.code !== 0) { fs.rmSync(tmp, { force: true }); return `error: ${r.stderr.slice(0, 2000)}`; }
        const up = await run("scp", ["-q", "-o", "ConnectTimeout=8", "-o", "BatchMode=yes", tmp, `${SSH_HOST}:${a.path}`]);
        fs.rmSync(tmp, { force: true });
        if (up.code !== 0) return `error: ${up.stderr.slice(0, 2000)}`;
        const committed = await autoCommitIfInGitRepo(a.path, host, a.path);
        return committed ? `ok (${committed})` : "ok (not inside a git repo — no auto-commit)";
      }
      const target = resolveToolPath(a.path); // write the very path that was checked
      await backupBefore([target]);
      let before = null;
      try { before = fs.readFileSync(target, "utf8"); } catch { before = null; } // null: the file is new
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, a.content);
      if (typeof ctx.onFileChange === "function") { try { ctx.onFileChange({ path: a.path, file: target, before, after: a.content }); } catch { /* the panel is a bonus */ } }
      const committed = await autoCommitIfInGitRepo(target, host, a.path);
      const guard = committed === "committed" ? await selfEditGuardAfterCommit(target, a.path, ctx) : "";
      return committed ? `ok (${committed})${guard}` : "ok (not inside a git repo — no auto-commit)";
    }
    if (name === "fetch_url") {
      if (typeof a.url !== "string" || !a.url) return "error: url is required";
      const r = await fetch(a.url, { method: a.method || "GET", signal: AbortSignal.timeout(20_000) });
      return describeFetchedBody(r, a.url, await r.arrayBuffer());
    }
    if (name === "ask_morty") {
      if (typeof a.message !== "string" || !a.message.trim()) return "error: message is required";
      return await askMorty(a.message);
    }
    return `error: unknown tool "${name}"`;
  } catch (e) {
    return `error: ${String(e?.message || e).slice(0, 2000)}`;
  }
}
