/**
 * Localhost-only Chrome CDP browser for Software Verification Stage 2.
 * Uses system Google Chrome — no Playwright/Puppeteer dependency.
 * EXTERNAL_NAVIGATION_BLOCKED for non-local origins.
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { redactSecretsInText, scrubKnownEnvSecrets } from "@/lib/rick-cyber/redact";
import { LOCAL_ORIGIN_POLICY } from "./types";

export type BrowserAvailability =
  | { ok: true; chromePath: string }
  | { ok: false; reason: "BROWSER_VERIFICATION_BLOCKED"; detail: string };

export function detectChrome(): BrowserAvailability {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/local/bin/google-chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean) as string[];
  for (const p of candidates) {
    try {
      // sync access via require fs
      require("fs").accessSync(p);
      return { ok: true, chromePath: p };
    } catch {
      /* next */
    }
  }
  return {
    ok: false,
    reason: "BROWSER_VERIFICATION_BLOCKED",
    detail: "No local Chrome/Chromium found; package install not used for browser deps",
  };
}

function assertLocalUrl(url: string): void {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error("EXTERNAL_NAVIGATION_BLOCKED: invalid URL");
  }
  if (!LOCAL_ORIGIN_POLICY.allowedProtocols.includes(u.protocol)) {
    throw new Error(`EXTERNAL_NAVIGATION_BLOCKED: protocol ${u.protocol}`);
  }
  if (!LOCAL_ORIGIN_POLICY.allowedHosts.includes(u.hostname)) {
    throw new Error(`EXTERNAL_NAVIGATION_BLOCKED: host ${u.hostname}`);
  }
}

function httpGetJson(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on("error", reject);
  });
}

export type LocalBrowserSession = {
  consoleErrors: string[];
  networkErrors: string[];
  navigate(url: string): Promise<void>;
  click(selector: string): Promise<void>;
  type(selector: string, text: string): Promise<void>;
  waitForSelector(selector: string, timeoutMs?: number): Promise<void>;
  assertText(selector: string, expected: string): Promise<void>;
  assertElement(selector: string): Promise<void>;
  evaluate<T = unknown>(script: string): Promise<T>;
  setViewport(width: number, height: number): Promise<void>;
  reload(): Promise<void>;
  currentUrl(): Promise<string>;
  screenshot(filePath: string): Promise<void>;
  checkOverflow(): Promise<{ overflow: boolean; detail: string }>;
  close(): Promise<void>;
};

