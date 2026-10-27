import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { inspectorReadiness, resolveClaudeBin, scheduledPath, writeReadiness } from "./claude-bin";
import { claudeHeadlessRunner, inspectorEnv } from "./runner";

const made: string[] = [];
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

/** A fake install: HOME with ~/.local/bin/claude (a script that answers like claude) and a login file. */
function fakeHome(opts: { login?: boolean; script?: string } = {}) {
  const home = tmp("cb-home-");
  fs.mkdirSync(path.join(home, ".local", "bin"), { recursive: true });
  const bin = path.join(home, ".local", "bin", "claude");
  fs.writeFileSync(bin, opts.script ?? '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.1.302 (Claude Code)"; else echo \'{"result":"{\\"verdict\\":\\"PASS\\"}","is_error":false,"total_cost_usd":0.01,"usage":{"input_tokens":1,"output_tokens":1},"modelUsage":{"claude-x":{}}}\'; fi\n', { mode: 0o755 });
  if (opts.login !== false) {
    fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(home, ".claude", ".credentials.json"), "{}");
  }
  return { home, bin };
}

describe("finding Claude Code when the scheduled doctor has a bare PATH", () => {
  it("finds ~/.local/bin/claude even though PATH has nothing", () => {
    const { home, bin } = fakeHome();
    const found = resolveClaudeBin({ PATH: "/usr/bin:/bin" } as NodeJS.ProcessEnv, home);
    assert.equal(found?.path, bin);
    assert.equal(resolveClaudeBin({ PATH: "/usr/bin:/bin" } as NodeJS.ProcessEnv, tmp("cb-empty-")), null);
  });

  it("RICK_CLAUDE_BIN wins, and the PATH it builds reaches claude and node", () => {
    const { bin } = fakeHome();
    assert.equal(resolveClaudeBin({ RICK_CLAUDE_BIN: bin, PATH: "" } as NodeJS.ProcessEnv, "/nonexistent")?.via, "RICK_CLAUDE_BIN");
    const p = scheduledPath(bin, "/usr/bin", "/opt/node/bin/node").split(":");
    assert.ok(p.includes(path.dirname(bin)) && p.includes("/opt/node/bin") && p.includes("/usr/bin"));
    assert.equal(new Set(p).size, p.length, "no duplicates");
  });

  it("the inspector's environment carries that PATH and never the real Hermes folder", () => {
    const { home, bin } = fakeHome();
    const env = inspectorEnv({ HOME: home, PATH: "/usr/bin" } as NodeJS.ProcessEnv, "/cfg", "/sb");
    assert.ok(env.PATH!.split(":").includes(path.dirname(bin)));
    assert.equal(env.HOME, home);
  });

  it("the readiness line says ready, or says exactly what is missing", () => {
    const { home } = fakeHome();
    const ok = inspectorReadiness({ env: { PATH: "/usr/bin:/bin" } as NodeJS.ProcessEnv, home, now: new Date("2026-10-16T23:00:00Z") });
    assert.equal(ok.ready, true);
    assert.match(ok.line, /^Inspector ready \(Claude Code 2\.1\.302/);
    const noClaude = inspectorReadiness({ env: { PATH: "/usr/bin" } as NodeJS.ProcessEnv, home: tmp("cb-none-") });
    assert.equal(noClaude.ready, false);
    assert.match(noClaude.line, /can't find Claude Code/);
    const h2 = fakeHome({ login: false });
    const noLogin = inspectorReadiness({ env: { PATH: "/usr/bin" } as NodeJS.ProcessEnv, home: h2.home });
    assert.equal(noLogin.ready, false);
    assert.match(noLogin.line, /can't find the Claude login/);
    const broken = fakeHome({ script: "#!/bin/sh\nexit 3\n" });
    assert.match(inspectorReadiness({ env: { PATH: "/usr/bin" } as NodeJS.ProcessEnv, home: broken.home }).line, /can't start Claude Code/);
    const hermes = tmp("cb-hermes-");
    writeReadiness(hermes, ok);
    assert.equal(JSON.parse(fs.readFileSync(path.join(hermes, "rick-inspections", "readiness.json"), "utf8")).ready, true);
  });

  it("the headless runner starts Claude from a bare environment (this was spawn claude ENOENT)", async () => {
    const { home } = fakeHome();
    const saved = { HOME: process.env.HOME, PATH: process.env.PATH, RICK_CLAUDE_BIN: process.env.RICK_CLAUDE_BIN, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR };
    try {
      process.env.HOME = home;
      process.env.PATH = "/usr/bin:/bin";
      delete process.env.RICK_CLAUDE_BIN;
      delete process.env.CLAUDE_CONFIG_DIR;
      const r = await claudeHeadlessRunner({ home }).run({ prompt: "x", cwd: home, scratchDir: undefined as never, timeoutMs: 20_000 } as never);
      assert.equal(r.kind, "ok", JSON.stringify(r));
    } finally {
      for (const [k, v] of Object.entries(saved)) (v === undefined ? delete process.env[k] : (process.env[k] = v));
    }
  });
});
