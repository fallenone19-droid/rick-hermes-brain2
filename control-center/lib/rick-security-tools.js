// Rick's real tools: not sandboxed. Shell, files and web fetch run for real, as the user running this server
// (this PC) or over ssh on the 3090. Added 2026-12-20 at Michael's direct instruction ("give rick the same
// toolist" as Morty) — these run unsandboxed on purpose, the same way Morty's do (lib/morty-tools.js on Morty's
// own command center is the sibling of this file). Rick's job-builder sandbox (bubblewrap boxes for generated
// app code) is untouched: this is a separate, new capability for Rick's own chat.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const WORKDIR = process.env.RICK_SECURITY_WORKDIR || "/home/omni/rick-security-workspace";
try {
  fs.mkdirSync(WORKDIR, { recursive: true });
} catch {
  /* best effort */
}
const SSH_HOST = process.env.RICK_SECURITY_SSH_HOST || "rick-3090";
const MAX_OUT = 20_000;

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { timeout: 180_000, maxBuffer: 8 * 1024 * 1024, ...opts },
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
];

export async function executeRickSecurityTool(name, args) {
  const a = args && typeof args === "object" ? args : {};
  const host = a.host === "3090" ? "3090" : "local";
  try {
    if (name === "run_shell") {
      if (typeof a.command !== "string" || !a.command.trim()) return "error: command is required";
      const r =
        host === "3090"
          ? await run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, a.command])
          : await run("/bin/bash", ["-lc", a.command], { cwd: WORKDIR });
      return fmt(r);
    }
    if (name === "read_file") {
      if (typeof a.path !== "string" || !a.path) return "error: path is required";
      if (host === "3090") {
        const r = await run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, `cat -- ${shq(a.path)}`]);
        return r.code === 0 ? r.stdout.slice(0, 40_000) : `error: ${(r.stderr || r.stdout).slice(0, 2000)}`;
      }
      try {
        return fs.readFileSync(a.path, "utf8").slice(0, 40_000);
      } catch (e) {
        return `error: ${e.message}`;
      }
    }
    if (name === "write_file") {
      if (typeof a.path !== "string" || !a.path) return "error: path is required";
      if (typeof a.content !== "string") return "error: content is required";
      if (host === "3090") {
        const tmp = path.join(WORKDIR, `.rick-remote-write-${process.pid}`);
        fs.writeFileSync(tmp, a.content);
        const r = await run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, `mkdir -p -- ${shq(path.dirname(a.path))}`]);
        if (r.code !== 0) { fs.rmSync(tmp, { force: true }); return `error: ${r.stderr.slice(0, 2000)}`; }
        const up = await run("scp", ["-q", "-o", "ConnectTimeout=8", "-o", "BatchMode=yes", tmp, `${SSH_HOST}:${a.path}`]);
        fs.rmSync(tmp, { force: true });
        return up.code === 0 ? "ok" : `error: ${up.stderr.slice(0, 2000)}`;
      }
      fs.mkdirSync(path.dirname(a.path), { recursive: true });
      fs.writeFileSync(a.path, a.content);
      return "ok";
    }
    if (name === "fetch_url") {
      if (typeof a.url !== "string" || !a.url) return "error: url is required";
      const r = await fetch(a.url, { method: a.method || "GET", signal: AbortSignal.timeout(20_000) });
      const t = await r.text();
      return `status ${r.status}\n${t.slice(0, MAX_OUT)}`;
    }
    return `error: unknown tool "${name}"`;
  } catch (e) {
    return `error: ${String(e?.message || e).slice(0, 2000)}`;
  }
}
