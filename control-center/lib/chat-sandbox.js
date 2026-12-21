// The chat sandbox: a place to try something without changing the real PC.
//
// Rule: while the Sandbox button is on, a chat tool cannot change any real file, cannot reach the network and
// cannot see the secret folders. What it writes lands in a separate "changes" folder, and only a later
// "make the change" (with the button off) copies those files onto the real ones.
//
// How: every command runs inside bubblewrap (the same program the job builder uses). The whole disk is mounted
// read-only, the home folder is an overlay whose writable layer is the changes folder, /mnt (the Windows drives,
// where hermes.env lives) and /tmp are empty, the network is unshared and the environment is cleared.
// The overlay shows the real files as they are, so "edit Rick's own code and run his tests" works on the real
// paths, and the result is a list of changed files rather than a second copy of everything.
//
// Limits, stated plainly: this PC only (not the 3090); no internet inside the sandbox (fetch_url is refused too), so an install that needs
// a download fails there; a folder that is deleted and made again in one sandbox session is applied as a merge.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dataDir } from "./env.js";

const MAX_OUT = 20_000;
const SHELL_TIMEOUT_MS = 180_000;

/** Folders and files under the home folder that the sandbox must not see. */
const HIDDEN_IN_HOME = [
  ".ssh",
  ".gnupg",
  ".aws",
  ".netrc",
  ".git-credentials",
  ".npmrc",
  ".claude",
  ".claude.json",
  ".config/gh",
  ".config/rick",
  ".docker",
  "morty-center/search.env",
  "morty-center/control-center/data",
  "morty-center/control-center/.env",
  "morty-center/hermes",
];

export function sandboxConfig(env = process.env) {
  const who = String(env.ASSISTANT_ID || "rick").replace(/[^a-z0-9_-]/gi, "") || "rick";
  const home = path.resolve(env.CHAT_SANDBOX_HOME || os.homedir());
  const root = path.resolve(env.CHAT_SANDBOX_DIR || path.join("/var/tmp/chat-sandbox", who));
  const extraHidden = String(env.CHAT_SANDBOX_HIDE || "")
    .split(":")
    .map((s) => s.trim())
    .filter(Boolean);
  // Where a real file goes when a kept change deletes or replaces it. Inside the home folder, so the move is a rename.
  const trash = path.resolve(env.CHAT_SANDBOX_TRASH || path.join(home, ".chat-sandbox-trash"));
  return { who, home, root, upper: path.join(root, "changes"), work: path.join(root, "work"), trash, extraHidden };
}

export function sandboxAvailable() {
  try {
    return spawnSync("bwrap", ["--version"], { encoding: "utf8" }).status === 0;
  } catch {
    return false;
  }
}

function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** The bubblewrap argument list, ending right before the command to run. */
export function sandboxArgs(cfg, cwd) {
  if (isInside(cfg.home, cfg.root)) {
    throw new Error("SANDBOX_DIR_INSIDE_HOME");
  }
  fs.mkdirSync(cfg.upper, { recursive: true });
  fs.mkdirSync(cfg.work, { recursive: true });
  const args = ["--ro-bind", "/", "/", "--tmpfs", "/tmp", "--tmpfs", "/mnt", "--dev", "/dev", "--proc", "/proc"];
  args.push("--overlay-src", cfg.home, "--overlay", cfg.upper, cfg.work, cfg.home);
  const hidden = [...HIDDEN_IN_HOME.map((r) => path.join(cfg.home, r)), ...cfg.extraHidden, dataDir()];
  for (const h of hidden) {
    let st;
    try {
      st = fs.statSync(h);
    } catch {
      continue;
    }
    if (st.isDirectory()) args.push("--tmpfs", h);
    else args.push("--ro-bind", "/dev/null", h);
  }
  args.push("--unshare-pid", "--unshare-ipc", "--unshare-uts", "--unshare-net", "--die-with-parent", "--new-session");
  let dir = cfg.home;
  if (cwd && isInside(cfg.home, path.resolve(cwd)) && fs.existsSync(cwd)) dir = path.resolve(cwd);
  args.push("--chdir", dir, "--clearenv");
  const env = {
    HOME: cfg.home,
    PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
    LANG: process.env.LANG || "C.UTF-8",
    TERM: "dumb",
    CHAT_SANDBOX: "1",
  };
  for (const [k, v] of Object.entries(env)) args.push("--setenv", k, v);
  return args;
}

