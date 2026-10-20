// Where the Control Center listens (Michael, 2026-10-20, option (b)): this PC and its own Tailscale address, nothing else.
// Real server processes (control-center/server.js) on a random port with a temporary data folder; the listeners are read from /proc/net/tcp*.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function allFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, name.name);
    if (name.isDirectory()) out.push(...allFiles(full, base));
    else out.push(path.relative(base, full));
  }
  return out.sort();
}

function sandboxEnv(dataDir, port, host) {
  const env = {
    ...process.env,
    PORT: String(port),
    CONTROL_CENTER_DATA_DIR: dataDir,
    RICK_ROOT: path.join(dataDir, "rick"),
    HERMES_HOME: path.join(dataDir, "hermes"),
    RICK_ROADMAP_TASKS_PATH: path.join(dataDir, "ledger", "ROADMAP_TASKS.json"),
    RICK_WORKER_JOBS_DIR: path.join(dataDir, "ledger", "worker-jobs"),
    RICK_DISCORD_HUMAN_GATE_DIR: path.join(dataDir, "ledger", "gates"),
    RICK_BRAIN_LEDGER: path.join(dataDir, "ledger", "brain"),
    RICK_DISCORD_GATE_INBOX_DIR: path.join(dataDir, "ledger", "gate-inbox"),
    RICK_SCHEDULER_EVENTS_DIR: path.join(dataDir, "ledger", "scheduler-events"),
    RICK_CC_HOME_SNAPSHOT: "0",
  };
  delete env.HOST;
  if (host !== undefined) env.HOST = host;
  return env;
}

function freshSandbox() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "cc-perimeter-"));
  mkdirSync(path.join(dir, "hermes"), { recursive: true });
  mkdirSync(path.join(dir, "rick"), { recursive: true });
  writeFileSync(path.join(dir, "sentinel.txt"), "unchanged\n");
  return dir;
}

function startServer(dataDir, port, host) {
  const child = spawn(process.execPath, ["--no-warnings", "server.js"], { cwd: ROOT, env: sandboxEnv(dataDir, port, host), stdio: ["ignore", "pipe", "pipe"] });
  const state = { out: "", exit: null };
  child.stdout.on("data", (d) => (state.out += d));
  child.stderr.on("data", (d) => (state.out += d));
  const exited = new Promise((resolve) => child.on("exit", (code) => { state.exit = code; resolve(code); }));
  return { child, state, exited };
}

function getJson(host, port, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host, port, path: pathname, timeout: 3000 }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  });
}

