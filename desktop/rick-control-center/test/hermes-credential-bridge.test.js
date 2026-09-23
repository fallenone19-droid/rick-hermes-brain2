/**
 * Hermes credential bridge — focused security + inheritance tests.
 * Secrets used here are synthetic fixtures only (never real keys).
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  CREDENTIAL_VAR,
  WSLENV_ENTRY,
  resolveHermesEnvPath,
  parseOllamaApiKeyFromEnvText,
  readHermesOllamaCredential,
  credentialBridgeDiagnostics,
  mergeWslEnv,
  wslEnvEntriesPreserved,
  buildWslBackendChildEnv,
  commandTextContainsSecret,
} = require("../src/hermes-credential-bridge");
const {
  buildBackendStartCommand,
  buildBackendLaunchPlan,
} = require("../src/node-runtime");

const FIXTURE_SECRET = "test-ollama-key-NOT-REAL-abc123XYZ";

function writeTempHermesEnv(contents) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hermes-bridge-"));
  const envPath = path.join(dir, ".env");
  fs.writeFileSync(envPath, contents, "utf8");
  return { dir, envPath };
}

describe("hermes credential bridge — parse", () => {
  it("PRESENT for unquoted OLLAMA_API_KEY", () => {
    const r = parseOllamaApiKeyFromEnvText(`FOO=1\nOLLAMA_API_KEY=${FIXTURE_SECRET}\n`);
    assert.equal(r.state, "PRESENT");
    assert.equal(r.key, FIXTURE_SECRET);
  });

  it("PRESENT for double-quoted key", () => {
    const r = parseOllamaApiKeyFromEnvText(`OLLAMA_API_KEY="${FIXTURE_SECRET}"\n`);
    assert.equal(r.state, "PRESENT");
    assert.equal(r.key, FIXTURE_SECRET);
  });

  it("PRESENT for single-quoted key", () => {
    const r = parseOllamaApiKeyFromEnvText(`OLLAMA_API_KEY='${FIXTURE_SECRET}'\n`);
    assert.equal(r.state, "PRESENT");
    assert.equal(r.key, FIXTURE_SECRET);
  });

  it("MISSING for empty OLLAMA_API_KEY", () => {
    assert.equal(parseOllamaApiKeyFromEnvText("OLLAMA_API_KEY=\n").state, "MISSING");
    assert.equal(parseOllamaApiKeyFromEnvText('OLLAMA_API_KEY=""\n').state, "MISSING");
    assert.equal(parseOllamaApiKeyFromEnvText("OLLAMA_API_KEY=''\n").state, "MISSING");
  });

  it("MISSING when file has no OLLAMA_API_KEY line", () => {
    const r = parseOllamaApiKeyFromEnvText("OLLAMA_BASE_URL=https://ollama.com/v1\n");
    assert.equal(r.state, "MISSING");
    assert.equal(r.key, null);
  });
});

describe("hermes credential bridge — filesystem", () => {
  it("PRESENT when Hermes .env contains key", () => {
    const { envPath, dir } = writeTempHermesEnv(`OLLAMA_API_KEY=${FIXTURE_SECRET}\n`);
    try {
      const r = readHermesOllamaCredential({ hermesEnvPath: envPath });
      assert.equal(r.state, "PRESENT");
      assert.equal(r.key, FIXTURE_SECRET);
      const diag = credentialBridgeDiagnostics(r);
      assert.equal(diag.hermesCredentialState, "PRESENT");
      assert.equal(JSON.stringify(diag).includes(FIXTURE_SECRET), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("FILE_MISSING when Hermes .env absent", () => {
    const missing = path.join(os.tmpdir(), `hermes-missing-${Date.now()}`, ".env");
    const r = readHermesOllamaCredential({ hermesEnvPath: missing });
    assert.equal(r.state, "FILE_MISSING");
    assert.equal(r.key, null);
  });

  it("MISSING when Hermes .env lacks OLLAMA_API_KEY", () => {
    const { envPath, dir } = writeTempHermesEnv("OLLAMA_BASE_URL=https://ollama.com/v1\n");
    try {
      const r = readHermesOllamaCredential({ hermesEnvPath: envPath });
      assert.equal(r.state, "MISSING");
      assert.equal(r.key, null);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("resolves %LOCALAPPDATA%\\hermes\\.env path shape", () => {
    const p = resolveHermesEnvPath({ localAppData: String.raw`C:\Users\falle\AppData\Local` });
    assert.equal(
      p.replace(/\\/g, "/").toLowerCase().endsWith("hermes/.env"),
      true,
    );
  });
});

describe("hermes credential bridge — WSLENV + child env", () => {
  it("preserves existing WSLENV entries and appends OLLAMA_API_KEY/u", () => {
    const prior = "PATH/l:SOME_OTHER/u";
    const merged = mergeWslEnv(prior);
    assert.equal(wslEnvEntriesPreserved(prior, merged), true);
    assert.match(merged, /PATH\/l/);
    assert.match(merged, /SOME_OTHER\/u/);
    assert.match(merged, new RegExp(WSLENV_ENTRY.replace("/", "\\/")));
  });

  it("adds OLLAMA_API_KEY to WSL child env when PRESENT", () => {
    const { envPath, dir } = writeTempHermesEnv(`OLLAMA_API_KEY=${FIXTURE_SECRET}\n`);
    try {
      const child = buildWslBackendChildEnv({
        hermesEnvPath: envPath,
        baseEnv: { PATH: "/usr/bin", WSLENV: "PATH/l", HOME: "/home/test" },
      });
      assert.equal(child.credentialState, "PRESENT");
      assert.equal(child.ollamaInherited, true);
      assert.equal(child.wslEnvPreserved, true);
      assert.equal(child.env[CREDENTIAL_VAR], FIXTURE_SECRET);
      assert.match(child.env.WSLENV, /PATH\/l/);
      assert.match(child.env.WSLENV, new RegExp(WSLENV_ENTRY.replace("/", "\\/")));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does NOT add OLLAMA_API_KEY when absent", () => {
    const { envPath, dir } = writeTempHermesEnv("FOO=bar\n");
    try {
      const child = buildWslBackendChildEnv({
        hermesEnvPath: envPath,
        baseEnv: { PATH: "/usr/bin", WSLENV: "PATH/l" },
      });
      assert.equal(child.credentialState, "MISSING");
      assert.equal(child.ollamaInherited, false);
      assert.equal(child.env[CREDENTIAL_VAR], undefined);
      assert.equal(child.env.WSLENV, "PATH/l");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does NOT add OLLAMA_API_KEY when FILE_MISSING", () => {
    const child = buildWslBackendChildEnv({
      hermesEnvPath: path.join(os.tmpdir(), `no-hermes-${Date.now()}`, ".env"),
      baseEnv: { PATH: "/bin" },
    });
    assert.equal(child.credentialState, "FILE_MISSING");
    assert.equal(child.ollamaInherited, false);
    assert.equal(child.env[CREDENTIAL_VAR], undefined);
  });
});

describe("hermes credential bridge — launch plan secrecy", () => {
  it("secret does NOT appear in generated WSL/bash command", () => {
    const { envPath, dir } = writeTempHermesEnv(`OLLAMA_API_KEY=${FIXTURE_SECRET}\n`);
    try {
      const plan = buildBackendLaunchPlan("Ubuntu", {
        hermesEnvPath: envPath,
        baseEnv: { PATH: "/usr/bin", WSLENV: "EXISTING/u" },
      });
      const argvText = [plan.exe, ...plan.args].join(" ");
      assert.equal(commandTextContainsSecret(argvText, FIXTURE_SECRET), false);
      assert.equal(argvText.includes(FIXTURE_SECRET), false);
      assert.doesNotMatch(argvText, /OLLAMA_API_KEY=/);
      assert.equal(plan.ollamaInherited, true);
      assert.equal(plan.env[CREDENTIAL_VAR], FIXTURE_SECRET);
      assert.match(plan.mergedWslEnv, /EXISTING\/u/);
      assert.equal(plan.wslEnvPreserved, true);
      // bash -lc still only exports non-secret HOST/PORT/etc.
      const start = buildBackendStartCommand("Ubuntu");
      assert.equal(start.args.join(" ").includes(FIXTURE_SECRET), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("secret does NOT appear in diagnostics / log-safe strings", () => {
    const { envPath, dir } = writeTempHermesEnv(`OLLAMA_API_KEY=${FIXTURE_SECRET}\n`);
    try {
      const plan = buildBackendLaunchPlan("Ubuntu", {
        hermesEnvPath: envPath,
        baseEnv: { PATH: "/usr/bin" },
      });
      const diagJson = JSON.stringify(plan.diagnostics);
      assert.equal(diagJson.includes(FIXTURE_SECRET), false);
      assert.equal(plan.diagnostics.hermesCredentialState, "PRESENT");
      assert.equal("key" in plan.diagnostics, false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not write secret into control-center/.env (no persistence helper)", () => {
    const bridgeSrc = fs.readFileSync(
      path.join(__dirname, "../src/hermes-credential-bridge.js"),
      "utf8",
    );
    const launchSrc = fs.readFileSync(
      path.join(__dirname, "../src/node-runtime.js"),
      "utf8",
    );
    const mainSrc = fs.readFileSync(path.join(__dirname, "../src/main.js"), "utf8");
    for (const src of [bridgeSrc, launchSrc, mainSrc]) {
      assert.doesNotMatch(src, /writeFileSync\([^)]*\.env/);
      assert.doesNotMatch(src, /control-center\/\.env['"]\s*,/);
    }
  });
});
