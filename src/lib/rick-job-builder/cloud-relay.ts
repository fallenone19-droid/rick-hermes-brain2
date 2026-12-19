/**
 * The sandboxed job-builder agent's only way to think. Same wall as rick-local-worker/relay.ts (a unix socket
 * handed into the box, the box's own in-box relay turns it back into 127.0.0.1:<port>), but the upstream here is
 * Ollama Cloud over HTTPS rather than a LAN Ollama server, so the normal relay (http-only, no auth) cannot be used
 * unmodified.
 *
 * Two walls the box itself does not get to decide:
 *   1. The API key (process.env.OLLAMA_API_KEY — same source Rick's own chat at control-center/lib/rick-chat.js
 *      uses) is added to the forwarded request here, server side. It is never put in the box's environment and
 *      never read from anything the box sends.
 *   2. The model name is pinned to the one Michael configured for this feature. The box may ask for anything in
 *      the request body; only `allowedModel` is ever actually requested of Ollama Cloud.
 */
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { usageFromBody } from "./usage";

export const CLOUD_RELAY_HOST = "ollama.com";
export const ALLOWED_PATH = "/v1/chat/completions";
const UPSTREAM_TIMEOUT_MS = 180_000;

export type CloudModelRelay = { socketPath: string; close: () => void };

/** True only for exactly the one call this relay exists to forward. Pure, so the box-facing wall is unit-testable. */
export function isRequestAllowed(method: string | undefined, url: string | undefined): boolean {
  const p = (url ?? "").split("?")[0];
  return method === "POST" && p === ALLOWED_PATH;
}

/**
 * Parses the box's request body and pins `model` to `allowedModel` regardless of what the box asked for. Pure, so
 * the model-pinning wall is unit-testable without a network call. Throws on invalid JSON.
 */
export function pinModel(bodyText: string, allowedModel: string): string {
  const parsed = JSON.parse(bodyText) as Record<string, unknown>;
  parsed.model = allowedModel;
  return JSON.stringify(parsed);
}

export function startCloudModelRelay(opts: { apiKey: string; allowedModel: string; /** Called with the token counts of each answer that carries them (the token log). */ onUsage?: (u: { promptTokens: number; completionTokens: number; cachedTokens?: number }) => void; /** Tests only: a plain-http upstream in place of Ollama Cloud. */ testUpstream?: { host: string; port: number } }): Promise<CloudModelRelay> {
  const apiKey = opts.apiKey.trim();
  if (!apiKey) return Promise.reject(new Error("OLLAMA_API_KEY not configured"));
  if (!opts.allowedModel.trim()) return Promise.reject(new Error("allowedModel required"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jb-relay-"));
  const socketPath = path.join(dir, "m.sock");
  const server = http.createServer((req, res) => {
    if (!isRequestAllowed(req.method, req.url)) {
      res.writeHead(403, { "content-type": "text/plain" });
      res.end("refused: this relay only passes a chat/completions call to Ollama Cloud");
      req.resume();
      return;
    }
    const chunks: Buffer[] = [];
    let tooBig = false;
    req.on("data", (c: Buffer) => {
      if (tooBig) return;
      chunks.push(c);
      if (chunks.reduce((n, b) => n + b.length, 0) > 8 * 1024 * 1024) {
        tooBig = true;
        res.writeHead(413, { "content-type": "text/plain" });
        res.end("refused: request body too large");
        req.destroy();
      }
    });
    req.on("end", () => {
      if (tooBig) return;
      let bodyText: string;
      try {
        bodyText = pinModel(Buffer.concat(chunks).toString("utf8"), opts.allowedModel);
      } catch {
        res.writeHead(400, { "content-type": "text/plain" });
        res.end("refused: body was not valid JSON");
        return;
      }
      const doRequest = opts.testUpstream ? http.request : https.request;
      const up = doRequest(
        {
          host: opts.testUpstream?.host ?? CLOUD_RELAY_HOST,
          port: opts.testUpstream?.port ?? 443,
          method: "POST",
          path: ALLOWED_PATH,
          headers: {
            "content-type": "application/json",
            "content-length": Buffer.byteLength(bodyText),
            authorization: `Bearer ${apiKey}`,
          },
          timeout: UPSTREAM_TIMEOUT_MS,
        },
        (r) => {
          res.writeHead(r.statusCode ?? 502, { "content-type": r.headers["content-type"] ?? "application/json" });
          // count the tokens as the answer passes through (Aider runs with --no-stream, so the body is one JSON object)
          const seen: Buffer[] = [];
          let seenBytes = 0;
          r.on("data", (c: Buffer) => { if (seenBytes < 4 * 1024 * 1024) { seen.push(c); seenBytes += c.length; } });
          r.on("end", () => {
            if (!opts.onUsage) return;
            const u = usageFromBody(Buffer.concat(seen).toString("utf8"));
            if (u) try { opts.onUsage(u); } catch { /* the log never breaks a build */ }
          });
          r.pipe(res);
        },
      );
      up.on("timeout", () => up.destroy(new Error("upstream timeout")));
      up.on("error", () => {
        if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
        res.end("refused: upstream error");
      });
      res.on("close", () => up.destroy());
      up.end(bodyText);
    });
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(socketPath, () => resolve({ socketPath, close: () => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); } }));
  });
}