/** Run one bash command inside the sandbox. Never throws; a sandbox that cannot start is reported as exit 126. */
export function runInSandbox(command, opts = {}) {
  const cfg = opts.config || sandboxConfig();
  return new Promise((resolve) => {
    let args;
    try {
      args = sandboxArgs(cfg, opts.cwd);
    } catch (e) {
      resolve({ code: 126, timedOut: false, stdout: "", stderr: `sandbox could not start: ${e.message}` });
      return;
    }
    const child = spawn("bwrap", [...args, "/bin/bash", "-c", String(command)], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const cap = 8 * 1024 * 1024;
    child.stdout.on("data", (d) => {
      if (stdout.length < cap) stdout += d;
    });
    child.stderr.on("data", (d) => {
      if (stderr.length < cap) stderr += d;
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, opts.timeoutMs || SHELL_TIMEOUT_MS);
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ code: 126, timedOut: false, stdout, stderr: `sandbox could not start: ${e.message}` });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: typeof code === "number" ? code : 1, timedOut, stdout, stderr });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(opts.stdin == null ? "" : String(opts.stdin));
  });
}

function isWhiteout(st) {
  return st.isCharacterDevice() && st.rdev === 0;
}

/** Every file the sandbox holds that differs from the real PC: { path (real, absolute), kind: new|changed|deleted }. */
export function sandboxChanges(cfg = sandboxConfig()) {
  const out = [];
  const walk = (dir) => {
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names.sort()) {
      const inUpper = path.join(dir, name);
      const real = path.join(cfg.home, path.relative(cfg.upper, inUpper));
      const st = fs.lstatSync(inUpper);
      if (isWhiteout(st)) out.push({ path: real, kind: "deleted" });
      else if (st.isDirectory()) walk(inUpper);
      else out.push({ path: real, kind: fs.existsSync(real) ? "changed" : "new" });
    }
  };
  walk(cfg.upper);
  return out;
}

function clearFolder(dir) {
  // The overlay leaves a folder nobody may open inside its work folder; open it up before removing.
  const open = (d) => {
    try {
      fs.chmodSync(d, 0o700);
      for (const n of fs.readdirSync(d)) {
        const p = path.join(d, n);
        if (fs.lstatSync(p).isDirectory()) open(p);
      }
    } catch {
      /* best effort */
    }
  };
  open(dir);
  fs.rmSync(dir, { recursive: true, force: true });
}

/** Throw the sandbox's changes away. The real PC is untouched. Returns how many files were dropped. */
export function discardSandbox(cfg = sandboxConfig()) {
  const n = sandboxChanges(cfg).length;
  clearFolder(cfg.upper);
  clearFolder(cfg.work);
  return n;
}

function isGitInternal(real) {
  return real.split(path.sep).includes(".git");
}

/** Move (never delete) the real file or folder into the trash folder. Throws when it cannot be moved. */
function moveToTrash(real, cfg, stamp) {
  if (!fs.lstatSync(real, { throwIfNoEntry: false })) return;
  const dest = path.join(cfg.trash, stamp, path.relative(cfg.home, real));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(real, dest);
}

/**
 * Copy the sandbox's changes onto the real files, then empty the sandbox.
 * Nothing real is deleted: a file a change removes or replaces is first MOVED to the trash folder
 * (<home>/.chat-sandbox-trash/<time>/...), and if it cannot be moved the change is skipped.
 * Files inside a .git folder are never copied (a commit made in the sandbox stays in the sandbox).
 * Returns { applied: [{path, kind}], skipped: [{path, why}], trash }.
 */
