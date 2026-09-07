/**
 * Local app process lifecycle — 127.0.0.1 only.
 */
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import { classifyCommand } from "@/lib/rick-execution";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";

export type AppHandle = {
  pid: number;
  port: number;
  baseUrl: string;
  command: string;
  args: string[];
  startedAt: string;
  stdout: string;
  stderr: string;
  proc: ChildProcess;
};

function waitHttpOk(url: string, timeoutMs: number): Promise<boolean> {
  const start = Date.now();
  return new Promise((resolve) => {
    const tryOnce = () => {
      http
        .get(url, (res) => {
          res.resume();
          if ((res.statusCode ?? 500) < 500) resolve(true);
          else if (Date.now() - start > timeoutMs) resolve(false);
          else setTimeout(tryOnce, 100);
        })
        .on("error", () => {
          if (Date.now() - start > timeoutMs) resolve(false);
          else setTimeout(tryOnce, 100);
        });
    };
    tryOnce();
  });
}

export async function startLocalApp(opts: {
  command: string;
  args?: string[];
  cwd: string;
  port: number;
  healthPath?: string;
  env?: Record<string, string>;
  timeoutMs?: number;
}): Promise<AppHandle> {
  const args = opts.args ?? [];
  const classified = classifyCommand(opts.command, args);
  if (!classified.allowed) {
    throw new Error(`APP_START_BLOCKED: ${classified.reason}`);
  }

  // Refuse 0.0.0.0 binds in args
  const joined = [opts.command, ...args].join(" ");
  if (/0\.0\.0\.0/.test(joined)) {
    throw new Error("UNSAFE_BIND_BLOCKED: 0.0.0.0 not allowed in Stage 2");
  }

  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    LANG: "C.UTF-8",
    NODE_ENV: "test",
    HOST: "127.0.0.1",
    PORT: String(opts.port),
    ...opts.env,
  };
  delete env.BRAVE_SEARCH_API_KEY;
  delete env.OPENAI_API_KEY;

  const proc = spawn(opts.command, args, {
    cwd: opts.cwd,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    shell: false,
  });

  let stdout = "";
  let stderr = "";
  proc.stdout?.on("data", (b: Buffer) => {
    if (stdout.length < 8000) stdout += b.toString("utf8");
  });
  proc.stderr?.on("data", (b: Buffer) => {
    if (stderr.length < 8000) stderr += b.toString("utf8");
  });

  if (!proc.pid) {
    throw new Error("APP_FAILED_TO_BIND: no pid");
  }

  const baseUrl = `http://127.0.0.1:${opts.port}`;
  const healthUrl = `${baseUrl}${opts.healthPath ?? "/"}`;
  const ok = await waitHttpOk(healthUrl, opts.timeoutMs ?? 8000);
  if (!ok) {
    try {
      proc.kill("SIGKILL");
    } catch {
      /* ignore */
    }
    throw new Error(
      `APP_FAILED_TO_BIND or APP_CRASHED: health ${healthUrl} — ${redactSecretsInText(stderr).slice(0, 200)}`,
    );
  }

  return {
    pid: proc.pid,
    port: opts.port,
    baseUrl,
    command: opts.command,
    args,
    startedAt: new Date().toISOString(),
    stdout: redactSecretsInText(stdout),
    stderr: redactSecretsInText(stderr),
    proc,
  };
}

export async function stopLocalApp(handle: AppHandle): Promise<void> {
  try {
    handle.proc.kill("SIGTERM");
  } catch {
    /* ignore */
  }
  await new Promise((r) => setTimeout(r, 200));
  try {
    if (!handle.proc.killed) handle.proc.kill("SIGKILL");
    if (handle.pid) {
      try {
        process.kill(handle.pid, "SIGKILL");
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

export async function healthCheck(
  baseUrl: string,
  path = "/",
): Promise<{ ok: boolean; status?: number; detail: string }> {
  if (!baseUrl.includes("127.0.0.1") && !baseUrl.includes("localhost")) {
    return { ok: false, detail: "EXTERNAL_NAVIGATION_BLOCKED" };
  }
  return new Promise((resolve) => {
    http
      .get(`${baseUrl}${path}`, (res) => {
        res.resume();
        const status = res.statusCode ?? 0;
        resolve({
          ok: status > 0 && status < 500,
          status,
          detail: `HTTP ${status}`,
        });
      })
      .on("error", (e) =>
        resolve({ ok: false, detail: redactSecretsInText(String(e.message)) }),
      );
  });
}
