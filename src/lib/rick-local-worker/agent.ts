/** Starts the coding agent (mini-swe-agent) inside the box and waits for it, with a hard time limit. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { LocalWorkerConfig } from "./config";
import { agentEnv, sandboxArgs } from "./sandbox";

export type AgentRequest = { workdir: string; homeDir: string; task: string; timeoutMs: number };
export type AgentRun = { exitCode: number | null; timedOut: boolean; tail: string; apiCalls: number | null; seconds: number; trajectory: string | null };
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
export function runInSandbox(o: { workdir: string; homeDir: string; venvDir: string; roBinds?: string[]; env: Record<string, string>; argv: string[]; timeoutMs: number }): Promise<RunInBoxResult> {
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

/** The real agent: mini-swe-agent from its own venv, inside the box, reaching only the model server over the network. */
export function miniAgentRunner(cfg: LocalWorkerConfig, o: { venvDir: string; roBinds?: string[] }): AgentRunner {
  return async (req) => {
    const t0 = Date.now();
    const trajectory = path.join(req.homeDir, "trajectory.json");
    fs.mkdirSync(path.join(req.homeDir, "cfg"), { recursive: true });
    // without this file mini starts an interactive setup wizard
    fs.writeFileSync(path.join(req.homeDir, "cfg", ".env"), `MSWEA_CONFIGURED='true'\nMSWEA_MODEL_NAME='${cfg.model}'\n`, "utf8");
    const r = await runInSandbox({
      workdir: req.workdir, homeDir: req.homeDir, venvDir: o.venvDir, roBinds: o.roBinds,
      env: agentEnv({ venvDir: o.venvDir, homeDir: req.homeDir }),
      argv: miniArgs(cfg, o.venvDir, req.task, trajectory),
      timeoutMs: req.timeoutMs,
    });
    let apiCalls: number | null = null;
    try {
      apiCalls = (JSON.parse(fs.readFileSync(trajectory, "utf8")) as { info?: { model_stats?: { api_calls?: number } } }).info?.model_stats?.api_calls ?? null;
    } catch { /* no trajectory */ }
    return { exitCode: r.exitCode, timedOut: r.timedOut, tail: r.out.slice(-1500), apiCalls, seconds: Math.round((Date.now() - t0) / 1000), trajectory: fs.existsSync(trajectory) ? trajectory : null };
  };
}
