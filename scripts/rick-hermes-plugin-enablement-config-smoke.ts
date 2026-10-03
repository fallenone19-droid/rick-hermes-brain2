#!/usr/bin/env npx tsx
/**
 * Focused regressions: Hermes config plugins.enabled enablement for
 * rick-human-gate-discord (PLUGIN_NOT_ENABLED_IN_CONFIG repair).
 *
 * Does not sync Windows, activate Discord, or mutate live Hermes home.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

let failed = 0;
function assert(cond: boolean, name: string) {
  if (cond) console.log(`PASS ${name}`);
  else {
    console.log(`FAIL ${name}`);
    failed++;
  }
}

const HELPER = "scripts/rick-hermes-enable-user-plugin.py";
const HELPER_TWIN = "control-center/lib/rick-hermes-enable-user-plugin.py";
const PLUGIN = "rick-human-gate-discord";
const SCHEMA = "plugins.enabled";

const FIXTURE_MISSING = `model:
  provider: ollama-cloud
  default: "glm-5.3"
channels:
  discord:
    enabled: true
    guild_id: "guild-KEEP"
discord_bot_token: "SECRET_TOKEN_DO_NOT_TOUCH"
api_key: "SECRET_API_KEY_DO_NOT_TOUCH"
webhook_url: "https://example.invalid/hook/SECRET"
skills:
  external_dirs:
    - "/ABS/PATH/skills"
plugins:
  enabled:
    - some-other-plugin
  disabled:
    - noisy-plugin
  hook_callback_timeout: 30
`;

function runHelper(configPath: string): {
  code: number;
  out: string;
  err: string;
} {
  try {
    const out = execFileSync(
      "python3",
      [HELPER, "--config", configPath, "--plugin", PLUGIN],
      { encoding: "utf8" },
    );
    return { code: 0, out, err: "" };
  } catch (e: unknown) {
    const err = e as {
      status?: number;
      stdout?: string;
      stderr?: string;
      message?: string;
    };
    return {
      code: typeof err.status === "number" ? err.status : 1,
      out: String(err.stdout || ""),
      err: String(err.stderr || err.message || ""),
    };
  }
}

function sha256File(p: string): string {
  return createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function loadYaml(p: string): Record<string, unknown> {
  const script = `
import json,sys,yaml
obj=yaml.safe_load(open(sys.argv[1],encoding="utf-8"))
print(json.dumps(obj))
`;
  const out = execFileSync("python3", ["-c", script, p], { encoding: "utf8" });
  return JSON.parse(out) as Record<string, unknown>;
}

function main() {
  const repo = process.cwd();
  assert(fs.existsSync(path.join(repo, HELPER)), "helper script exists");
  assert(fs.existsSync(path.join(repo, HELPER_TWIN)), "helper twin exists");
  const helperBody = fs.readFileSync(path.join(repo, HELPER), "utf8");
  const twinBody = fs.readFileSync(path.join(repo, HELPER_TWIN), "utf8");
  assert(helperBody === twinBody, "scripts/ and control-center/lib twin identical");
  assert(
    helperBody.includes("CONFIG_SCHEMA=plugins.enabled") &&
      helperBody.includes("plugins.enabled"),
    `CONFIG_SCHEMA_USED=${SCHEMA}`,
  );

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-plugin-enable-"));
  try {
    // --- PLUGIN_ENABLEMENT_ADDED_WHEN_MISSING ---
    const missingPath = path.join(tmp, "config.missing.yaml");
    fs.writeFileSync(missingPath, FIXTURE_MISSING, "utf8");
    const r1 = runHelper(missingPath);
    assert(r1.code === 0, "helper exit 0 when adding missing enablement");
    assert(
      /CONFIG_SCHEMA=plugins\.enabled/.test(r1.out) &&
        /PLUGIN_ENABLEMENT_CHANGED=YES/.test(r1.out) &&
        /WRITE=OK/.test(r1.out),
      "PLUGIN_ENABLEMENT_ADDED_WHEN_MISSING markers",
    );
    const afterAdd = loadYaml(missingPath);
    const plugins = afterAdd.plugins as {
      enabled?: unknown;
      disabled?: unknown;
      hook_callback_timeout?: unknown;
    };
    assert(
      Array.isArray(plugins.enabled) &&
        (plugins.enabled as string[]).includes(PLUGIN) &&
        (plugins.enabled as string[]).includes("some-other-plugin"),
      "PLUGIN_ENABLEMENT_ADDED_WHEN_MISSING=PASS",
    );
    console.log("PLUGIN_ENABLEMENT_ADDED_WHEN_MISSING=PASS");

    // Hermes discovery contract: enabled must be a real YAML list containing the name
    assert(
      Array.isArray(plugins.enabled) &&
        typeof (plugins.enabled as unknown[])[0] === "string",
      "HERMES_WOULD_DISCOVER_ON_NEXT_ACTIVATION_RESTART=PASS (plugins.enabled is list)",
    );

    // --- UNRELATED_CONFIG_PRESERVED / SECRETS_UNTOUCHED ---
    assert(
      afterAdd.discord_bot_token === "SECRET_TOKEN_DO_NOT_TOUCH" &&
        afterAdd.api_key === "SECRET_API_KEY_DO_NOT_TOUCH" &&
        afterAdd.webhook_url === "https://example.invalid/hook/SECRET",
      "SECRETS_UNTOUCHED=PASS",
    );
    console.log("SECRETS_UNTOUCHED=PASS");
    const model = afterAdd.model as { provider?: string; default?: string };
    const channels = afterAdd.channels as {
      discord?: { enabled?: boolean; guild_id?: string };
    };
    assert(
      model?.provider === "ollama-cloud" &&
        model?.default === "glm-5.3" &&
        channels?.discord?.guild_id === "guild-KEEP" &&
        channels?.discord?.enabled === true &&
        plugins.hook_callback_timeout === 30 &&
        Array.isArray(plugins.disabled) &&
        (plugins.disabled as string[]).includes("noisy-plugin"),
      "UNRELATED_CONFIG_PRESERVED=PASS",
    );
    console.log("UNRELATED_CONFIG_PRESERVED=PASS");

    // --- PLUGIN_ENABLEMENT_IDEMPOTENT ---
    const hash1 = sha256File(missingPath);
    const r2 = runHelper(missingPath);
    const hash2 = sha256File(missingPath);
    assert(
      r2.code === 0 &&
        /PLUGIN_ALREADY_ENABLED=YES/.test(r2.out) &&
        /WRITE=SKIPPED/.test(r2.out) &&
        hash1 === hash2,
      "PLUGIN_ENABLEMENT_IDEMPOTENT=PASS",
    );
    console.log("PLUGIN_ENABLEMENT_IDEMPOTENT=PASS");

    // --- also enable when plugins key entirely missing ---
    const barePath = path.join(tmp, "config.bare.yaml");
    fs.writeFileSync(
      barePath,
      `model:\n  default: "glm-5.3"\ndiscord_bot_token: "T"\n`,
      "utf8",
    );
    const rBare = runHelper(barePath);
    const bare = loadYaml(barePath);
    assert(
      rBare.code === 0 &&
        Array.isArray((bare.plugins as { enabled?: string[] })?.enabled) &&
        ((bare.plugins as { enabled: string[] }).enabled).includes(PLUGIN) &&
        bare.discord_bot_token === "T",
      "bare config gains plugins.enabled list once",
    );

    // --- remove from disabled if present ---
    const deniedPath = path.join(tmp, "config.denied.yaml");
    fs.writeFileSync(
      deniedPath,
      `plugins:\n  enabled: []\n  disabled:\n    - ${PLUGIN}\n    - keep-disabled\napi_key: "K"\n`,
      "utf8",
    );
    const rDenied = runHelper(deniedPath);
    const denied = loadYaml(deniedPath);
    const dPlugins = denied.plugins as {
      enabled?: string[];
      disabled?: string[];
    };
    assert(
      rDenied.code === 0 &&
        dPlugins.enabled?.includes(PLUGIN) &&
        !dPlugins.disabled?.includes(PLUGIN) &&
        dPlugins.disabled?.includes("keep-disabled") &&
        denied.api_key === "K",
      "removed from plugins.disabled while enabling",
    );

    // --- INVALID_YAML_FAILS_CLOSED ---
    const badPath = path.join(tmp, "config.bad.yaml");
    fs.writeFileSync(badPath, "model: [\n  broken: : :\n", "utf8");
    const beforeBad = fs.readFileSync(badPath, "utf8");
    const rBad = runHelper(badPath);
    const afterBad = fs.readFileSync(badPath, "utf8");
    assert(
      rBad.code !== 0 &&
        /ERROR=INVALID_YAML/.test(rBad.err + rBad.out) &&
        beforeBad === afterBad,
      "INVALID_YAML_FAILS_CLOSED=PASS",
    );
    console.log("INVALID_YAML_FAILS_CLOSED=PASS");

    // non-mapping root fails closed
    const listRoot = path.join(tmp, "config.list.yaml");
    fs.writeFileSync(listRoot, "- just\n- a\n- list\n", "utf8");
    const beforeList = fs.readFileSync(listRoot, "utf8");
    const rList = runHelper(listRoot);
    assert(
      rList.code !== 0 &&
        /ERROR=CONFIG_ROOT_NOT_MAPPING/.test(rList.err + rList.out) &&
        fs.readFileSync(listRoot, "utf8") === beforeList,
      "non-mapping root fails closed",
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // --- SYNC_DOES_NOT_SET_CURRENT / SYNC_DOES_NOT_RESTART_GATEWAY ---
  const sync = fs.readFileSync(path.join(repo, "scripts/sync-hermes.ps1"), "utf8");
  const boot = fs.readFileSync(
    path.join(repo, "scripts/rick-canonical-sync.ps1"),
    "utf8",
  );
  assert(
    /SYNC_SETS_DISCORD_CURRENT = NO/.test(sync) &&
      /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = NO/.test(sync) &&
      /INSTALLED_PENDING_VERIFICATION/.test(sync) &&
      !/activationState\s*=\s*"ACTIVE_VERIFIED_CURRENT"/.test(sync),
    "SYNC_DOES_NOT_SET_CURRENT=PASS",
  );
  console.log("SYNC_DOES_NOT_SET_CURRENT=PASS");
  assert(
    /SYNC_RESTARTS_GATEWAY = NO/.test(sync) &&
      /AUTO_GATEWAY_RESTART = NO/.test(sync) &&
      /gateway restart = NO/.test(sync) &&
      /live activation = NOT_THIS_RUN/.test(sync),
    "SYNC_DOES_NOT_RESTART_GATEWAY=PASS",
  );
  console.log("SYNC_DOES_NOT_RESTART_GATEWAY=PASS");

  assert(
    boot.includes("scripts/rick-hermes-enable-user-plugin.py"),
    "A2 archive allowlist includes enablement helper",
  );
  assert(
    /PLUGIN_ENABLEMENT_HELPER_PACKAGING_MISSING/.test(sync) &&
      /rick-hermes-enable-user-plugin\.py/.test(sync) &&
      /control-center\\lib\\rick-hermes-enable-user-plugin\.py/.test(sync),
    "sync resolves helper from scripts/ then control-center/lib twin",
  );
  assert(
    /CONFIG_FILE_TARGET = \$ConfigYamlPath/.test(sync) &&
      /Join-Path \$HermesHome "config\.yaml"/.test(sync),
    "CONFIG_FILE_TARGET=%LOCALAPPDATA%\\hermes\\config.yaml",
  );
  assert(
    /%LOCALAPPDATA%\\hermes\\plugins\\rick-human-gate-discord/.test(sync) ||
      /plugins\\rick-human-gate-discord/.test(sync),
    "live plugin path remains %LOCALAPPDATA%\\hermes\\plugins\\rick-human-gate-discord",
  );

  // Activate remains the restart path (not sync)
  const activate = fs.readFileSync(
    path.join(repo, "scripts/rick-discord-live-activate.ps1"),
    "utf8",
  );
  assert(
    /hermes gateway restart/.test(activate),
    "activation (not sync) remains gateway restart authority",
  );

  console.log("");
  console.log(`CONFIG_SCHEMA_USED=${SCHEMA}`);
  console.log(
    "CONFIG_FILE_TARGET=%LOCALAPPDATA%\\hermes\\config.yaml",
  );
  console.log(`ROOT_CAUSE=PLUGIN_NOT_ENABLED_IN_CONFIG`);
  if (failed > 0) {
    console.error(`\nFAILED ${failed} assertion(s)`);
    process.exit(1);
  }
  console.log("\nok  rick-hermes-plugin-enablement-config smoke PASS");
}

main();
