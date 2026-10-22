/**
 * The stand-in Command Center (android/rick/testlab/fake-pc.mjs) through its real request handler on a real local port: a wrong
 * password is refused, a missing token is refused, the Home and Budget payloads have what the flows assert on, a typed reading
 * changes the Budget view, and every request lands in the log the runner reads.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

type Service = { id: string; title: string; rows: { text: string }[]; reading: { label: string } };
type Payload = { ok?: boolean; reason?: string; token?: string; worker?: string; needsYou?: number; budgetPill?: string; state?: string; updateAvailable?: boolean; paused?: boolean; services?: Service[] };

const serverModule = path.resolve(__dirname, "..", "..", "..", "android", "rick", "testlab", "fake-pc.mjs");

async function start(logFile: string) {
  process.env.RICK_FAKE_PC_LOG = logFile;
  const mod = await import(serverModule);
  const server = http.createServer((req, res) => { mod.handle(req, res).catch(() => { res.statusCode = 500; res.end("{}"); }); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const call = async (method: string, p: string, body?: unknown, token?: string) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, json: (await r.json()) as Payload };
  };
  return { call, close: () => new Promise<void>((r) => server.close(() => r())) };
}

test("fake-pc: only this PC's addresses are allowed", async () => {
  const mod = await import(serverModule);
  for (const ok of ["127.0.0.1", "::1", "::ffff:127.0.0.1", "172.17.48.1", "::ffff:172.31.0.9"]) assert.equal(mod.allowedRemote(ok), true, ok);
  for (const no of ["203.0.113.5", "10.0.0.2", "192.168.1.20", "172.15.0.1", "172.32.0.1", "", undefined]) assert.equal(mod.allowedRemote(no), false, String(no));
});

test("fake-pc: a request from another address is refused with 403 and logged, never answered with data", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fake-pc-far-"));
  const logFile = path.join(dir, "requests.jsonl");
  process.env.RICK_FAKE_PC_LOG = logFile;
  const mod = await import(serverModule);
  const server = http.createServer((req, res) => {
    Object.defineProperty(req.socket, "remoteAddress", { value: "203.0.113.5" });
    mod.handle(req, res).catch(() => { res.statusCode = 500; res.end("{}"); });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    const port = (server.address() as { port: number }).port;
    const r = await fetch(`http://127.0.0.1:${port}/api/app/v1/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: "test-lab" }) });
    assert.equal(r.status, 403);
    assert.equal((await r.json() as { token?: string }).token, undefined);
    const log = fs.readFileSync(logFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(log[0].refusedFrom, "203.0.113.5");
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("fake-pc: sign-in, auth, Home and Budget, a saved reading, and the request log", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fake-pc-"));
  const logFile = path.join(dir, "requests.jsonl");
  const s = await start(logFile);
  try {
    const bad = await s.call("POST", "/api/app/v1/login", { password: "wrong" });
    assert.equal(bad.status, 401);
    assert.match(String(bad.json.reason), /did not match/);
    const noToken = await s.call("GET", "/api/app/v1/home");
    assert.equal(noToken.status, 401, "no token means signed out, never data");
    const login = await s.call("POST", "/api/app/v1/login", { password: "test-lab" });
    assert.equal(login.status, 200);
    const token = String(login.json.token);
    assert.ok(token.length > 0);
    const home = await s.call("GET", "/api/app/v1/home", undefined, token);
    assert.equal(home.json.worker, "Building: skills-websites-playbook");
    assert.equal(home.json.needsYou, 2);
    assert.equal(home.json.budgetPill, "1 service out");
    assert.equal(home.json.state, "running");
    const update = await s.call("GET", "/api/app/v1/update?versionCode=4", undefined, token);
    assert.equal(update.json.updateAvailable, false);
    const budget = await s.call("GET", "/api/app/v1/budget", undefined, token);
    const cursor = budget.json.services?.find((x) => x.id === "cursor");
    assert.equal(cursor?.title, "Cursor Pro+");
    assert.equal(cursor?.rows[0]?.text, "1%");
    const refused = await s.call("POST", "/api/app/v1/budget/reading", { service: "cursor", values: { cursor_models_pct: "" } }, token);
    assert.equal(refused.status, 400, "an empty reading is refused with a reason");
    assert.match(String(refused.json.reason), /Nothing was typed/);
    const saved = await s.call("POST", "/api/app/v1/budget/reading", { service: "cursor", values: { cursor_models_pct: "42" } }, token);
    assert.equal(saved.status, 200);
    const after = saved.json.services?.find((x) => x.id === "cursor");
    assert.equal(after?.rows[0]?.text, "42%");
    assert.equal(after?.reading.label, "Just now");
    const pause = await s.call("POST", "/api/app/v1/pause", { paused: true }, token);
    assert.equal(pause.json.paused, true, "the stand-in only records a pause; nothing real is touched");
    const unknown = await s.call("GET", "/api/app/v1/nothing", undefined, token);
    assert.equal(unknown.status, 404);
    // Down mode: the connection is dropped (the app's "Can't reach Rick" state), then back.
    await s.call("GET", "/lab/mode?down=1");
    await assert.rejects(s.call("GET", "/api/app/v1/home", undefined, token), "a request while down gets no answer at all");
    await s.call("GET", "/lab/mode?down=0");
    assert.equal((await s.call("GET", "/api/app/v1/home", undefined, token)).status, 200);
    const log = fs.readFileSync(logFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.deepEqual(log.filter((e) => e.method === "POST" && e.path === "/api/app/v1/pause").length, 1);
    assert.deepEqual(log.filter((e) => e.path === "/api/app/v1/login").map((e) => e.status), [401, 200], "each sign-in attempt is logged with its status");
    assert.equal(log.filter((e) => e.dropped).length, 1, "the dropped request is logged");
    assert.deepEqual(log.filter((e) => e.path === "/api/app/v1/kill-switch").length, 0);
    assert.ok(log.every((e) => e.path !== "/api/app/v1/login" || e.body.password === "(hidden)"), "the password is never written to the log");
  } finally {
    await s.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
