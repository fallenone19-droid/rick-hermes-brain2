import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { aiderAgentRunner, aiderArgs, aiderEnv, aiderModelSettings } from "./aider";
import { runInSandbox } from "./agent";
import { LOCAL_WORKER_DEFAULTS, readLocalWorkerConfig } from "./config";
import { bwrapAvailable } from "./sandbox";

const venv = path.join(os.homedir(), ".rick-toolkit", "venvs", "code");
const haveAider = fs.existsSync(path.join(venv, "bin", "aider"));

describe("the Aider agent", () => {
  it("starts from the toolkit's safe defaults and adds only what an unattended run in the box needs", () => {
    const a = aiderArgs({ model: "ollama_chat/gpt-oss-20b-q" }, { venvDir: "/v", messageFile: "/h/task.txt", settingsFile: "/h/s.yml" });
    for (const safe of ["--no-analytics", "--no-check-update", "--no-auto-commits", "--no-gitignore", "--no-show-model-warnings"]) assert.ok(a.includes(safe), safe);
    assert.ok(!a.includes("--dry-run"), "a real run, not a dry run");
    assert.ok(a.includes("--yes-always") && a.includes("--no-stream") && a.includes("--no-suggest-shell-commands"));
    assert.equal(a[a.indexOf("--message-file") + 1], "/h/task.txt");
    assert.equal(a[a.indexOf("--model") + 1], "ollama_chat/gpt-oss-20b-q");
    assert.ok(!a.includes("--auto-test"), "no test command unless one is given");
    const withTests = aiderArgs({ model: "m" }, { venvDir: "/v", messageFile: "/h/t", settingsFile: "/h/s", testCmd: "npx tsx --test src/*.test.ts" });
    assert.equal(withTests[withTests.indexOf("--test-cmd") + 1], "npx tsx --test src/*.test.ts");
    assert.ok(withTests.includes("--auto-test"));
    const base = { venvDir: "/v", messageFile: "/h/t", settingsFile: "/h/s" };
    const extra = aiderArgs({ model: "m" }, { ...base, extraArgs: ["--openai-api-base", "http://127.0.0.1:1/v1"] });
    assert.deepEqual(extra.slice(-2), ["--openai-api-base", "http://127.0.0.1:1/v1"], "extra args go last");
    assert.deepEqual(aiderArgs({ model: "m" }, base), extra.slice(0, -2), "without extra args nothing else changes");
  });
  it("asks for a big enough context and low reasoning from the model server", () => {
    const y = aiderModelSettings({ model: "ollama_chat/gpt-oss-20b-q", reasoningEffort: "low" });
    assert.match(y, /name: ollama_chat\/gpt-oss-20b-q/);
    assert.match(y, /num_ctx: 32768/);
    assert.match(y, /think: low/);
  });
  it("is the default agent; the settings file can choose mini-swe-agent, and anything else means Aider", () => {
    assert.equal(LOCAL_WORKER_DEFAULTS.agent, "aider");
    const h = fs.mkdtempSync(path.join(os.tmpdir(), "lw-aider-cfg-"));
    try {
      fs.writeFileSync(path.join(h, "RICK_LOCAL_WORKERS.json"), '{"enabled": true, "agent": "mini-swe-agent"}');
      assert.equal(readLocalWorkerConfig(h).agent, "mini-swe-agent");
      for (const v of ['"codex"', "1", "null"]) {
        fs.writeFileSync(path.join(h, "RICK_LOCAL_WORKERS.json"), `{"enabled": true, "agent": ${v}}`);
        assert.equal(readLocalWorkerConfig(h).agent, "aider", v);
      }
    } finally {
      fs.rmSync(h, { recursive: true, force: true });
    }
  });
  it("Aider's environment points at the model address it is given, with analytics and update checks off, and holds no key", () => {
    const env = aiderEnv("http://127.0.0.1:11434");
    assert.equal(env.OLLAMA_API_BASE, "http://127.0.0.1:11434");
    assert.equal(env.AIDER_ANALYTICS, "false");
    assert.equal(env.AIDER_CHECK_UPDATE, "false");
    assert.ok(!Object.keys(env).some((k) => /KEY|TOKEN|SECRET/i.test(k)));
  });
  it("the runner starts Aider in the box with the task, the settings, the in-box relay as its model address, and reaches the model only through it", { skip: !bwrapAvailable() }, async () => {
    const seen: string[] = [];
    const model = http.createServer((q, res) => { seen.push(`${q.method} ${q.url}`); res.end("model says hi"); });
    await new Promise<void>((r) => model.listen(0, "0.0.0.0", () => r()));
    const modelPort = (model.address() as net.AddressInfo).port;
    const venvDir = fs.mkdtempSync(path.join(os.tmpdir(), "lw-fakevenv-"));
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "lw-fake-work-"));
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "lw-fake-home-"));
    try {
      fs.mkdirSync(path.join(venvDir, "bin"));
      for (const n of ["python", "python3", "python3.12"]) fs.symlinkSync("/usr/bin/python3", path.join(venvDir, "bin", n));
      // a stand-in for Aider: prints what it was given and asks the model one question at the address it was given
      fs.writeFileSync(path.join(venvDir, "bin", "aider"), `#!/bin/sh
echo "ARGS $@"
echo "BASE=$OLLAMA_API_BASE ANALYTICS=$AIDER_ANALYTICS UPDATE=$AIDER_CHECK_UPDATE"
echo "SECRETS=$(env | grep -ciE 'key|token|secret')"
echo "TASK=$(cat "$HOME/task.txt")"
echo "SETTINGS=$(grep -c num_ctx "$HOME/model-settings.yml")"
/usr/bin/python3 -c "import os,urllib.request; print('ANSWER', urllib.request.urlopen(urllib.request.Request(os.environ['OLLAMA_API_BASE'] + '/api/chat', data=b'{}', method='POST'), timeout=5).read().decode())"
`, { mode: 0o755 });
      const cfg = { ...LOCAL_WORKER_DEFAULTS, apiBase: `http://127.0.0.2:${modelPort}` }; // the configured address is not the in-box one, so pointing Aider straight at it cannot work
      const r = await aiderAgentRunner(cfg, { venvDir })({ workdir: work, homeDir: home, task: "make f return 2", timeoutMs: 30_000 });
      assert.equal(r.exitCode, 0, r.tail);
      assert.match(r.tail, new RegExp(`BASE=http://127\\.0\\.0\\.1:${modelPort} ANALYTICS=false UPDATE=false`), r.tail);
      assert.match(r.tail, /SECRETS=0/, r.tail);
      assert.match(r.tail, /TASK=make f return 2/, r.tail);
      assert.match(r.tail, /SETTINGS=1/, r.tail);
      assert.match(r.tail, /--yes-always/, r.tail);
      assert.match(r.tail, /ANSWER model says hi/, r.tail);
      assert.deepEqual(seen, ["POST /api/chat"], "the question reached the model through the relay");
    } finally {
      model.close();
      for (const d of [venvDir, work, home]) fs.rmSync(d, { recursive: true, force: true });
    }
  });
  it("the command line refuses a misspelt --agent with exit 2 instead of quietly using the settings file", () => {
    const script = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../scripts/rick-local-worker-run.mts");
    const tsx = path.resolve(path.dirname(script), "../node_modules/tsx/dist/cli.mjs");
    const h = fs.mkdtempSync(path.join(os.tmpdir(), "lw-cli-"));
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    try {
      const r = spawnSync(process.execPath, [tsx, script, "--task-id", "a", "--item", "b", "--title", "c", "--hermes", h, "--agent", "aidr"], { encoding: "utf8", env });
      assert.equal(r.status, 2, r.stdout + r.stderr);
      assert.match(r.stdout, /--agent must be aider or mini-swe-agent/);
    } finally {
      fs.rmSync(h, { recursive: true, force: true });
    }
  });
  it("the command line refuses a job id with odd characters (it names files and branches)", () => {
    const script = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../scripts/rick-local-worker-run.mts");
    const tsx = path.resolve(path.dirname(script), "../node_modules/tsx/dist/cli.mjs");
    const h = fs.mkdtempSync(path.join(os.tmpdir(), "lw-cli-id-"));
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    try {
      const r = spawnSync(process.execPath, [tsx, script, "--task-id", "a", "--item", "b", "--title", "c", "--hermes", h, "--job-id", "../x; rm"], { encoding: "utf8", env });
      assert.equal(r.status, 2, r.stdout + r.stderr);
      assert.match(r.stdout, /--job-id may only hold/);
    } finally {
      fs.rmSync(h, { recursive: true, force: true });
    }
  });
  it("Aider's own Python starts inside the box (the venv's link chain through the hidden home folder works)", { skip: !bwrapAvailable() || !haveAider }, async () => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "lw-aider-work-"));
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "lw-aider-home-"));
    try {
      const r = await runInSandbox({ workdir: work, homeDir: home, venvDir: venv, unshareNet: true, env: { PATH: `${venv}/bin:/usr/bin:/bin`, HOME: home }, argv: [path.join(venv, "bin", "aider"), "--version"], timeoutMs: 60_000 });
      assert.match(r.out, /aider \d+\.\d+/, r.out);
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
});
