/**
 * The only way out of the agent's box. The box has no network; this relay listens on a unix socket that is handed into the box, and forwards every connection
 * only the calls an agent needs for thinking to the model server (and nowhere else): chat and generate, not pull, delete, copy or create. Inside the box a small relay turns the socket back into 127.0.0.1:<port>, which is where the agent thinks the model is.
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

export const BOX_SOCKET = "/run/model.sock";

/** Runs INSIDE the box (with the agent's Python): 127.0.0.1:$MODEL_RELAY_PORT -> the socket. */
export const IN_BOX_RELAY = `
import os, socket, threading
def pump(a, b):
    try:
        while True:
            d = a.recv(65536)
            if not d:
                break
            b.sendall(d)
    except Exception:
        pass
    finally:
        for s in (a, b):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except Exception:
                pass
srv = socket.socket()
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(("127.0.0.1", int(os.environ["MODEL_RELAY_PORT"])))
srv.listen(16)
while True:
    c, _ = srv.accept()
    u = socket.socket(socket.AF_UNIX)
    u.connect("${BOX_SOCKET}")
    threading.Thread(target=pump, args=(c, u), daemon=True).start()
    threading.Thread(target=pump, args=(u, c), daemon=True).start()
`;

export type ModelRelay = { socketPath: string; port: number; close: () => void };

/** What the boxed agent may ask the model server. Pulling a model (a way out to the internet), deleting or copying one is refused. */
const ALLOWED = new Set([
  "POST /api/chat", "POST /api/generate", "POST /api/show", "GET /api/tags", "GET /api/version",
  "POST /v1/chat/completions", "POST /v1/completions", "GET /v1/models",
]);
export function relayAllows(method: string | undefined, url: string | undefined): boolean {
  const p = (url ?? "").split("?")[0];
  return ALLOWED.has(`${(method ?? "").toUpperCase()} ${p}`);
}

/** On this machine: a unix socket that forwards allowed requests to the model server's host and port. Refuses a target that is not an http address. */
export function startModelRelay(apiBase: string): Promise<ModelRelay> {
  const u = new URL(apiBase);
  if (u.protocol !== "http:") return Promise.reject(new Error("the model server address must be http://host:port"));
  const port = Number(u.port || 80);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lw-relay-"));
  const socketPath = path.join(dir, "m.sock");
  const server = http.createServer((req, res) => {
    if (!relayAllows(req.method, req.url)) {
      res.writeHead(403, { "content-type": "text/plain" });
      res.end("refused: this relay only passes chat and generate calls to the model");
      req.resume();
      return;
    }
    const up = http.request({ host: u.hostname, port, method: req.method, path: req.url, headers: { ...req.headers, host: u.host } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    up.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    res.on("close", () => up.destroy());
    req.pipe(up);
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(socketPath, () => resolve({ socketPath, port, close: () => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); } }));
  });
}
