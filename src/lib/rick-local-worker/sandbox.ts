/**
 * The agent's box (bubblewrap). The model on the 3090 is told what to run and runs it as THIS user, so the box is what keeps it away from Michael's keys:
 * /home, /mnt (the Windows drives and the Hermes folder), /root, /tmp and /run are empty inside; only the agent's own work folder and its own home are
 * writable; the agent's Python and the repo's node_modules are read-only; the environment is built from scratch (no inherited variable, so no token).
 * The network stays on because the agent has to reach the model server. It sees nothing worth sending.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export type SandboxOptions = {
  /** The agent's copy of the repo (read-write). */
  workdir: string;
  /** The agent's own HOME and config folder (read-write). */
  homeDir: string;
  /** The agent's Python venv (read-only). */
  venvDir: string;
  /** Extra read-only folders, for example the repo's node_modules. */
  roBinds?: string[];
  /** The whole environment of the process inside. Nothing else is inherited. */
  env: Record<string, string>;
};

export function bwrapAvailable(): boolean {
  return spawnSync("bwrap", ["--version"], { encoding: "utf8" }).status === 0;
}

/**
 * The Python of a venv may be a chain of links through the (hidden) home folder: venv/bin/python3.12 -> ~/.local/bin/python3.12 -> ~/.local/share/uv/python/.../bin/python3.12.
 * Returns the folders to bind read-only and the links to recreate, so the interpreter starts inside the box.
 */
export function pythonChain(venvDir: string): { roBinds: string[]; symlinks: Array<[target: string, link: string]> } {
  const symlinks: Array<[string, string]> = [];
  let p = path.join(venvDir, "bin", "python");
  const seen = new Set<string>();
  while (!seen.has(p)) {
    seen.add(p);
    let st: fs.Stats;
    try {
      st = fs.lstatSync(p);
    } catch {
      break;
    }
    if (!st.isSymbolicLink()) break;
    const t = fs.readlinkSync(p);
    if (!p.startsWith(venvDir + path.sep)) symlinks.push([t, p]);
    p = path.resolve(path.dirname(p), t);
  }
  const real = fs.realpathSync(path.join(venvDir, "bin", "python"));
  const installRoot = path.dirname(path.dirname(real));
  // a managed Python (uv) lives next to sibling folders that are links to it, so the folder above it is bound
  const above = /[\\/]uv[\\/]python[\\/]/.test(real) ? path.dirname(installRoot) : installRoot;
  return { roBinds: [above], symlinks };
}

/** The bwrap argument list, ending right before the command to run. */
export function sandboxArgs(o: SandboxOptions): string[] {
  const chain = pythonChain(o.venvDir);
  const args = [
    "--ro-bind", "/", "/",
    "--tmpfs", "/home", "--tmpfs", "/mnt", "--tmpfs", "/root", "--tmpfs", "/tmp", "--tmpfs", "/run",
    "--dev", "/dev", "--proc", "/proc",
    "--unshare-pid", "--unshare-ipc", "--unshare-uts", "--die-with-parent", "--new-session",
    "--ro-bind", o.venvDir, o.venvDir,
  ];
  for (const b of [...chain.roBinds, ...(o.roBinds ?? [])]) args.push("--ro-bind", b, b);
  for (const [target, link] of chain.symlinks) args.push("--symlink", target, link);
  args.push("--bind", o.workdir, o.workdir, "--bind", o.homeDir, o.homeDir, "--chdir", o.workdir, "--clearenv");
  for (const [k, v] of Object.entries(o.env)) args.push("--setenv", k, v);
  return args;
}

/** Variable names that must never be handed to the agent, however they got into the list. */
export const FORBIDDEN_ENV = /KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|COOKIE|SSH|GITHUB|ORIGIN|CURSOR|ANTHROPIC|OPENAI|DISCORD|HERMES/i;

export function agentEnv(o: { venvDir: string; homeDir: string }): Record<string, string> {
  const env: Record<string, string> = {
    PATH: `${o.venvDir}/bin:/usr/local/bin:/usr/bin:/bin`,
    HOME: o.homeDir,
    LANG: "C.UTF-8",
    TERM: "dumb",
    PYTHONDONTWRITEBYTECODE: "1",
    MSWEA_CONFIG_DIR: `${o.homeDir}/cfg`,
    MSWEA_GLOBAL_CONFIG_DIR: `${o.homeDir}/cfg`,
    MSWEA_SILENT_STARTUP: "1",
    MSWEA_COST_TRACKING: "ignore_errors",
    LITELLM_LOCAL_MODEL_COST_MAP: "True",
    LITELLM_LOG: "ERROR",
    LITELLM_TELEMETRY: "False",
  };
  for (const k of Object.keys(env)) if (FORBIDDEN_ENV.test(k)) throw new Error(`the agent environment may not contain ${k}`);
  return env;
}
