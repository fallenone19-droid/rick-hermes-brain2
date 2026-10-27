/** Starts the coding agent (mini-swe-agent) inside the box and waits for it, with a hard time limit. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { LocalWorkerConfig } from "./config";
import { BOX_SOCKET, IN_BOX_RELAY, startModelRelay } from "./relay";
import { agentEnv, checkEnv, sandboxArgs, type SandboxOptions } from "./sandbox";

export type AgentRequest = { workdir: string; homeDir: string; task: string; timeoutMs: number };
export type AgentRun = { exitCode: number | null; timedOut: boolean; tail: string; /** Everything the agent printed (last 60 000 characters), kept in the job log. */ output?: string; apiCalls: number | null; seconds: number; trajectory: string | null };
export type AgentRunner = (req: AgentRequest) => Promise<AgentRun>;

/** The mini-swe-agent command line. Text mode (the model writes one bash block per step) because tool-calling mode needs an extra package and a 20B model does fine without it. */
export function miniArgs(cfg: Pick<LocalWorkerConfig, "model" | "apiBase" | "stepLimit" | "reasoningEffort" | "maxTokens">, venvDir: string, task: string, trajectory: string): string[] {
  const configFile = path.join(venvDir, "lib", "python3.12", "site-packages", "minisweagent", "config", "mini_textbased.yaml");
  return [
    path.join(venvDir, "bin", "mini"),
    "--model-class", "litellm_textbased",
    "-m", cfg.model,
    "-t", task,
    "-y", "--exit-immediately", "-l", "0",
    "-c", configFile,
    "-c", `model.model_kwargs.api_base=${cfg.apiBase}`,
    "-c", `agent.step_limit=${cfg.stepLimit}`,
    "-c", `model.model_kwargs.reasoning_effort=${cfg.reasoningEffort}`,
    "-c", `model.model_kwargs.max_tokens=${cfg.maxTokens}`,
    "-o", trajectory,
  ];
}

export type RunInBoxResult = { exitCode: number | null; timedOut: boolean; out: string };

/** Runs a command in the box. On the time limit the whole process group is killed. */
export function runInSandbox(o: SandboxOptions & { argv: string[]; timeoutMs: number }): Promise<RunInBoxResult> {
  return new Promise((resolve) => {
    const child = spawn("bwrap", [...sandboxArgs(o), ...o.argv], { detached: true, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    const keep = (d: Buffer) => { out = (out + d.toString("utf8")).slice(-60_000); };
    child.stdout?.on("data", keep);
    child.stderr?.on("data", keep);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid!, "SIGKILL"); } catch { /* already gone */ }
    }, o.timeoutMs);
    child.on("close", (code) => { clearTimeout(timer); resolve({ exitCode: code, timedOut, out }); });
    child.on("error", (e) => { clearTimeout(timer); resolve({ exitCode: null, timedOut, out: `${out}\n${e.message}` }); });
  });
}

/**
 * Runs an agent in the box. The box has no network; the model address inside is 127.0.0.1:<port>, which a relay turns into the socket that leads to the model
 * server and nowhere else. `build` gets the in-box model address and returns the command and any extra environment (never a key).
 */
export async function runAgentWithRelay(cfg: LocalWorkerConfig, o: { venvDir: string; roBinds?: string[]; req: AgentRequest; build: (boxApiBase: string) => { argv: string[]; env?: Record<string, string> } }): Promise<RunInBoxResult> {
  const relay = await startModelRelay(cfg.apiBase);
  try {
    const built = o.build(`http://127.0.0.1:${relay.port}`);
    // start the in-box relay, give it a moment, then become the agent
    const argv = ["/bin/sh", "-c", `${o.venvDir}/bin/python3.12 -c "$MODEL_RELAY_SRC" & sleep 0.5; exec "$@"`, "sh", ...built.argv];
    return await runInSandbox({
      workdir: o.req.workdir, homeDir: o.req.homeDir, venvDir: o.venvDir, roBinds: o.roBinds, unshareNet: true,
      binds: [[relay.socketPath, BOX_SOCKET]],
      env: { ...agentEnv({ venvDir: o.venvDir, homeDir: o.req.homeDir, relayPort: relay.port, relaySource: IN_BOX_RELAY }), ...checkEnv(built.env ?? {}) },
      argv, timeoutMs: o.req.timeoutMs,
    });
  } finally {
    relay.close();
  }
}

/** The real agent: mini-swe-agent from its own venv, inside the box. */
export function miniAgentRunner(cfg: LocalWorkerConfig, o: { venvDir: string; roBinds?: string[] }): AgentRunner {
  return async (req) => {
    const t0 = Date.now();
    const trajectory = path.join(req.homeDir, "trajectory.json");
    fs.mkdirSync(path.join(req.homeDir, "cfg"), { recursive: true });
    // without this file mini starts an interactive setup wizard
    fs.writeFileSync(path.join(req.homeDir, "cfg", ".env"), `MSWEA_CONFIGURED='true'\nMSWEA_MODEL_NAME='${cfg.model}'\n`, "utf8");
    const r = await runAgentWithRelay(cfg, { venvDir: o.venvDir, roBinds: o.roBinds, req, build: (base) => ({ argv: miniArgs({ ...cfg, apiBase: base }, o.venvDir, req.task, trajectory) }) });
    let apiCalls: number | null = null;
    try {
      apiCalls = (JSON.parse(fs.readFileSync(trajectory, "utf8")) as { info?: { model_stats?: { api_calls?: number } } }).info?.model_stats?.api_calls ?? null;
    } catch { /* no trajectory */ }
    return { exitCode: r.exitCode, timedOut: r.timedOut, tail: r.out.slice(-1500), output: r.out, apiCalls, seconds: Math.round((Date.now() - t0) / 1000), trajectory: fs.existsSync(trajectory) ? trajectory : null };
  };
}
