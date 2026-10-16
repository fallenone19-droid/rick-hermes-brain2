import { spawn } from "node:child_process";

/**
 * How the evals reach a model. A runner takes the task prompt and returns the model's text.
 * No keys are stored here: the Ollama runner reads OLLAMA_API_KEY from the environment if it is set.
 */
export type ModelRunner = { id: string; complete: (prompt: string) => Promise<string> };

/** Answers from a fixed table (tests, and checking that the graders can fail). */
export function tableRunner(id: string, answers: Record<string, string>, byPrompt: Array<{ taskId: string; prompt: string }>): ModelRunner {
  return {
    id,
    async complete(prompt: string) {
      const hit = byPrompt.find((t) => t.prompt === prompt);
      return (hit && answers[hit.taskId]) || "";
    },
  };
}

/**
 * One-shot through Hermes itself (`hermes -z <prompt> -m <model> --provider <provider>`). Hermes already holds Michael's Ollama
 * Cloud login, so the evals never see or store a key. User config, rules and tools are switched off so only the model answers.
 */
export function hermesCliRunner(opts: { model: string; provider?: string; bin?: string; timeoutMs?: number; spawnImpl?: typeof spawn }): ModelRunner {
  const provider = opts.provider ?? "ollama-cloud";
  const run = opts.spawnImpl ?? spawn;
  return {
    id: `${provider}:${opts.model}`,
    complete: (prompt) =>
      new Promise<string>((resolve, reject) => {
        const child = run(opts.bin ?? "hermes", ["-z", prompt, "-m", opts.model, "--provider", provider, "--ignore-user-config", "--ignore-rules", "--safe-mode"], { stdio: ["ignore", "pipe", "pipe"] });
        let out = "";
        let err = "";
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          reject(new Error(`model_timeout_${Math.round((opts.timeoutMs ?? 240_000) / 1000)}s`));
        }, opts.timeoutMs ?? 240_000);
        child.stdout?.on("data", (d: Buffer) => (out += d));
        child.stderr?.on("data", (d: Buffer) => (err += d));
        child.on("error", (e: Error) => {
          clearTimeout(timer);
          reject(new Error(`model_start_failed: ${e.message}`));
        });
        child.on("close", (code: number | null) => {
          clearTimeout(timer);
          if (code === 0 && out.trim()) resolve(out.trim());
          else reject(new Error(`model_exit_${code}: ${(err || out).replace(/\s+/g, " ").slice(0, 120)}`));
        });
      }),
  };
}

/** Ollama (local, or the cloud endpoint). Non-streaming chat. */
export function ollamaRunner(opts: { model: string; host?: string; timeoutMs?: number; fetchImpl?: typeof fetch }): ModelRunner {
  const host = (opts.host || process.env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(/\/$/, "");
  const f = opts.fetchImpl || fetch;
  return {
    id: `ollama:${opts.model}`,
    async complete(prompt: string) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (process.env.OLLAMA_API_KEY) headers.authorization = `Bearer ${process.env.OLLAMA_API_KEY}`;
      const res = await f(`${host}/api/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({ model: opts.model, stream: false, messages: [{ role: "user", content: prompt }], options: { temperature: 0 } }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 120_000),
      });
      if (!res.ok) throw new Error(`model_http_${res.status}`);
      const json = (await res.json()) as { message?: { content?: string } };
      return String(json.message?.content ?? "");
    },
  };
}
