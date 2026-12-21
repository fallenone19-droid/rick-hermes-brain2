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
export const HIDDEN_IN_HOME = [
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
  ".hermes",
  ".chat-sandbox-trash",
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

/**
 * A Windows-style path (C:\Users\name\file.txt, C:/Users/name, or just C:) as the Linux path of the same file on this
 * PC (/mnt/c/Users/name/file.txt). The tools run on Linux, where the Windows form would otherwise become one odd
 * file NAME inside the working folder. Any other path comes back unchanged. CHAT_WINDOWS_DRIVES_ROOT moves /mnt (tests).
 */
export function linuxPath(p, env = process.env) {
  const text = String(p || "");
  const m = /^([A-Za-z]):(?:[\\/](.*))?$/s.exec(text);
  if (!m) return text;
  const root = env.CHAT_WINDOWS_DRIVES_ROOT || "/mnt";
  return `${root}/${m[1].toLowerCase()}${m[2] ? `/${m[2].replace(/\\/g, "/")}` : ""}`;
}

/** A Windows network path (\\server\share\file). It has no Linux form here, so the file tools refuse it by name. */
export function isNetworkPath(p) {
  return /^\\\\[^\\]/.test(String(p || ""));
}

export const NETWORK_PATH_REFUSAL = "Not done: a Windows network path (\\\\server\\share) cannot be used here. Give the Linux path of the file instead.";

/** Where a path really leads: links are followed for the part that exists, the rest is appended. */
function realOf(p) {
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(cur), ...rest);
    } catch {
      const up = path.dirname(cur);
      if (up === cur) return path.resolve(p);
      rest.unshift(path.basename(cur));
      cur = up;
    }
  }
}

const MARKER = ".chat-sandbox-folder";

/**
 * Refuse a sandbox folder that could be, hold or point at real files. Checked on the REAL paths (links followed):
 * not inside the home folder, not a parent of it, not the top of the disk, `changes` / `work` not links, and the
 * folder must be one this program made: it carries a marker file, or it is new or empty (the marker is then
 * written). A folder that already holds other things is never taken over. Everything that writes or clears
 * the sandbox folders asks this first, so a wrong setting can never make "throw away" remove real work.
 */
export function assertSafeSandboxConfig(cfg) {
  const bad = (why) => {
    const e = new Error(why);
    e.code = why;
    return e;
  };
  if (!cfg.root) throw bad("SANDBOX_DIR_UNSAFE");
  const root = realOf(cfg.root);
  const home = realOf(cfg.home);
  if (root === path.parse(root).root) throw bad("SANDBOX_DIR_UNSAFE");
  if (isInside(home, root) || isInside(root, home)) throw bad("SANDBOX_DIR_INSIDE_HOME");
  if (isInside(root, realOf(cfg.trash))) throw bad("SANDBOX_DIR_UNSAFE");
  for (const p of [cfg.upper, cfg.work]) {
    const st = lst(p);
    if (st && (st.isSymbolicLink() || !st.isDirectory())) throw bad("SANDBOX_DIR_IS_A_LINK");
  }
  if (!lst(cfg.root)) {
    fs.mkdirSync(cfg.root, { recursive: true });
    fs.writeFileSync(path.join(cfg.root, MARKER), "This folder belongs to the chat sandbox. Everything in it can be emptied.\n");
  } else if (!lst(path.join(cfg.root, MARKER))) {
    if (fs.readdirSync(cfg.root).length) throw bad("SANDBOX_DIR_NOT_OURS");
    fs.writeFileSync(path.join(cfg.root, MARKER), "This folder belongs to the chat sandbox. Everything in it can be emptied.\n");
  }
}

