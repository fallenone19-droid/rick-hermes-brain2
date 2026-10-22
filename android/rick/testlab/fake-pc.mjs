/**
 * A stand-in Command Center for the Rick App Test Lab. The debug build of the phone app talks to http://127.0.0.1:8799 (its own
 * localhost); the lab maps that port from the virtual phone to this server with `adb reverse`, so the app sees a PC that always
 * answers the same test data. Nothing here touches the real Hermes folder, the real gates or the real switches: a tap on Pause or
 * Stop in a flow reaches this file only, and every request (with the status it got) is written to a log the runner reads afterwards.
 *
 *   node android/rick/testlab/fake-pc.mjs            (RICK_FAKE_PC_PORT, RICK_FAKE_PC_LOG, RICK_FAKE_PC_PASSWORD)
 *
 * The password is test data ("test-lab"), not a secret: the app signs in with it, and the server answers with a fixed token.
 * Lab control (no token, test data only): GET /lab/mode?down=1 makes every later app request drop the connection (the "PC is
 * off" state the app must show), ?down=0 brings it back; GET /lab/reset puts the Budget fixture back.
 * Reach: it listens on every interface (Windows' localhost forwarding into WSL does not reach a loopback-only listener), but it
 * answers only this PC: loopback and the private 172.16/12 range WSL's virtual network uses (the forwarded phone connections arrive
 * from there). Any other address gets 403 and a log line. It runs only while a lab run runs; the runner starts and kills it.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.RICK_FAKE_PC_PORT ?? 8799);
const PASSWORD = process.env.RICK_FAKE_PC_PASSWORD || "test-lab";
const TOKEN = "lab-token-not-a-secret";
const VERSION = "lab-1";

/** The same Budget view the Robolectric screenshots use, so the phone shows the screens Michael approved. */
const budgetFixture = () => JSON.parse(readFileSync(path.join(here, "..", "app", "src", "test", "resources", "budget-view.json"), "utf8"));
let budget = budgetFixture();
let down = false;

export const home = () => ({
  version: VERSION,
  state: "running",
  stateSince: "",
  stateWhy: "",
  worker: "Building: skills-websites-playbook",
  nextTask: "Claude Code · started 22 min ago",
  needsYou: 2,
  needsYouTitles: ["Command Center: this PC and Tailscale only", "Banner: Workers paused until the 3090s"],
  lastLand: "stop button landed.",
  invariantOk: true,
  invariant: "The loop is healthy. A worker is running, a gate is waiting, or the queue is empty.",
  killSwitch: "running",
  spend: "Cursor Pro+: Cursor Models 1%, Other Models 100% used",
  budgetPill: "1 service out",
});

