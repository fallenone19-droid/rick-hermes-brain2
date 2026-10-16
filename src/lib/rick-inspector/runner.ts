import { spawn } from "node:child_process";
import type { InspectorRunner, RunnerResult } from "./types";

/** Tools the inspector may use. Everything else is denied (dontAsk mode). No edit, no write, no web, no push. */
export const INSPECTOR_ALLOWED_TOOLS = [
  "Read",
  "Grep",
  "Glob",
  "Bash(git diff:*)",
  "Bash(git log:*)",
  "Bash(git show:*)",
  "Bash(git status:*)",
  "Bash(git ls-files:*)",
  "Bash(ls:*)",
  "Bash(wc:*)",
  "Bash(head:*)",
  "Bash(npx tsx:*)",
  "Bash(node:*)",
  "Bash(python3 -I:*)",
] as const;

export const INSPECTOR_DENIED_TOOLS = ["Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "Bash(git push:*)", "Bash(git commit:*)", "Bash(git merge:*)", "Bash(git rebase:*)", "Bash(rm:*)", "Bash(curl:*)", "Bash(wget:*)", "Bash(sudo:*)"] as const;

const LIMIT_RE = /usage limit|limit reached|rate limit|rate_limit|too many requests|\b429\b|overloaded|quota|credit balance/i;
const AUTH_RE = /not logged in|please run \/login|failed to authenticate|oauth (session|token) (expired|invalid)|authentication[_ ]error|invalid api key|\b401\b/i;

/** Pure: turn what `claude -p --output-format json` printed into a result. */
export function interpretClaudeOutput(stdout: string, stderr: string, exitCode: number | null): RunnerResult {
  let json: { result?: unknown; is_error?: boolean; total_cost_usd?: unknown; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }; modelUsage?: Record<string, unknown>; api_error_status?: unknown } | null = null;
  try {
    json = JSON.parse(stdout.trim().split("\n").filter(Boolean).pop() ?? "");
  } catch {
    json = null;
  }
  const text = typeof json?.result === "string" ? json.result : "";
  const blob = `${text}\n${stderr}\n${stdout.slice(0, 2000)}`;
  if (json?.is_error || (exitCode ?? 0) !== 0 || !text) {
    if (AUTH_RE.test(blob)) return { kind: "unavailable", reason: "NOT_SIGNED_IN", detail: text.slice(0, 200) || "Claude is not signed in on this PC" };
    if (LIMIT_RE.test(blob)) return { kind: "unavailable", reason: "LIMIT", detail: text.slice(0, 200) || "Claude limit reached" };
    return { kind: "unavailable", reason: "ERROR", detail: (text || stderr || stdout).replace(/\s+/g, " ").slice(0, 240) || `claude exited ${exitCode}` };
  }
  const u = json?.usage ?? {};
  return {
    kind: "ok",
    text,
    model: Object.keys(json?.modelUsage ?? {})[0] ?? "claude",
    tokensIn: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    tokensOut: u.output_tokens ?? 0,
    costUsd: typeof json?.total_cost_usd === "number" ? json.total_cost_usd : null,
  };
}

/** The environment the inspector gets: no keys for any other service, pushing disabled, no prompts. */
export function inspectorEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const keep = ["PATH", "HOME", "LANG", "LC_ALL", "TERM", "TMPDIR", "USER", "SHELL", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"];
  const env = {} as NodeJS.ProcessEnv;
  for (const k of keep) if (base[k] !== undefined) env[k] = base[k];
  env.GIT_TERMINAL_PROMPT = "0";
  env.CI = "1";
  // Any `git push` from this process goes nowhere.
  env.GIT_CONFIG_COUNT = "1";
  env.GIT_CONFIG_KEY_0 = "remote.origin.pushurl";
  env.GIT_CONFIG_VALUE_0 = "disabled://inspector-cannot-push";
  return env;
}

export function claudeArgs(prompt: string): string[] {
  return ["-p", prompt, "--output-format", "json", "--no-session-persistence", "--permission-mode", "dontAsk", "--allowedTools", ...INSPECTOR_ALLOWED_TOOLS, "--disallowedTools", ...INSPECTOR_DENIED_TOOLS];
}

/** Claude Code, headless, in the given checkout. */
export function claudeHeadlessRunner(opts: { bin?: string } = {}): InspectorRunner {
  return {
    id: "claude-code-headless",
    run: ({ prompt, cwd, timeoutMs }) =>
      new Promise<RunnerResult>((resolve) => {
        const child = spawn(opts.bin ?? "claude", claudeArgs(prompt), { cwd, env: inspectorEnv(), stdio: ["ignore", "pipe", "pipe"] });
        let out = "";
        let err = "";
        let done = false;
        const finish = (r: RunnerResult) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve(r);
        };
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          finish({ kind: "unavailable", reason: "ERROR", detail: `the inspector took longer than ${Math.round(timeoutMs / 60000)} minutes and was stopped` });
        }, timeoutMs);
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.on("error", (e) => finish({ kind: "unavailable", reason: "ERROR", detail: `could not start claude: ${e.message}` }));
        child.on("close", (code) => finish(interpretClaudeOutput(out, err, code)));
      }),
  };
}