export async function launchLocalBrowser(opts?: {
  debugPort?: number;
}): Promise<LocalBrowserSession> {
  const chrome = detectChrome();
  if (!chrome.ok) {
    throw new Error(`${chrome.reason}: ${chrome.detail}`);
  }
  if (typeof WebSocket === "undefined") {
    throw new Error(
      "BROWSER_VERIFICATION_BLOCKED: WebSocket unavailable for CDP",
    );
  }

  const port = opts?.debugPort ?? 9222 + Math.floor(Math.random() * 200);
  const userDataDir = path.join(
    process.cwd(),
    ".hermes",
    "sandbox-work",
    "execution",
    "chrome-profiles",
    `v_${Date.now().toString(36)}`,
  );
  await fs.mkdir(userDataDir, { recursive: true });

  const chromeProc: ChildProcess = spawn(
    chrome.chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  // Wait for CDP endpoint
  let version: { webSocketDebuggerUrl?: string } | null = null;
  for (let i = 0; i < 40; i++) {
    try {
      version = (await httpGetJson(
        `http://127.0.0.1:${port}/json/version`,
      )) as { webSocketDebuggerUrl?: string };
      if (version?.webSocketDebuggerUrl) break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  if (!version?.webSocketDebuggerUrl) {
    chromeProc.kill("SIGKILL");
    throw new Error("BROWSER_VERIFICATION_BLOCKED: CDP endpoint not ready");
  }

  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", () => reject(new Error("CDP websocket failed")));
  });

  let nextId = 1;
  const pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  const consoleErrors: string[] = [];
  const networkErrors: string[] = [];

  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(String(ev.data)) as {
      id?: number;
      result?: unknown;
      error?: { message?: string };
      method?: string;
      params?: Record<string, unknown>;
    };
    if (msg.id != null && pending.has(msg.id)) {
      const p = pending.get(msg.id)!;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message ?? "CDP error"));
      else p.resolve(msg.result);
    }
    if (msg.method === "Runtime.consoleAPICalled") {
      const params = msg.params as {
        type?: string;
        args?: Array<{ value?: unknown; description?: string }>;
      };
      if (params.type === "error") {
        const text = (params.args ?? [])
          .map((a) => String(a.value ?? a.description ?? ""))
          .join(" ");
        consoleErrors.push(
          scrubKnownEnvSecrets(redactSecretsInText(text)).slice(0, 500),
        );
      }
    }
    if (msg.method === "Runtime.exceptionThrown") {
      const params = msg.params as {
        exceptionDetails?: { text?: string; exception?: { description?: string } };
      };
      const text =
        params.exceptionDetails?.exception?.description ??
        params.exceptionDetails?.text ??
        "uncaught exception";
      consoleErrors.push(
        scrubKnownEnvSecrets(redactSecretsInText(text)).slice(0, 500),
      );
    }
    if (msg.method === "Network.responseReceived") {
      const params = msg.params as {
        response?: { status?: number; url?: string };
      };
      const status = params.response?.status ?? 0;
      const url = params.response?.url ?? "";
      // Ignore benign browser chrome noise
      if (/\/favicon\.ico(\?|$)/i.test(url)) return;
      if (status >= 400) {
        try {
          assertLocalUrl(url);
          networkErrors.push(
            redactSecretsInText(`${status} ${url}`).slice(0, 300),
          );
        } catch {
          /* ignore external */
        }
      }
    }
  });

  function send(method: string, params?: Record<string, unknown>): Promise<unknown> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 15000);
    });
  }

  // Attach to page target
  const targets = (await httpGetJson(
    `http://127.0.0.1:${port}/json/list`,
  )) as Array<{ type: string; webSocketDebuggerUrl?: string; id: string }>;
  const page =
    targets.find((t) => t.type === "page") ?? targets[0];
  if (!page?.id) {
    ws.close();
    chromeProc.kill("SIGKILL");
    throw new Error("BROWSER_VERIFICATION_BLOCKED: no page target");
  }

  // Use Target.attachToTarget for flat session on browser WS
  const attached = (await send("Target.attachToTarget", {
    targetId: page.id,
    flatten: true,
  })) as { sessionId: string };
  const sessionId = attached.sessionId;

  function sessionSend(
    method: string,
    params?: Record<string, unknown>,
  ): Promise<unknown> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(
        JSON.stringify({
          id,
          method,
          params,
          sessionId,
        }),
      );
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 20000);
    });
  }

  await sessionSend("Page.enable");
  await sessionSend("Runtime.enable");
  await sessionSend("Network.enable");
  await sessionSend("DOM.enable");

  async function querySelector(selector: string): Promise<number> {
    const doc = (await sessionSend("DOM.getDocument", { depth: 0 })) as {
      root: { nodeId: number };
    };
    const q = (await sessionSend("DOM.querySelector", {
      nodeId: doc.root.nodeId,
      selector,
    })) as { nodeId: number };
    if (!q.nodeId) throw new Error(`Element not found: ${selector}`);
    return q.nodeId;
  }

  const session: LocalBrowserSession = {
    consoleErrors,
    networkErrors,
    async navigate(url: string) {
      assertLocalUrl(url);
      const nav = sessionSend("Page.navigate", { url });
      const loaded = new Promise<void>((resolve) => {
        const t = setTimeout(() => resolve(), 2500);
        // loadEventFired may already be enabled; poll readyState
        void (async () => {
          for (let i = 0; i < 25; i++) {
            try {
              const ready = await session.evaluate<string>("document.readyState");
              if (ready === "complete" || ready === "interactive") {
                clearTimeout(t);
                resolve();
                return;
              }
            } catch {
              /* ignore */
            }
            await new Promise((r) => setTimeout(r, 100));
          }
          clearTimeout(t);
          resolve();
        })();
      });
      await nav;
      await loaded;
      await new Promise((r) => setTimeout(r, 150));
    },
    async click(selector: string) {
      const nodeId = await querySelector(selector);
      const box = (await sessionSend("DOM.getBoxModel", { nodeId })) as {
        model?: { content: number[] };
      };
      const c = box.model?.content;
      if (!c || c.length < 8) throw new Error(`No box for ${selector}`);
      const x = (c[0]! + c[2]!) / 2;
      const y = (c[1]! + c[5]!) / 2;
      await sessionSend("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x,
        y,
        button: "left",
        clickCount: 1,
      });
      await sessionSend("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x,
        y,
        button: "left",
        clickCount: 1,
      });
      await new Promise((r) => setTimeout(r, 100));
    },
    async type(selector: string, text: string) {
      await session.click(selector);
      // Select all + replace
      await sessionSend("Input.dispatchKeyEvent", {
        type: "keyDown",
        commands: ["selectAll"],
      });
      for (const ch of text) {
        await sessionSend("Input.dispatchKeyEvent", {
          type: "keyDown",
          text: ch,
          unmodifiedText: ch,
        });
        await sessionSend("Input.dispatchKeyEvent", {
          type: "keyUp",
          text: ch,
          unmodifiedText: ch,
        });
      }
    },
    async waitForSelector(selector: string, timeoutMs = 5000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        try {
          await querySelector(selector);
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      throw new Error(`WAIT_FOR timeout: ${selector}`);
    },
    async assertText(selector: string, expected: string) {
      const nodeId = await querySelector(selector);
      const obj = (await sessionSend("DOM.resolveNode", { nodeId })) as {
        object: { objectId: string };
      };
      const evaled = (await sessionSend("Runtime.callFunctionOn", {
        objectId: obj.object.objectId,
        functionDeclaration: "function() { return this.innerText || this.textContent || this.value || ''; }",
        returnByValue: true,
      })) as { result: { value: string } };
      const actual = String(evaled.result.value ?? "");
      if (!actual.includes(expected)) {
        throw new Error(
          `ASSERT_TEXT failed: expected "${expected}" in "${actual.slice(0, 120)}"`,
        );
      }
    },
    async assertElement(selector: string) {
      await querySelector(selector);
    },
    async evaluate<T = unknown>(script: string): Promise<T> {
      const r = (await sessionSend("Runtime.evaluate", {
        expression: script,
        returnByValue: true,
        awaitPromise: true,
      })) as { result: { value: T }; exceptionDetails?: unknown };
      if (r.exceptionDetails) throw new Error("EVAL failed");
      return r.result.value;
    },
    async setViewport(width: number, height: number) {
      await sessionSend("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 768,
      });
    },
    async reload() {
      await sessionSend("Page.reload", { ignoreCache: true });
      await new Promise((r) => setTimeout(r, 300));
    },
    async currentUrl() {
      return session.evaluate<string>("location.href");
    },
    async screenshot(filePath: string) {
      const r = (await sessionSend("Page.captureScreenshot", {
        format: "png",
      })) as { data: string };
      const buf = Buffer.from(r.data, "base64");
      // Never write if path looks secret-ish
      if (/\.env|credential|secret/i.test(filePath)) {
        throw new Error("Screenshot path blocked");
      }
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, buf);
    },
    async checkOverflow() {
      const overflow = await session.evaluate<boolean>(
        "document.documentElement.scrollWidth > document.documentElement.clientWidth + 2",
      );
      return {
        overflow,
        detail: overflow ? "horizontal overflow detected" : "no horizontal overflow",
      };
    },
    async close() {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      try {
        chromeProc.kill("SIGKILL");
      } catch {
        /* ignore */
      }
    },
  };

  return session;
}