export function applySandboxChanges(cfg = sandboxConfig()) {
  const applied = [];
  const skipped = [];
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  for (const c of sandboxChanges(cfg)) {
    if (isGitInternal(c.path)) {
      skipped.push({ path: c.path, why: "inside a .git folder" });
      continue;
    }
    const inUpper = path.join(cfg.upper, path.relative(cfg.home, c.path));
    try {
      if (c.kind === "deleted") {
        moveToTrash(c.path, cfg, stamp);
      } else {
        fs.mkdirSync(path.dirname(c.path), { recursive: true });
        const st = fs.lstatSync(inUpper);
        moveToTrash(c.path, cfg, stamp);
        if (st.isSymbolicLink()) {
          fs.symlinkSync(fs.readlinkSync(inUpper), c.path);
        } else {
          fs.copyFileSync(inUpper, c.path);
          fs.chmodSync(c.path, st.mode & 0o777);
        }
      }
      applied.push(c);
    } catch (e) {
      skipped.push({ path: c.path, why: String(e?.code || e?.message || e) });
    }
  }
  clearFolder(cfg.upper);
  clearFolder(cfg.work);
  return { applied, skipped, trash: path.join(cfg.trash, stamp) };
}

function listChanges(changes) {
  if (!changes.length) return "The sandbox holds no changes.";
  const lines = changes.slice(0, 200).map((c) => `${c.kind}: ${c.path}`);
  const more = changes.length > 200 ? `\n... and ${changes.length - 200} more` : "";
  return `The sandbox holds ${changes.length} changed file${changes.length === 1 ? "" : "s"} (the real files are untouched):\n${lines.join("\n")}${more}`;
}

const fmt = (r) =>
  `exit ${r.code}${r.timedOut ? " (timed out after 3 minutes)" : ""}\n--- stdout ---\n${r.stdout.slice(0, MAX_OUT)}\n--- stderr ---\n${r.stderr.slice(0, MAX_OUT / 2)}`;
const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

/** Tools the model gets in every mode. */
export const SANDBOX_STATUS_TOOL = {
  type: "function",
  function: {
    name: "sandbox_changes",
    description:
      "List the files the sandbox holds that differ from the real PC (new, changed, deleted). Use it to tell Michael what a sandbox run would change.",
    parameters: { type: "object", properties: {} },
  },
};

/** Tools the model gets only while the Sandbox button is OFF. */
export const SANDBOX_DECISION_TOOLS = [
  {
    type: "function",
    function: {
      name: "apply_sandbox_changes",
      description:
        "Copy the sandbox's changes onto the real files, then empty the sandbox. Only when Michael has just said to keep them (for example 'make the change', 'commit it', 'I like it').",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "discard_sandbox",
      description: "Throw the sandbox's changes away. Only when Michael has just said to drop them.",
      parameters: { type: "object", properties: {} },
    },
  },
];

export const SANDBOX_MODE_TOOL_NAMES = new Set(["run_shell", "read_file", "write_file", "sandbox_changes"]);

/** Keep only the tools that work in the sandbox, plus the status tool. */
export function toolsForSandboxMode(allTools) {
  const kept = allTools.filter((t) => SANDBOX_MODE_TOOL_NAMES.has(t?.function?.name));
  if (!kept.some((t) => t.function.name === "sandbox_changes")) kept.push(SANDBOX_STATUS_TOOL);
  return kept;
}

export const SANDBOX_ON_PROMPT =
  "SANDBOX MODE IS ON for this message (Michael pressed the Sandbox button). Your run_shell, read_file and write_file now run in a sandbox on this PC: you see the real files, but nothing you write or delete touches them; your changes are held aside. There is no internet and no 3090 inside the sandbox, and secret folders are empty. Do the work, then call sandbox_changes and tell Michael in plain words what would change and whether it worked. Do not say anything was changed for real. To keep the changes he turns the button off and tells you to make the change.";

export const SANDBOX_OFF_PROMPT =
  "SANDBOX: Michael has a Sandbox button on the chat box. When it is on, your tools run in a sandbox and nothing real changes. With it off (now), sandbox_changes lists what the sandbox holds, apply_sandbox_changes copies those changes onto the real files, and discard_sandbox throws them away. Use apply or discard only when Michael has just told you to.";

/**
 * Run one tool call in sandbox mode. Returns the text for the model, or null when the tool is not a sandbox tool.
 * A tool that does not work in the sandbox is refused in plain words and nothing runs.
 */