function record(entry) {
  // Read at call time (not at load) so one loaded module can serve several log files, as the tests do.
  const log = process.env.RICK_FAKE_PC_LOG || "";
  if (!log) return;
  appendFileSync(log, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

function readBody(req) {
  return new Promise((resolve) => {
    let text = "";
    req.on("data", (c) => { text += c; });
    req.on("end", () => { try { resolve(text ? JSON.parse(text) : {}); } catch { resolve({}); } });
  });
}

/** Apply a typed reading to the fixture the way the PC does: the field becomes the new row text and "last reading" becomes now. */
export function applyReading(view, service, values, now = new Date()) {
  const s = view.services.find((x) => x.id === service);
  if (!s) return { ok: false, error: `Unknown service ${service}.` };
  const typed = Object.entries(values || {}).filter(([, v]) => String(v).trim() !== "");
  if (typed.length === 0) return { ok: false, error: "Nothing was typed." };
  for (const [key, value] of typed) {
    const field = s.fields.find((f) => f.key === key);
    if (!field) return { ok: false, error: `Unknown field ${key}.` };
    const row = s.rows.find((r) => r.label === field.label);
    if (row) { row.pct = Number(value); row.text = `${value}${field.unit}`; row.level = Number(value) >= 100 ? "out" : "ok"; }
  }
  s.reading = { at: now.toISOString(), label: "Just now", live: false };
  view.updatedAt = now.toISOString();
  return { ok: true };
}

/** One app route: the status and body the PC would answer with. Pure apart from the Budget fixture it updates. */
export function route(method, p, query, body, authed) {
  if (p === "/api/app/v1/login" && method === "POST") {
    if (String(body.password || "") !== PASSWORD) return [401, { ok: false, reason: "The password did not match." }];
    return [200, { ok: true, version: VERSION, token: TOKEN }];
  }
  if (!authed) return [401, { ok: false, reason: "Your sign-in expired. Sign in again." }];
  if (p === "/api/app/v1/home") return [200, home()];
  if (p === "/api/app/v1/update") return [200, { version: VERSION, updateAvailable: false, installedCode: Number(query.versionCode || 0) }];
  if (p === "/api/app/v1/alerts") return [200, { version: VERSION, alerts: [] }];
  if (p === "/api/app/v1/kill-switch" && method === "GET") return [200, { version: VERSION, stopped: false, since: "", label: "Rick is running." }];
  if (p === "/api/app/v1/kill-switch" && method === "POST") return [200, { ok: true, version: VERSION, stopped: body.stopped === true }];
  if (p === "/api/app/v1/pause" && method === "GET") return [200, { version: VERSION, paused: false }];
  if (p === "/api/app/v1/pause" && method === "POST") return [200, { ok: true, version: VERSION, paused: body.paused === true }];
  if (p === "/api/app/v1/approvals") return [200, { version: VERSION, approvals: [], history: [] }];
  if (p === "/api/app/v1/chat" && method === "GET") return [200, { version: VERSION, lines: [], transcript: "" }];
  if (p === "/api/app/v1/chat" && method === "POST") return [200, { ok: true, version: VERSION, reply: "Rick got that (test lab)." }];
  if (p === "/api/app/v1/budget" && method === "GET") return [200, { version: VERSION, ...budget }];
  if (p === "/api/app/v1/budget/reading" && method === "POST") {
    const saved = applyReading(budget, String(body.service || ""), body.values);
    if (!saved.ok) return [400, { ok: false, error: saved.error, reason: saved.error }];
    return [200, { ok: true, version: VERSION, ...budget }];
  }
  if (p === "/api/app/v1/crash" || p === "/api/app/v1/test-notification") return [200, { ok: true, version: VERSION }];
  return [404, { ok: false, reason: "Unknown app route." }];
}

/** Only this PC may talk to the stand-in PC: loopback, or the private 172.16.0.0/12 range WSL's virtual network uses. */
export function allowedRemote(address) {
  const a = String(address || "").replace(/^::ffff:/, "");
  if (a === "::1" || a.startsWith("127.")) return true;
  const m = /^172\.(\d+)\./.exec(a);
  return Boolean(m && Number(m[1]) >= 16 && Number(m[1]) <= 31);
}

export async function handle(req, res) {
  const url = new URL(req.url || "/", "http://local");
  const p = url.pathname;
  const method = req.method || "GET";
  const query = Object.fromEntries(url.searchParams);
  const send = (status, payload) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(payload)); };
  if (!allowedRemote(req.socket?.remoteAddress)) { record({ method, path: p, status: 403, refusedFrom: String(req.socket?.remoteAddress || "") }); return send(403, { ok: false, reason: "Only this PC may use the test lab's stand-in PC." }); }
  if (p === "/lab/mode") { down = query.down === "1"; record({ method, path: p, query, status: 200, lab: true }); return send(200, { ok: true, down }); }
  if (p === "/lab/reset") { budget = budgetFixture(); down = false; record({ method, path: p, query, status: 200, lab: true }); return send(200, { ok: true }); }
  if (down) {
    // The "PC is off" state: no answer at all, so the app's unreachable message is the real one (an IOException), not a status.
    record({ method, path: p, query, status: 0, dropped: true });
    req.socket.destroy();
    return;
  }
  const body = method === "POST" ? await readBody(req) : {};
  const authed = (req.headers.authorization || "") === `Bearer ${TOKEN}`;
  const [status, payload] = route(method, p, query, body, authed);
  record({ method, path: p, query, body: p.endsWith("/login") ? { password: "(hidden)" } : body, authed, status });
  send(status, payload);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // 0.0.0.0 so Windows' localhost forwarding into WSL reaches it (it does not reach a loopback-only listener); allowedRemote above
  // refuses every address that is not this PC's. Every app route but sign-in needs the token; the data is test data.
  const server = createServer((req, res) => { handle(req, res).catch((e) => { res.writeHead(500, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: false, reason: String(e?.message || e) })); }); });
  server.listen(PORT, "0.0.0.0", () => { console.log(`FAKE_PC_READY port=${server.address().port}`); });
}
