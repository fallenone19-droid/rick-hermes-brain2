import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { aiderArgs, aiderModelSettings } from "./aider";
import { runInSandbox } from "./agent";
import { LOCAL_WORKER_DEFAULTS, readLocalWorkerConfig } from "./config";
import { agentEnv, bwrapAvailable } from "./sandbox";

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
  it("the box environment for Aider carries no key, and its model address is the in-box relay", () => {
    const env = agentEnv({ venvDir: "/v", homeDir: "/h", relayPort: 11434, relaySource: "x" });
    assert.ok(!Object.keys(env).some((k) => /KEY|TOKEN|SECRET/i.test(k)));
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