/** The bubblewrap argument list, ending right before the command to run. */
export function sandboxArgs(cfg, cwd) {
  assertSafeSandboxConfig(cfg);
  fs.mkdirSync(cfg.upper, { recursive: true });
  fs.mkdirSync(cfg.work, { recursive: true });
  // /run is emptied too: it holds the systemd user bus and agent sockets, and a program that can talk to those
  // can ask a service OUTSIDE the sandbox to run a command for it.
  const args = ["--ro-bind", "/", "/", "--tmpfs", "/tmp", "--tmpfs", "/mnt", "--tmpfs", "/run", "--dev", "/dev", "--proc", "/proc"];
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

/** lstat that answers null instead of throwing (a missing file, or a path that runs through a file). */
function lst(p) {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
}

function isWhiteout(st) {
  return st.isCharacterDevice() && st.rdev === 0;
}

/**
 * Folders the sandbox REPLACED (removed, then made again). The overlay marks them with an attribute Node cannot
 * read, so one small python3 call lists them. When that fails the list is empty: files that were in the old
 * folder are then simply not reported as deleted (nothing extra is removed).
 */
function replacedFolders(upper) {
  const code =
    "import os,sys,json\nout=[]\nfor r,ds,fs in os.walk(sys.argv[1]):\n for d in ds:\n  p=os.path.join(r,d)\n  try:\n   if os.getxattr(p,'user.overlay.opaque',follow_symlinks=False)==b'y': out.append(p)\n  except OSError: pass\nprint(json.dumps(out))";
  try {
    const r = spawnSync("python3", ["-c", code, upper], { encoding: "utf8", timeout: 20_000 });
    return new Set(r.status === 0 ? JSON.parse(r.stdout) : []);
  } catch {
    return new Set();
  }
}

/**
 * Everything the sandbox holds that differs from the real PC: { path (real, absolute), kind: new|changed|deleted }.
 * `folder: true` marks a new empty folder; `special: true` marks a pipe, socket or device (never copied).
 */
export function sandboxChanges(cfg = sandboxConfig()) {
  const out = [];
  let top;
  try {
    assertSafeSandboxConfig(cfg);
    top = fs.readdirSync(cfg.upper);
  } catch {
    return out;
  }
  if (!top.length) return out;
  const replaced = replacedFolders(cfg.upper);
  // `gone` is true below a folder the sandbox replaced: every real file there that the sandbox does not hold is deleted.
  const walk = (dir, gone) => {
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch {
      return false; // a folder that cannot be opened: the caller lists it as unreadable, never as empty
    }
    for (const name of names.sort()) {
      const inUpper = path.join(dir, name);
      const real = path.join(cfg.home, path.relative(cfg.upper, inUpper));
      const st = lst(inUpper);
      const realSt = lst(real);
      if (!st) {
        out.push({ path: real, kind: "new", unreadable: true }); // a name this program cannot read back
      } else if (isWhiteout(st)) {
        out.push({ path: real, kind: "deleted" });
      } else if (st.isDirectory()) {
        const goneHere = gone || replaced.has(inUpper);
        if (realSt && !realSt.isDirectory()) {
          out.push({ path: real, kind: "deleted" }); // a real file stands where the sandbox made a folder
        } else if (realSt && goneHere) {
          let inside = [];
          let old = [];
          try {
            inside = fs.readdirSync(inUpper);
            old = fs.readdirSync(real);
          } catch {
            /* listed as unreadable below, or nothing real to remove */
          }
          for (const o of old.sort()) {
            if (!inside.includes(o)) out.push({ path: path.join(real, o), kind: "deleted" });
          }
        }
        const before = out.length;
        const opened = walk(inUpper, goneHere);
        if (opened === false) out.push({ path: real, kind: realSt ? "changed" : "new", unreadable: true });
        else if (out.length === before && (!realSt || !realSt.isDirectory())) out.push({ path: real, kind: "new", folder: true });
      } else if (st.isFile() || st.isSymbolicLink()) {
        out.push({ path: real, kind: realSt ? "changed" : "new" });
      } else {
        out.push({ path: real, kind: realSt ? "changed" : "new", special: true });
      }
    }
    return true;
  };
  walk(cfg.upper, false);
  return out;
}

function clearFolder(dir) {
  // The overlay leaves a folder nobody may open inside its work folder, and a sandboxed command can leave
  // folders with no permissions or names Node cannot read back. The system tools handle all of those.
  if (!lst(dir)) return;
  spawnSync("chmod", ["-R", "u+rwx", "--", dir], { timeout: 60_000 });
  spawnSync("rm", ["-rf", "--", dir], { timeout: 60_000 });
  if (lst(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

/** Throw the sandbox's changes away. The real PC is untouched. Returns how many files were dropped. */
export function discardSandbox(cfg = sandboxConfig()) {
  assertSafeSandboxConfig(cfg);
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
  if (!lst(real)) return;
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
  assertSafeSandboxConfig(cfg);
  const applied = [];
  const skipped = [];
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  for (const c of sandboxChanges(cfg)) {
    if (isGitInternal(c.path)) {
      skipped.push({ path: c.path, why: "inside a .git folder", dropped: true });
      continue;
    }
    if (c.special) {
      skipped.push({ path: c.path, why: "not an ordinary file (a pipe, socket or device)", dropped: true });
      continue;
    }
    if (c.unreadable) {
      skipped.push({ path: c.path, why: "it cannot be opened or its name cannot be read" }); // stays in the sandbox
      continue;
    }
    const inUpper = path.join(cfg.upper, path.relative(cfg.home, c.path));
    try {
      if (c.kind === "deleted") {
        moveToTrash(c.path, cfg, stamp);
      } else if (c.folder) {
        fs.mkdirSync(c.path, { recursive: true });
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
  const kept = skipped.filter((x) => !x.dropped);
  if (!kept.length) {
    clearFolder(cfg.upper);
    clearFolder(cfg.work);
  }
  // Otherwise the sandbox is left exactly as it is: a change that could not be copied is not lost, the ones that
  // were copied simply list as "changed" with the same content, and Keep can be pressed again.
  return { applied, skipped, kept, trash: path.join(cfg.trash, stamp) };
}

function listChanges(changes) {
  if (!changes.length) return "The sandbox holds no changes.";
  const lines = changes.slice(0, 200).map((c) => `${c.kind}${c.folder ? " folder" : ""}: ${c.path}`);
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
  if (name === "write_file" && typeof a.content !== "string") return "error: content is required";
  // ~/ means the home folder. Then the SANDBOX says which file the path really leads to (it may hold a link the
  // real PC does not), and the caller's secrets-file rule is asked about both the typed and the real path. What is
  // read here still goes to the model provider, so the rule holds in the sandbox too.
  if (isNetworkPath(a.path)) return NETWORK_PATH_REFUSAL;
  let typed = linuxPath(a.path);
  if (typed === "~" || typed.startsWith("~/")) typed = path.join(cfg.home, typed.slice(1));
  const where = await runInSandbox(`realpath -m -- ${shq(typed)}`, { config: cfg, cwd: opts.cwd });
  const resolved = where.code === 0 ? where.stdout.trim() : "";
  if (!resolved || !path.isAbsolute(resolved)) return `error: ${(where.stderr || "the path could not be worked out").slice(0, 500)}`;
  for (const candidate of new Set([typed, resolved])) {
    const refused = opts.pathCheck ? opts.pathCheck(candidate) : "";
    if (refused) return `BLOCKED: ${a.path} ${refused}. It was not ${name === "read_file" ? "read" : "written"}, in the sandbox or anywhere else.`;
  }
  if (name === "write_file" && !isInside(cfg.home, resolved)) {
    return `Not written: the sandbox only keeps files under ${cfg.home}. ${resolved} is outside it (the rest of the disk is read-only there and /tmp is emptied after every command).`;
  }
  if (name === "read_file") {
    const r = await runInSandbox(`cat -- ${shq(resolved)}`, { config: cfg, cwd: opts.cwd });
    return r.code === 0 ? r.stdout.slice(0, 40_000) : `error: ${(r.stderr || r.stdout).slice(0, 2000)}`;
  }
  const r = await runInSandbox(`mkdir -p -- ${shq(path.dirname(resolved))} && cat > ${shq(resolved)}`, {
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
  if (pending.every((c) => isGitInternal(c.path))) {
    // Only git's own files: a commit made in the sandbox. Copying nothing and emptying the sandbox would lose it silently.
    return "Nothing was copied and the sandbox was left as it is: it only holds git's own files (a commit made in the sandbox). A sandbox commit cannot be kept. Make the file changes again without committing, or throw the sandbox away.";
  }
  if (opts.beforeApply) await opts.beforeApply(pending);
  const { applied, skipped, kept, trash } = applySandboxChanges(cfg);
  let text = `Copied ${applied.length} change${applied.length === 1 ? "" : "s"} onto the real files:\n${applied.map((c) => `${c.kind}: ${c.path}`).join("\n")}`;
  if (fs.existsSync(trash)) text += `\nThe files these changes replaced or removed were moved, not deleted, to ${trash}`;
  if (skipped.length) text += `\nNot copied (${skipped.length}):\n${skipped.map((s) => `${s.path} (${s.why})`).join("\n")}`;
  if (kept.length) text += `\n${kept.length} of these could not be copied and are still in the sandbox. Tell Michael plainly; do not say everything was kept.`;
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