async function waitHealthy(host, port) {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await getJson(host, port, "/api/health")) === 200) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no health on ${host}:${port}`);
}

const connectResult = (host, port) =>
  new Promise((resolve) => {
    const s = net.connect({ host, port, timeout: 1500 });
    s.on("connect", () => { s.destroy(); resolve("CONNECTED"); });
    s.on("timeout", () => { s.destroy(); resolve("TIMEOUT"); });
    s.on("error", (e) => resolve(e.code || "ERROR"));
  });

/** Every LISTEN row (state 0A) for the port in /proc/net/tcp and tcp6: the local address as the kernel prints it. */
function listeners(port) {
  const hex = port.toString(16).toUpperCase().padStart(4, "0");
  const rows = [];
  for (const file of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    for (const line of readFileSync(file, "utf8").split("\n").slice(1)) {
      const cols = line.trim().split(/\s+/);
      if (cols.length < 4 || cols[3] !== "0A") continue;
      const [addr, p] = cols[1].split(":");
      if (p === hex) rows.push(`${file.endsWith("6") ? "v6" : "v4"}:${addr}`);
    }
  }
  return rows.sort();
}
const v4hex = (ip) => `v4:${ip.split(".").reverse().map((n) => Number(n).toString(16).toUpperCase().padStart(2, "0")).join("")}`;
const V6_LOOPBACK = "v6:00000000000000000000000001000000";

/** The machine's addresses, found independently of the code under test. */
function machine() {
  const lan = [];
  let tailscale = null;
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== "IPv4" || a.internal) continue;
      const octets = a.address.split(".").map(Number);
      const cgnat = octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127;
      if (/^tailscale/i.test(name) && cgnat) tailscale = a.address;
      else lan.push(a.address);
    }
  }
  return { lan, tailscale };
}

const randomPort = () => 4300 + Math.floor(Math.random() * 600);

async function stop(s) {
  if (s.state.exit === null) s.child.kill("SIGTERM");
  await Promise.race([s.exited, new Promise((r) => setTimeout(r, 5000))]);
  if (s.state.exit === null) s.child.kill("SIGKILL");
}

describe("where the Control Center listens", () => {
  it("every HOST that is not one of the three allowed words is refused (exit 4) before the database, the BOOT row or any listener", async () => {
    const bad = ["::", "192.168.1.20", "100.101.102.103", "localhost", " 127.0.0.1", "127.0.0.1 ", "LOOPBACK+TAILSCALE", "loopback+tailscale ", "127.0.0.1,100.101.102.103", "0", "*"];
    for (const host of bad) {
      const dir = freshSandbox();
      const port = randomPort();
      try {
        const before = allFiles(dir);
        const s = startServer(dir, port, host);
        const code = await Promise.race([s.exited, new Promise((r) => setTimeout(() => r("STILL RUNNING"), 10_000))]);
        if (code === "STILL RUNNING") await stop(s);
        assert.equal(code, 4, `HOST=${JSON.stringify(host)} exits with code 4 (got ${code}); output: ${s.state.out.slice(-300)}`);
        assert.match(s.state.out, /is refused/, `HOST=${JSON.stringify(host)} names the refusal`);
        assert.deepEqual(listeners(port), [], `HOST=${JSON.stringify(host)} opened no listener`);
        assert.deepEqual(allFiles(dir), before, `HOST=${JSON.stringify(host)} left the data folder exactly as it was (no app.db, no BOOT row)`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  for (const [label, host] of [["no HOST at all", undefined], ["an empty HOST", ""], ["HOST=127.0.0.1", "127.0.0.1"]]) {
    it(`${label}: exactly one listener, on 127.0.0.1; the local network address is refused`, async () => {
      const dir = freshSandbox();
      const port = randomPort();
      const s = startServer(dir, port, host);
      try {
        await waitHealthy("127.0.0.1", port);
        assert.deepEqual(listeners(port), [v4hex("127.0.0.1")]);
        const { lan } = machine();
        assert.ok(lan.length > 0, "this machine has a non-loopback, non-Tailscale IPv4 address to try (without one the refusal below would prove nothing)");
        for (const ip of lan) assert.equal(await connectResult(ip, port), "ECONNREFUSED", `${ip} is not served`);
        assert.ok(existsSync(path.join(dir, "app.db")), "the startup work ran after the check");
      } finally {
        await stop(s);
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }

  it("HOST=0.0.0.0 (what the already-installed desktop app still passes) is NEVER a wildcard: this PC and its own Tailscale address only, with a warning", async () => {
    const dir = freshSandbox();
    const port = randomPort();
    const s = startServer(dir, port, "0.0.0.0");
    try {
      await waitHealthy("127.0.0.1", port);
      const { lan, tailscale } = machine();
      const expected = [v4hex("127.0.0.1"), ...(tailscale ? [v4hex(tailscale)] : [])].sort();
      for (let i = 0; i < 40 && listeners(port).length < expected.length; i++) await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual(listeners(port), expected);
      assert.ok(!listeners(port).includes("v4:00000000"), "no wildcard row");
      assert.match(s.state.out, /came from an old desktop build: NOT bound as a wildcard/);
      assert.ok(lan.length > 0);
      for (const ip of lan) assert.equal(await connectResult(ip, port), "ECONNREFUSED", `${ip} is not served`);
    } finally {
      await stop(s);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("HOST=::1 listens on the IPv6 loopback only", async () => {
    assert.ok(Object.values(os.networkInterfaces()).flat().some((a) => a && a.internal && a.address === "::1"), "this machine has the IPv6 loopback");
    const dir = freshSandbox();
    const port = randomPort();
    const s = startServer(dir, port, "::1");
    try {
      await waitHealthy("::1", port);
      assert.deepEqual(listeners(port), [V6_LOOPBACK]);
      assert.equal(await connectResult("127.0.0.1", port), "ECONNREFUSED");
    } finally {
      await stop(s);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("HOST=loopback+tailscale: 127.0.0.1 and this machine's own Tailscale address (when it has one) and NOTHING else; the local network address is refused", async () => {
    const dir = freshSandbox();
    const port = randomPort();
    const s = startServer(dir, port, "loopback+tailscale");
    try {
      await waitHealthy("127.0.0.1", port);
      const { lan, tailscale } = machine();
      const expected = [v4hex("127.0.0.1"), ...(tailscale ? [v4hex(tailscale)] : [])].sort();
      // the second listener is opened a moment after the first: wait for the rows to settle
      for (let i = 0; i < 40 && listeners(port).length < expected.length; i++) await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual(listeners(port), expected, tailscale ? "loopback and the Tailscale address" : "no Tailscale address on this machine: loopback only");
      if (tailscale) {
        assert.equal(await getJson(tailscale, port, "/api/health"), 200, "reachable on the Tailscale address");
        assert.doesNotMatch(s.state.out, /Tailscale address not found/);
      } else {
        assert.match(s.state.out, /Tailscale address not found: listening on 127\.0\.0\.1 only/);
      }
      assert.ok(lan.length > 0, "this machine has a local-network address to try");
      for (const ip of lan) assert.equal(await connectResult(ip, port), "ECONNREFUSED", `${ip} is not served`);
    } finally {
      await stop(s);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the login rule is unchanged on the loopback listener: a page asks for the login, and nine wrong passwords lock the source", async () => {
    const dir = freshSandbox();
    const port = randomPort();
    // a ready, password-protected state, built the way the other Control Center tests build it
    const setup = path.join(dir, "_setup.mjs");
    writeFileSync(setup, `
      import { pathToFileURL } from 'node:url';
      process.env.CONTROL_CENTER_DATA_DIR = ${JSON.stringify(dir)};
      const { runMigrations, settingSet, closeDb } = await import(pathToFileURL(${JSON.stringify(ROOT)} + '/lib/db.js').href);
      const { hashPassword } = await import(pathToFileURL(${JSON.stringify(ROOT)} + '/lib/security.js').href);
      runMigrations();
      settingSet('dashboard_password_hash', hashPassword('test-password-ok'));
      settingSet('session_secret', 'session_secret_test_value_32chars!!');
      settingSet('setup_state', 'READY');
      closeDb();
    `);
    await new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [setup], { cwd: ROOT, env: { ...process.env, CONTROL_CENTER_DATA_DIR: dir }, stdio: "ignore" });
      p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`setup ${code}`))));
    });
    const s = startServer(dir, port, "loopback+tailscale");
    try {
      await waitHealthy("127.0.0.1", port);
      const page = await new Promise((resolve, reject) => http.get({ host: "127.0.0.1", port, path: "/" }, (res) => { res.resume(); resolve({ status: res.statusCode, location: res.headers.location }); }).on("error", reject));
      assert.equal(page.status, 302);
      assert.match(String(page.location), /\/login/);
      let last = null;
      for (let i = 0; i < 9; i++) {
        last = await new Promise((resolve, reject) => {
          const body = "password=wrong-" + i;
          const req = http.request({ host: "127.0.0.1", port, path: "/login", method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", "content-length": Buffer.byteLength(body) } }, (res) => {
            let text = "";
            res.on("data", (d) => (text += d));
            res.on("end", () => resolve({ status: res.statusCode, text, cookie: res.headers["set-cookie"] }));
          });
          req.on("error", reject);
          req.end(body);
        });
      }
      assert.equal(last.status, 401);
      assert.match(last.text, /LOCKED/);
      assert.equal(last.cookie, undefined, "no session cookie");
    } finally {
      await stop(s);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the resolver itself", () => {
  it("accepts a Tailscale address only on an interface named tailscale AND in 100.64.0.0/10", async () => {
    const { tailscaleAddress, resolveBindHosts } = await import("../lib/bind-host.js");
    const iface = (name, address) => ({ [name]: [{ family: "IPv4", address, internal: false }] });
    assert.equal(tailscaleAddress(iface("tailscale0", "100.107.13.126")), "100.107.13.126");
    assert.equal(tailscaleAddress(iface("Tailscale", "100.64.0.1")), "100.64.0.1");
    assert.equal(tailscaleAddress(iface("eth0", "100.107.13.126")), null, "a network card with a 100.64 address is not Tailscale");
    assert.equal(tailscaleAddress(iface("tailscale0", "192.168.1.5")), null, "an interface called tailscale with an address outside the range is not used");
    assert.equal(tailscaleAddress(iface("tailscale0", "100.128.0.1")), null, "100.128.0.0 is outside 100.64.0.0/10");
    assert.deepEqual(resolveBindHosts("loopback+tailscale", iface("tailscale0", "100.107.13.126")).hosts, ["127.0.0.1", "100.107.13.126"]);
    assert.deepEqual(resolveBindHosts("loopback+tailscale", {}).hosts, ["127.0.0.1"], "no Tailscale: loopback only");
    assert.equal(resolveBindHosts("100.107.13.126", iface("tailscale0", "100.107.13.126")).ok, false, "a literal address is refused even when it is this machine's own");
    assert.deepEqual(resolveBindHosts("0.0.0.0", iface("tailscale0", "100.107.13.126")).hosts, ["127.0.0.1", "100.107.13.126"], "0.0.0.0 is never passed on as a wildcard");
    assert.deepEqual(resolveBindHosts("0.0.0.0", {}).hosts, ["127.0.0.1"]);
  });
});
