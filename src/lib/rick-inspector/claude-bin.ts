/**
 * Finding Claude Code when Rick's SCHEDULED doctor runs. The scheduled pass has a bare PATH (no ~/.local/bin), so a plain
 * `spawn("claude")` failed with ENOENT on every pass even though it works in an interactive shell (same family as the
 * OPENAI_API_KEY that only exists in `bash -ic`). So: look in the known install places, build a PATH that has them, and check
 * readiness once per pass with a plain line for the doctor log and Health. No key is read: the subscription login is a file.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type ClaudeBin = { path: string; via: string } | null;

function isExecutable(p: string): boolean {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** Where Claude Code can live, in order. RICK_CLAUDE_BIN wins; then the installer's own place; then the PATH given. */
export function resolveClaudeBin(env: NodeJS.ProcessEnv = process.env, home: string = env.HOME || os.homedir()): ClaudeBin {
  const explicit = env.RICK_CLAUDE_BIN?.trim();
  if (explicit && isExecutable(explicit)) return { path: explicit, via: "RICK_CLAUDE_BIN" };
  const known = [path.join(home, ".local", "bin", "claude"), "/usr/local/bin/claude", "/usr/bin/claude", path.join(home, ".claude", "local", "claude"), path.join(home, ".npm-global", "bin", "claude")];
  for (const k of known) if (isExecutable(k)) return { path: k, via: "known install place" };
  for (const dir of (env.PATH ?? "").split(":")) {
    if (dir && isExecutable(path.join(dir, "claude"))) return { path: path.join(dir, "claude"), via: "PATH" };
  }
  return null;
}

/** A PATH that works with a bare scheduled environment: the folder of claude, the folder of node, then the usual places. */
export function scheduledPath(claudePath: string | null, base: string | undefined, nodePath: string = process.execPath): string {
  const parts = [claudePath ? path.dirname(claudePath) : "", path.dirname(nodePath), ...(base ?? "").split(":"), "/usr/local/bin", "/usr/bin", "/bin"].filter(Boolean);
  return [...new Set(parts)].join(":");
}

export type Readiness = { ready: boolean; line: string; claudePath: string | null; version: string | null; checkedAt: string };

/**
 * One plain line for the doctor log and Health: "Inspector ready" or "Inspector can't find Claude (why)".
 * Starts `claude --version` for real with the same environment the inspector uses, and looks for the login file.
 */
export function inspectorReadiness(opts: { env?: NodeJS.ProcessEnv; home?: string; now?: Date; exec?: (bin: string, args: string[], env: NodeJS.ProcessEnv) => string } = {}): Readiness {
  const env = opts.env ?? process.env;
  const home = opts.home ?? (env.HOME || os.homedir());
  const checkedAt = (opts.now ?? new Date()).toISOString();
  const bin = resolveClaudeBin(env, home);
  if (!bin) return { ready: false, line: "Inspector can't find Claude Code on this PC (looked in ~/.local/bin, /usr/local/bin, /usr/bin and the PATH). Nothing passes without inspection.", claudePath: null, version: null, checkedAt };
  const run = opts.exec ?? ((b, a, e) => execFileSync(b, a, { env: e, encoding: "utf8", timeout: 20_000, stdio: ["ignore", "pipe", "pipe"] }));
  let version: string;
  try {
    version = run(bin.path, ["--version"], { ...env, HOME: home, PATH: scheduledPath(bin.path, env.PATH) }).trim().split("\n")[0];
  } catch (e) {
    return { ready: false, line: `Inspector can't start Claude Code at ${bin.path}: ${(e instanceof Error ? e.message : String(e)).slice(0, 120)}. Nothing passes without inspection.`, claudePath: bin.path, version: null, checkedAt };
  }
  const login = path.join(env.CLAUDE_CONFIG_DIR || path.join(home, ".claude"), ".credentials.json");
  if (!fs.existsSync(login)) return { ready: false, line: "Inspector can't find the Claude login on this PC. Sign in once (run `claude` in the Ubuntu terminal and log in). Nothing passes without inspection.", claudePath: bin.path, version, checkedAt };
  return { ready: true, line: `Inspector ready (Claude Code ${version} at ${bin.path}, signed in).`, claudePath: bin.path, version, checkedAt };
}

export function writeReadiness(hermesHome: string, r: Readiness): void {
  const dir = path.join(hermesHome, "rick-inspections");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "readiness.json"), `${JSON.stringify(r, null, 1)}\n`, "utf8");
}