export async function executeToolInSandbox(name, args, opts = {}) {
  const a = args && typeof args === "object" ? args : {};
  const cfg = opts.config || sandboxConfig();
  if (name === "sandbox_changes") return listChanges(sandboxChanges(cfg));
  if (!SANDBOX_MODE_TOOL_NAMES.has(name)) {
    return `Not run: ${name} does not work while the Sandbox button is on, because it would change something outside the sandbox. Tell Michael to turn the button off if he wants it.`;
  }
  if (a.host === "3090") return "Not run: the sandbox works on this PC only, not on the 3090.";
  if (!sandboxAvailable()) return "Not run: the sandbox program (bubblewrap) is not installed on this PC, so nothing was tried.";
  if (name === "run_shell") {
    if (typeof a.command !== "string" || !a.command.trim()) return "error: command is required";
    return fmt(await runInSandbox(a.command, { config: cfg, cwd: opts.cwd }));
  }
  if (typeof a.path !== "string" || !a.path) return "error: path is required";
  if (name === "read_file") {
    const r = await runInSandbox(`cat -- ${shq(a.path)}`, { config: cfg, cwd: opts.cwd });
    return r.code === 0 ? r.stdout.slice(0, 40_000) : `error: ${(r.stderr || r.stdout).slice(0, 2000)}`;
  }
  if (typeof a.content !== "string") return "error: content is required";
  const r = await runInSandbox(`mkdir -p -- ${shq(path.dirname(a.path))} && cat > ${shq(a.path)}`, {
    config: cfg,
    cwd: opts.cwd,
    stdin: a.content,
  });
  return r.code === 0
    ? "ok (written in the sandbox only; the real file is untouched)"
    : `error: ${(r.stderr || r.stdout).slice(0, 2000)}`;
}

/**
 * Run a decision tool (button off). `afterApply(applied)` lets the caller commit or back up; its text is appended.
 * Returns null when the tool is not one of these.
 */
export async function executeSandboxDecisionTool(name, opts = {}) {
  const cfg = opts.config || sandboxConfig();
  if (name === "sandbox_changes") return listChanges(sandboxChanges(cfg));
  if (name === "discard_sandbox") {
    const n = discardSandbox(cfg);
    return n ? `Dropped ${n} sandbox change${n === 1 ? "" : "s"}. The real files were never touched.` : "The sandbox was already empty.";
  }
  if (name !== "apply_sandbox_changes") return null;
  const pending = sandboxChanges(cfg);
  if (!pending.length) return "The sandbox holds no changes, so nothing was copied.";
  if (opts.beforeApply) await opts.beforeApply(pending);
  const { applied, skipped, trash } = applySandboxChanges(cfg);
  let text = `Copied ${applied.length} change${applied.length === 1 ? "" : "s"} onto the real files:\n${applied.map((c) => `${c.kind}: ${c.path}`).join("\n")}`;
  if (fs.existsSync(trash)) text += `\nThe files these changes replaced or removed were moved, not deleted, to ${trash}`;
  if (skipped.length) text += `\nNot copied (${skipped.length}):\n${skipped.map((s) => `${s.path} (${s.why})`).join("\n")}`;
  if (opts.afterApply) {
    const extra = await opts.afterApply(applied);
    if (extra) text += `\n${extra}`;
  }
  return text;
}

/** What the chat page shows next to the button. */
/**
 * Keep or throw away on Michael's button press: the audit row is written FIRST, and when it cannot be written
 * nothing is copied or thrown away (the error has code SANDBOX_AUDIT_FAILED).
 */
export async function auditedSandboxDecision({ audit, run }) {
  try {
    audit();
  } catch (cause) {
    const err = new Error("SANDBOX_AUDIT_FAILED");
    err.code = "SANDBOX_AUDIT_FAILED";
    err.cause = cause;
    throw err;
  }
  return await run();
}

export function sandboxSummary(cfg = sandboxConfig()) {
  let changes = [];
  try {
    changes = sandboxChanges(cfg);
  } catch {
    /* an unreadable sandbox reads as empty */
  }
  return { available: sandboxAvailable(), count: changes.length, files: changes.slice(0, 50) };
}
