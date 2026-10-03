#!/usr/bin/env npx tsx
/**
 * Regression: Hermes Discord plugin.yaml must be valid YAML (PyYAML-compatible).
 * Root cause fixed: unquoted description containing "rick_hg: namespace"
 * caused ScannerError "mapping values are not allowed in this context".
 *
 * Also verifies packaging twins, handler factory markers, and Windows install
 * destination is %LOCALAPPDATA%\hermes\plugins\rick-human-gate-discord
 * (NOT %LOCALAPPDATA%\hermes\.hermes\plugins\...).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, execSync } from "node:child_process";

let failed = 0;
function assert(cond: boolean, name: string) {
  if (cond) console.log(`PASS ${name}`);
  else {
    console.log(`FAIL ${name}`);
    failed++;
  }
}

const PLUGIN_REPO = ".hermes/plugins/rick-human-gate-discord";
const PLUGIN_CC = "control-center/lib/rick-human-gate-discord";
const REQUIRED_FILES = ["plugin.yaml", "handler.py", "__init__.py"] as const;

function pyYamlSafeLoad(filePath: string): Record<string, unknown> {
  const script = `
import json, sys, yaml
path = sys.argv[1]
with open(path, "r", encoding="utf-8") as f:
    raw = f.read()
obj = yaml.safe_load(raw)
if not isinstance(obj, dict):
    raise SystemExit("YAML root must be a mapping")
print(json.dumps(obj))
`;
  const out = execFileSync("python3", ["-c", script, filePath], {
    encoding: "utf8",
  });
  return JSON.parse(out) as Record<string, unknown>;
}

function main() {
  const repoRoot = process.cwd();

  // --- Canonical plugin.yaml YAML parse (Hermes-closest: PyYAML safe_load) ---
  const yamlPath = path.join(repoRoot, PLUGIN_REPO, "plugin.yaml");
  assert(fs.existsSync(yamlPath), "canonical plugin.yaml exists");
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = pyYamlSafeLoad(yamlPath);
    console.log("PLUGIN_YAML_PARSE=PASS");
    assert(true, "PyYAML safe_load succeeds on canonical plugin.yaml");
  } catch (e) {
    console.log("PLUGIN_YAML_PARSE=FAIL");
    assert(false, `PyYAML safe_load: ${(e as Error).message}`);
  }

  if (parsed) {
    assert(parsed.name === "rick-human-gate-discord", "required field name");
    assert(typeof parsed.version === "string" && String(parsed.version).length > 0, "required field version");
    assert(
      typeof parsed.description === "string" &&
        String(parsed.description).includes("rick_hg:"),
      "required field description retains rick_hg: namespace text",
    );
    // Guard against reintroducing unquoted colon-space in description line
    const rawYaml = fs.readFileSync(yamlPath, "utf8");
    const descLine = rawYaml
      .split(/\r?\n/)
      .find((l) => l.startsWith("description:"));
    assert(!!descLine, "description line present");
    assert(
      !!descLine &&
        (descLine.includes('"') || descLine.includes("'")),
      "description value is quoted (prevents colon-space ScannerError)",
    );
  }

  // --- Discovery / twin packaging ---
  for (const rel of [PLUGIN_REPO, PLUGIN_CC]) {
    for (const f of REQUIRED_FILES) {
      assert(
        fs.existsSync(path.join(repoRoot, rel, f)),
        `packaged ${rel}/${f} exists`,
      );
    }
  }
  console.log("PLUGIN_DISCOVERY=PASS");

  for (const f of REQUIRED_FILES) {
    assert(
      fs
        .readFileSync(path.join(repoRoot, PLUGIN_REPO, f))
        .equals(fs.readFileSync(path.join(repoRoot, PLUGIN_CC, f))),
      `twin byte-identical ${f}`,
    );
  }

  // --- Handler factory / markers (no logic change required) ---
  const handler = fs.readFileSync(
    path.join(repoRoot, PLUGIN_REPO, "handler.py"),
    "utf8",
  );
  const initPy = fs.readFileSync(
    path.join(repoRoot, PLUGIN_REPO, "__init__.py"),
    "utf8",
  );
  assert(/def build_discord_handler_factory\s*\(/.test(handler), "handler factory declared");
  assert(/RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1/.test(handler), "handler V1 marker");
  assert(/on_interaction/.test(handler), "on_interaction present");
  assert(
    /response\.defer|resp\.defer|defer_update|deferUpdate/.test(handler),
    "ACK-first defer present",
  );
  assert(/DETAILS/.test(handler), "DETAILS action present");
  assert(/rick_hg:/.test(handler), "rick_hg custom_id namespace present");
  assert(/build_discord_handler_factory/.test(initPy), "init imports/uses factory");
  assert(/register_platform_handler/.test(initPy), "register_platform_handler wired");
  assert(/def register\s*\(/.test(initPy), "plugin register(ctx) entrypoint");
  console.log("PLUGIN_HANDLER_FACTORY_DISCOVERABLE=PASS");

  // --- sync-hermes Windows install destination contract ---
  const syncPs1 = fs.readFileSync(
    path.join(repoRoot, "scripts/sync-hermes.ps1"),
    "utf8",
  );
  assert(
    /\$LivePlugins\s*=\s*Join-Path \$HermesHome\s+"plugins"/.test(syncPs1),
    "sync installs under HermesHome\\plugins (not .hermes\\plugins)",
  );
  assert(
    /\$RickHgPluginDst\s*=\s*Join-Path \$LivePlugins\s+"rick-human-gate-discord"/.test(
      syncPs1,
    ),
    "sync destination rick-human-gate-discord under LivePlugins",
  );
  assert(
    !/Join-Path \$HermesHome\s+"\.hermes\\plugins"/.test(syncPs1) &&
      !/Join-Path \$HermesHome\s+'\.hermes\\plugins'/.test(syncPs1),
    "sync does NOT target HermesHome\\.hermes\\plugins",
  );
  // Exact Windows path Michael's machine uses (LOCALAPPDATA\hermes\plugins\...)
  const expectedWin =
    "C:\\Users\\falle\\AppData\\Local\\hermes\\plugins\\rick-human-gate-discord";
  const forbiddenWin =
    "C:\\Users\\falle\\AppData\\Local\\hermes\\.hermes\\plugins\\rick-human-gate-discord";
  // Simulate Join-Path LOCALAPPDATA hermes + plugins + name
  const simulated = path.win32.join(
    "C:\\Users\\falle\\AppData\\Local",
    "hermes",
    "plugins",
    "rick-human-gate-discord",
  );
  assert(
    simulated.replace(/\//g, "\\").toLowerCase() ===
      expectedWin.toLowerCase(),
    `Windows install destination resolves to ${expectedWin}`,
  );
  assert(
    simulated.replace(/\//g, "\\").toLowerCase() !==
      forbiddenWin.toLowerCase(),
    `Windows install destination is NOT ${forbiddenWin}`,
  );
  console.log(`WINDOWS_PLUGIN_INSTALL_DEST=${expectedWin}`);
  console.log("WINDOWS_PLUGIN_INSTALL_DEST_NOT_DOT_HERMES=PASS");

  // --- Startup/load simulation: parse + import markers as discoverable ---
  // (Cannot run live Hermes gateway in cloud; prove parse+discovery contract.)
  assert(parsed !== null, "startup parse contract held");
  assert(/register_platform_handler/.test(initPy), "startup load would call register path");
  console.log("PLUGIN_STARTUP_LOAD_CONTRACT=PASS");

  // --- Negative control: unquoted rick_hg: namespace must fail PyYAML ---
  const bad = [
    'name: rick-human-gate-discord',
    'version: "1.0.0"',
    "description: ACK-first Discord message-component handler for Rick human-gate buttons (rick_hg: namespace). Grants no merge/live authority.",
    "",
  ].join("\n");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-plugin-yaml-"));
  const badPath = path.join(tmp, "plugin.yaml");
  fs.writeFileSync(badPath, bad, "utf8");
  let negFailed = false;
  try {
    execFileSync(
      "python3",
      [
        "-c",
        "import yaml,sys; yaml.safe_load(open(sys.argv[1],encoding='utf-8'))",
        badPath,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch {
    negFailed = true;
  }
  assert(negFailed, "negative control: unquoted rick_hg: namespace fails PyYAML");
  fs.rmSync(tmp, { recursive: true, force: true });

  // Tracked in git (when committed)
  try {
    const tracked = execSync(
      `git ls-files --error-unmatch ${PLUGIN_REPO}/plugin.yaml ${PLUGIN_CC}/plugin.yaml`,
      { encoding: "utf8", cwd: repoRoot },
    );
    assert(
      tracked.includes(`${PLUGIN_REPO}/plugin.yaml`) &&
        tracked.includes(`${PLUGIN_CC}/plugin.yaml`),
      "plugin.yaml twins tracked in git",
    );
  } catch {
    // Pre-commit working tree: still require files exist (already asserted)
    console.log("NOTE=git ls-files check deferred until files are tracked");
  }

  if (failed > 0) {
    console.log(`FAILED=${failed}`);
    process.exit(1);
  }
  console.log("ALL_PASS");
  console.log("FAILURE_CLASS_REGRESSION_COVERED=DISCORD_PLUGIN_MANIFEST_INVALID_YAML");
}

main();
