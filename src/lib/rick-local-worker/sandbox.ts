/**
 * The box (bubblewrap). Everything that runs code the agent wrote runs in it: the agent itself, and the tests the pre-check runs on the agent's work.
 * Inside, /home, /mnt (the Windows drives and the Hermes folder), /root, /tmp, /run, /srv, /opt, /var and /media are empty; only the folders handed in are visible (the work folder
 * read-write for the agent, read-only for the tests); the environment is built from scratch, so no inherited variable and no token. There is NO network:
 * the agent reaches the model server only through a relay on a socket handed in (see relay.ts), so it cannot call a service on this PC (localhost) or
 * anything else on the network.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { TestRunner } from "../rick-precheck/run";

export type SandboxOptions = {
  /** The folder the process works in. */
  workdir: string;
  /** "rw" for the agent, "ro" for tests run on its work. */
  workdirMode?: "rw" | "ro";
  /** The agent's own HOME and config folder (read-write). Not needed for tests. */
  homeDir?: string;
  /** The agent's Python venv (read-only). Not needed for tests. */
  venvDir?: string;
  /** Extra read-only folders, for example the repo's node_modules. */
  roBinds?: string[];
  /**
   * Read-only binds applied AFTER workdir, so a path nested inside a read-write workdir can still be carved out
   * read-only (bwrap applies mounts in argument order; a later bind at the same or a nested path wins). Used to
   * keep an agent with an otherwise read-write workdir from touching its own .git.
   */
  roBindsAfterWorkdir?: string[];
  /** Extra read-write files or folders [source, destination], for example the model relay socket. */
  binds?: Array<[string, string]>;
  /** No network at all. Always on for the local workers. */
  unshareNet?: boolean;
  /** Extra bwrap arguments applied after the standard mounts (for example an overlay that makes a cache writable without touching the real one). */
  extraBwrapArgs?: string[];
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
  const args = [
    "--ro-bind", "/", "/",
    // the whole root is bound read-only, then everything that can hold private files or other people's work is covered by an empty folder
    "--tmpfs", "/home", "--tmpfs", "/mnt", "--tmpfs", "/root", "--tmpfs", "/tmp", "--tmpfs", "/run", "--tmpfs", "/srv", "--tmpfs", "/opt", "--tmpfs", "/var", "--tmpfs", "/media",
    "--dev", "/dev", "--proc", "/proc",
    "--unshare-pid", "--unshare-ipc", "--unshare-uts", "--unshare-net", "--die-with-parent", "--new-session",
  ];
  const chain = o.venvDir ? pythonChain(o.venvDir) : { roBinds: [] as string[], symlinks: [] as Array<[string, string]> };
  const ro = [...(o.venvDir ? [o.venvDir] : []), ...chain.roBinds, ...(o.roBinds ?? [])];
  for (const b of ro) args.push("--ro-bind", b, b);
  for (const [target, link] of chain.symlinks) args.push("--symlink", target, link);
  args.push(o.workdirMode === "ro" ? "--ro-bind" : "--bind", o.workdir, o.workdir);
  for (const b of o.roBindsAfterWorkdir ?? []) args.push("--ro-bind", b, b);
  if (o.homeDir) args.push("--bind", o.homeDir, o.homeDir);
  for (const [src, dest] of o.binds ?? []) args.push("--bind", src, dest);
  args.push(...(o.extraBwrapArgs ?? []));
  args.push("--chdir", o.workdir, "--clearenv");
  for (const [k, v] of Object.entries(o.env)) args.push("--setenv", k, v);
  return args;
}

/** Variable names that must never be handed to the agent, however they got into the list. */
export const FORBIDDEN_ENV = /KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|COOKIE|SSH|GITHUB|ORIGIN|CURSOR|ANTHROPIC|OPENAI|DISCORD|HERMES/i;

export function checkEnv(env: Record<string, string>): Record<string, string> {
  for (const k of Object.keys(env)) if (FORBIDDEN_ENV.test(k)) throw new Error(`the box environment may not contain ${k}`);
  return env;
}

export function agentEnv(o: { venvDir: string; homeDir: string; relayPort: number; relaySource: string }): Record<string, string> {
  return checkEnv({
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
    MODEL_RELAY_PORT: String(o.relayPort),
    MODEL_RELAY_SRC: o.relaySource,
  });
}

export const TEST_BOX_TIMEOUT_MS = 15 * 60_000;

/**
 * Runs `tsx --test files` on the agent's work INSIDE a box: the folder read-only, node_modules read-only, no network, nothing inherited. The pre-check uses it
 * for the tests and the break test, because those tests are code the agent wrote.
 */
export function boxedTestRunner(o: { roBinds: string[] }): TestRunner {
  return (dir, files, tsx) => {
    const argv = [process.execPath, tsx, "--test", ...files];
    const args = sandboxArgs({ workdir: dir, workdirMode: "ro", roBinds: o.roBinds, env: checkEnv({ PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/tmp", LANG: "C.UTF-8", TERM: "dumb" }) });
    const r = spawnSync("bwrap", [...args, ...argv], { encoding: "utf8", maxBuffer: 128 * 1024 * 1024, timeout: TEST_BOX_TIMEOUT_MS, killSignal: "SIGKILL" });
    return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", status: r.status };
  };
}
