/**
 * A stand-in Command Center for the Rick App Test Lab. The debug build of the phone app talks to http://127.0.0.1:8799 (its own
 * localhost); the lab maps that port from the virtual phone to this server with `adb reverse`, so the app sees a PC that always
 * answers the same test data. Nothing here touches the real Hermes folder, the real gates or the real switches: a tap on Pause or
 * Stop in a flow reaches this file only, and every request is written to a log the runner reads afterwards.
 *
 *   node android/rick/testlab/fake-pc.mjs            (RICK_FAKE_PC_PORT, RICK_FAKE_PC_LOG, RICK_FAKE_PC_PASSWORD)
 *
 * The password is test data ("test-lab"), not a secret: the app signs in with it, and the server answers with a fixed token.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.RICK_FAKE_PC_PORT || 8799);
const LOG = process.env.RICK_FAKE_PC_LOG || "";
const PASSWORD = process.env.RICK_FAKE_PC_PASSWORD || "test-lab";
const TOKEN = "lab-token-not-a-secret";
const VERSION = "lab-1";

/** The same Budget view the Robolectric screenshots use, so the phone shows the screens Michael approved. */
const budgetFixture = () => JSON.parse(readFileSync(path.join(here, "..", "app", "src", "test", "resources", "budget-view.json"), "utf8"));
let budget = budgetFixture();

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
  if (!LOG) return;
  appendFileSync(LOG, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

const json = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};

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

export async function handle(req, res) {
  const url = new URL(req.url || "/", "http://local");
  const p = url.pathname;
  const method = req.method || "GET";
  const body = method === "POST" ? await readBody(req) : {};
  const auth = req.headers.authorization || "";
  record({ method, path: p, query: Object.fromEntries(url.searchParams), body: p.endsWith("/login") ? { password: "(hidden)" } : body, authed: auth === `Bearer ${TOKEN}` });
  if (p === "/api/app/v1/login" && method === "POST") {
    if (String(body.password || "") !== PASSWORD) return json(res, 401, { ok: false, reason: "The password did not match." });
    return json(res, 200, { ok: true, version: VERSION, token: TOKEN });
  }
  if (auth !== `Bearer ${TOKEN}`) return json(res, 401, { ok: false, reason: "Your sign-in expired. Sign in again." });
  if (p === "/api/app/v1/home") return json(res, 200, home());
  if (p === "/api/app/v1/update") return json(res, 200, { version: VERSION, updateAvailable: false, installedCode: Number(url.searchParams.get("versionCode") || 0) });
  if (p === "/api/app/v1/alerts") return json(res, 200, { version: VERSION, alerts: [] });
  if (p === "/api/app/v1/kill-switch" && method === "GET") return json(res, 200, { version: VERSION, stopped: false, since: "", label: "Rick is running." });
  if (p === "/api/app/v1/kill-switch" && method === "POST") return json(res, 200, { ok: true, version: VERSION, stopped: body.stopped === true });
  if (p === "/api/app/v1/pause" && method === "GET") return json(res, 200, { version: VERSION, paused: false });
  if (p === "/api/app/v1/pause" && method === "POST") return json(res, 200, { ok: true, version: VERSION, paused: body.paused === true });
  if (p === "/api/app/v1/approvals") return json(res, 200, { version: VERSION, approvals: [], history: [] });
  if (p === "/api/app/v1/chat" && method === "GET") return json(res, 200, { version: VERSION, lines: [], transcript: "" });
  if (p === "/api/app/v1/chat" && method === "POST") return json(res, 200, { ok: true, version: VERSION, reply: "Rick got that (test lab)." });
  if (p === "/api/app/v1/budget" && method === "GET") return json(res, 200, { version: VERSION, ...budget });
  if (p === "/api/app/v1/budget/reading" && method === "POST") {
    const saved = applyReading(budget, String(body.service || ""), body.values);
    if (!saved.ok) return json(res, 400, { ok: false, error: saved.error, reason: saved.error });
    return json(res, 200, { ok: true, version: VERSION, ...budget });
  }
  if (p === "/api/app/v1/crash" || p === "/api/app/v1/test-notification") return json(res, 200, { ok: true, version: VERSION });
  if (p === "/lab/reset") { budget = budgetFixture(); return json(res, 200, { ok: true }); }
  return json(res, 404, { ok: false, reason: "Unknown app route." });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // 0.0.0.0 so Windows' localhost forwarding into WSL reaches it; WSL's own address is not routable from outside this PC.
  createServer((req, res) => { handle(req, res).catch((e) => json(res, 500, { ok: false, reason: String(e?.message || e) })); }).listen(PORT, "0.0.0.0", () => {
    console.log(`FAKE_PC_READY port=${PORT}`);
  });
}
