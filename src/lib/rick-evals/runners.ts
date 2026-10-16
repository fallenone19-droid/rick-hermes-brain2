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
