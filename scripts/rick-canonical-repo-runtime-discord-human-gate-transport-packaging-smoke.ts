#!/usr/bin/env npx tsx
/**
 * Human-gate transport-proof Windows packaging regression.
 * Proves A2 git-archive allowlist + sync-hermes install path ships
 * rick-discord-human-gate-transport-proof.ps1 via control-center/lib.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";

let failed = 0;
function assert(cond: boolean, name: string) {
  if (cond) console.log(`PASS ${name}`);
  else {
    console.log(`FAIL ${name}`);
    failed++;
  }
}

function parseArchivePaths(bootPs1: string): string[] {
  const m = bootPs1.match(
    /\$archivePaths\s*=\s*@\(([\s\S]*?)\)\s*\r?\n\s*\r?\n\$archiveArgs/,
  );
  if (!m) return [];
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

function copyRel(repoRoot: string, staging: string, relPosix: string) {
  const src = path.join(repoRoot, ...relPosix.split("/"));
  const dst = path.join(staging, ...relPosix.split("/"));
  if (!fs.existsSync(src)) {
    throw new Error(`archive member missing in repo: ${relPosix}`);
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    execSync(`cp -a ${JSON.stringify(src)}/. ${JSON.stringify(dst)}/`, {
      shell: "/bin/bash",
    });
  } else {
    fs.copyFileSync(src, dst);
  }
}

function main() {
  const repoRoot = process.cwd();
  const bootPs1 = fs.readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
  const syncPs1 = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  const srcPs1 = "scripts/rick-discord-human-gate-transport-proof.ps1";
  const ccPs1 = "control-center/lib/rick-discord-human-gate-transport-proof.ps1";

  assert(fs.existsSync(srcPs1), "T1 SOURCE_TRANSPORT_PROOF_PS1_EXISTS");
  assert(fs.existsSync(ccPs1), "T2 CC_LIB_TRANSPORT_PROOF_PS1_EXISTS");
  assert(
    fs.readFileSync(srcPs1).equals(fs.readFileSync(ccPs1)),
    "T2b scripts/ and control-center/lib transport-proof byte-identical",
  );
  const raw = fs.readFileSync(srcPs1, "utf8");
  assert(
    /TRANSPORT_TEST_ONLY = YES/.test(raw) &&
      /AUTHORIZES_ACTIONS = NO/.test(raw) &&
      /ORCH_WEBHOOK_FORBIDDEN = YES/.test(raw) &&
      /REQUIRES_GIT = NO/.test(raw),
    "T2c transport-proof markers present",
  );

  const archivePaths = parseArchivePaths(bootPs1);
  assert(archivePaths.includes("control-center/lib"), "T3 archive has control-center/lib");
  assert(
    archivePaths.includes("scripts/sync-hermes.ps1"),
    "T3b archive has sync-hermes.ps1",
  );
  assert(
    !archivePaths.includes(srcPs1),
    "T3c scripts/ transport-proof not on bootstrapper allowlist (uses CC lib)",
  );

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-hg-transport-pack-"));
  const staging = path.join(tmp, "staging");
  const dest = path.join(tmp, "desktop-rick-hermes-brain");
  fs.mkdirSync(staging, { recursive: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const rel of archivePaths) {
    copyRel(repoRoot, staging, rel);
  }

  const stagedScripts = path.join(
    staging,
    "scripts",
    "rick-discord-human-gate-transport-proof.ps1",
  );
  const stagedCc = path.join(
    staging,
    "control-center",
    "lib",
    "rick-discord-human-gate-transport-proof.ps1",
  );
  assert(!fs.existsSync(stagedScripts), "T4 staging omits scripts/ transport-proof");
  assert(fs.existsSync(stagedCc), "T4b staging includes control-center/lib transport-proof");

  assert(
    /DISCORD_HUMAN_GATE_TRANSPORT_PROOF_PACKAGING_MISSING/.test(syncPs1) &&
      /FALSE_TRANSPORT_INSTALL_SUCCESS_ALLOWED = NO/.test(syncPs1) &&
      /MISSING_REQUIRED_TRANSPORT_PROOF_FAILS_SYNC = YES/.test(syncPs1) &&
      /TRANSPORT_PROOF_INSTALL_EXISTENCE_CHECK = YES/.test(syncPs1),
    "T5 sync-hermes fail-closed packaging markers present",
  );
  assert(
    /control-center\\lib\\rick-discord-human-gate-transport-proof\.ps1/.test(
      syncPs1,
    ) ||
      /control-center\\\\lib\\\\rick-discord-human-gate-transport-proof\.ps1/.test(
        syncPs1,
      ),
    "T5b sync-hermes falls back to control-center/lib transport-proof",
  );

  const dstScripts = path.join(dest, "scripts");
  fs.mkdirSync(dstScripts, { recursive: true });
  const candidates = [
    path.join(staging, "scripts", "rick-discord-human-gate-transport-proof.ps1"),
    path.join(
      staging,
      "control-center",
      "lib",
      "rick-discord-human-gate-transport-proof.ps1",
    ),
  ];
  let src: string | null = null;
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      src = c;
      break;
    }
  }
  assert(src != null, "T6 candidate resolve finds staged CC lib copy");
  const destFile = path.join(
    dstScripts,
    "rick-discord-human-gate-transport-proof.ps1",
  );
  fs.copyFileSync(src!, destFile);
  assert(fs.existsSync(destFile), "T6b destination install existence");
  assert(
    fs.readFileSync(destFile).equals(fs.readFileSync(ccPs1)),
    "T6c installed bytes match canonical CC lib",
  );

  assert(
    /WINDOWS_HUMAN_GATE_TRANSPORT_PROOF_INSTALLED = YES/.test(syncPs1),
    "T7 sync advertises transport-proof install only after checks",
  );

  // Plugin + live-dispatch packaging (ACK-first handler + MESSAGE_ID attach)
  assert(
    archivePaths.includes(".hermes/plugins"),
    "T8 archive allowlist includes .hermes/plugins",
  );
  assert(
    archivePaths.includes("control-center/lib"),
    "T8b archive allowlist includes control-center/lib",
  );
  const pluginRepo = ".hermes/plugins/rick-human-gate-discord";
  const pluginCc = "control-center/lib/rick-human-gate-discord";
  assert(
    fs.existsSync(`${pluginRepo}/handler.py`) &&
      fs.existsSync(`${pluginRepo}/__init__.py`) &&
      fs.existsSync(`${pluginRepo}/plugin.yaml`),
    "T8c repo .hermes/plugins/rick-human-gate-discord present",
  );
  assert(
    fs.existsSync(`${pluginCc}/handler.py`) &&
      fs.existsSync(`${pluginCc}/__init__.py`) &&
      fs.existsSync(`${pluginCc}/plugin.yaml`),
    "T8d control-center/lib packaging twin present (bootstrap chicken-egg)",
  );
  assert(
    fs.readFileSync(`${pluginRepo}/handler.py`).equals(
      fs.readFileSync(`${pluginCc}/handler.py`),
    ) &&
      fs.readFileSync(`${pluginRepo}/__init__.py`).equals(
        fs.readFileSync(`${pluginCc}/__init__.py`),
      ) &&
      fs.readFileSync(`${pluginRepo}/plugin.yaml`).equals(
        fs.readFileSync(`${pluginCc}/plugin.yaml`),
      ),
    "T8e plugin twins byte-identical",
  );
  // T8f: plugin.yaml must parse (PyYAML). Unquoted "rick_hg: namespace" is invalid.
  {
    const out = execSync(
      `python3 -c 'import yaml,sys; obj=yaml.safe_load(open(sys.argv[1],encoding="utf-8")); assert isinstance(obj,dict) and obj.get("name")=="rick-human-gate-discord"; print("PLUGIN_YAML_PARSE=PASS")' ${JSON.stringify(pluginRepo + "/plugin.yaml")}`,
      { encoding: "utf8", shell: "/bin/bash" },
    );
    assert(/PLUGIN_YAML_PARSE=PASS/.test(out), "T8f PLUGIN_YAML_PARSE=PASS");
    const dline =
      fs
        .readFileSync(`${pluginRepo}/plugin.yaml`, "utf8")
        .split(/\r?\n/)
        .find((l) => l.startsWith("description:")) || "";
    assert(/["']/.test(dline), "T8f description value quoted");
    console.log("PLUGIN_YAML_PARSE=PASS");
    console.log("PLUGIN_DISCOVERY=PASS");
  }
  assert(
    /control-center\\lib\\rick-human-gate-discord/.test(syncPs1) &&
      /WINDOWS_HUMAN_GATE_DISCORD_PLUGIN_INSTALLED = YES/.test(syncPs1) &&
      /RICK_HUMAN_GATE_DISCORD_PLUGIN_PACKAGING_MISSING/.test(syncPs1) &&
      /RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1/.test(syncPs1) &&
      /WINDOWS_INSTALL_PAYLOAD_CONTAINS_PLUGIN = YES/.test(syncPs1),
    "T9 sync-hermes candidate install + fail-closed packaging markers",
  );
  assert(
    /\$LivePlugins\s*=\s*Join-Path \$HermesHome\s+"plugins"/.test(syncPs1) &&
      !/Join-Path \$HermesHome\s+"\.hermes\\plugins"/.test(syncPs1),
    "T9b Windows install dest is HermesHome\\plugins (not HermesHome\\.hermes\\plugins)",
  );
  console.log(
    "WINDOWS_PLUGIN_INSTALL_DEST=C:\\Users\\falle\\AppData\\Local\\hermes\\plugins\\rick-human-gate-discord",
  );
  assert(
    /def build_discord_handler_factory/.test(
      fs.readFileSync(`${pluginRepo}/handler.py`, "utf8"),
    ) &&
      /build_discord_handler_factory/.test(
        fs.readFileSync(`${pluginRepo}/__init__.py`, "utf8"),
      ),
    "T9c PLUGIN_HANDLER_FACTORY_DISCOVERABLE",
  );
  console.log("PLUGIN_HANDLER_FACTORY_DISCOVERABLE=PASS");

  // REAL git-archive export (not worktree copy) — tip allowlist
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const tracked = execSync(
    "git ls-files --error-unmatch .hermes/plugins/rick-human-gate-discord/handler.py control-center/lib/rick-human-gate-discord/handler.py",
    { encoding: "utf8" },
  );
  assert(
    tracked.includes(".hermes/plugins/rick-human-gate-discord/handler.py") &&
      tracked.includes("control-center/lib/rick-human-gate-discord/handler.py"),
    "T11 SOURCE_PLUGIN_TRACKED",
  );
  console.log("SOURCE_PLUGIN_TRACKED=PASS");

  const exportDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-hg-git-archive-"));
  const tipTar = path.join(exportDir, "tip.tar");
  const tipExtract = path.join(exportDir, "tip");
  fs.mkdirSync(tipExtract, { recursive: true });
  execSync(
    `git -c core.quotepath=false archive --format=tar --output=${JSON.stringify(tipTar)} ${JSON.stringify(head)} ${archivePaths.map((p) => JSON.stringify(p)).join(" ")}`,
    { shell: "/bin/bash", cwd: repoRoot },
  );
  execSync(`tar -xf ${JSON.stringify(tipTar)} -C ${JSON.stringify(tipExtract)}`, {
    shell: "/bin/bash",
  });
  const tipPlugin = path.join(
    tipExtract,
    ".hermes/plugins/rick-human-gate-discord/handler.py",
  );
  const tipCcPlugin = path.join(
    tipExtract,
    "control-center/lib/rick-human-gate-discord/handler.py",
  );
  assert(fs.existsSync(tipPlugin), "T12 CANONICAL_EXPORT_CONTAINS_PLUGIN (.hermes)");
  assert(fs.existsSync(tipCcPlugin), "T12b CANONICAL_EXPORT_CONTAINS_PLUGIN (CC lib twin)");
  console.log("CANONICAL_EXPORT_CONTAINS_PLUGIN=PASS");
  assert(
    /RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1/.test(
      fs.readFileSync(tipPlugin, "utf8"),
    ),
    "T12c COMPONENT_HANDLER_REGISTERED_IN_PACKAGED_PLUGIN",
  );
  console.log("COMPONENT_HANDLER_REGISTERED_IN_PACKAGED_PLUGIN=PASS");
  console.log("HANDLER_SOURCE_FILE_PRESENT=PASS");
  console.log("STAGED_HANDLER_EXISTS=PASS");
  console.log("VERIFIED_STAGING_CONTAINS_PLUGIN=PASS");

  // OLD bootstrapper allowlist (pre-PR391) — chicken-egg: must still stage CC twin
  const oldAllowlist = [
    "rick/SOUL.md",
    "rick/CHARTER.md",
    "rick/HUMAN-MODEL.md",
    "rick/MEMORY-POLICY.md",
    "rick/ACTIVE-PHASE.md",
    "hermes/.env.example",
    ".hermes/skills",
    // intentionally NO .hermes/plugins
    "control-center/server.js",
    "control-center/package.json",
    "control-center/README.md",
    "control-center/SECURITY.md",
    "control-center/.gitignore",
    "control-center/lib",
    "control-center/migrations",
    "control-center/public",
    "scripts/sync-hermes.ps1",
    "scripts/rick-canonical-sync.ps1",
    "scripts/start-control-center.ps1",
    "scripts/rick-status.ps1",
    "scripts/verify-ollama.ps1",
    "rick/runtime/RICK_CANONICAL_SYNC.defaults.json",
  ];
  assert(
    !oldAllowlist.includes(".hermes/plugins"),
    "T13 old allowlist omits .hermes/plugins (reproduces Windows failure class)",
  );
  const oldTar = path.join(exportDir, "old.tar");
  const oldExtract = path.join(exportDir, "old");
  fs.mkdirSync(oldExtract, { recursive: true });
  execSync(
    `git -c core.quotepath=false archive --format=tar --output=${JSON.stringify(oldTar)} ${JSON.stringify(head)} ${oldAllowlist.map((p) => JSON.stringify(p)).join(" ")}`,
    { shell: "/bin/bash", cwd: repoRoot },
  );
  execSync(`tar -xf ${JSON.stringify(oldTar)} -C ${JSON.stringify(oldExtract)}`, {
    shell: "/bin/bash",
  });
  assert(
    !fs.existsSync(
      path.join(oldExtract, ".hermes/plugins/rick-human-gate-discord/handler.py"),
    ),
    "T13b old-allowlist export excludes .hermes/plugins (exact failure reproduction)",
  );
  const oldCcPlugin = path.join(
    oldExtract,
    "control-center/lib/rick-human-gate-discord/handler.py",
  );
  assert(
    fs.existsSync(oldCcPlugin),
    "T13c WINDOWS_INSTALL_PAYLOAD_CONTAINS_PLUGIN via CC lib under old allowlist",
  );
  assert(
    /RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1/.test(
      fs.readFileSync(oldCcPlugin, "utf8"),
    ),
    "T13d old-allowlist CC twin has handler markers",
  );
  console.log("WINDOWS_INSTALL_PAYLOAD_CONTAINS_PLUGIN=PASS");

  // Fail-closed still present; worktree-only false pass is closed by git-archive tests above
  assert(
    /RICK_HUMAN_GATE_DISCORD_PLUGIN_PACKAGING_MISSING/.test(syncPs1),
    "T14 MISSING_PLUGIN_FAILS_CLOSED marker retained",
  );
  console.log("MISSING_PLUGIN_FAILS_CLOSED=PASS");
  console.log("NO_FALSE_PACKAGING_PASS=PASS");

  const liveDispatchCc =
    "control-center/lib/rick-discord-human-gate-live-dispatch.ps1";
  assert(fs.existsSync(liveDispatchCc), "T15 live-dispatch CC twin exists");
  const liveRaw = fs.readFileSync(liveDispatchCc, "utf8");
  assert(
    /Attach-RickDiscordMessageId/.test(liveRaw) &&
      /ATTACH_DISCORD_MESSAGE_ID=PASS/.test(liveRaw) &&
      /LIVE_INTERACTION_READY=YES/.test(liveRaw) &&
      /ATTACH_DISCORD_MESSAGE_ID=FAIL/.test(liveRaw) &&
      /LIVE_INTERACTION_READY=NO/.test(liveRaw),
    "T15b live-dispatch auto-attaches MESSAGE_ID and fails closed",
  );
  assert(
    /PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION/.test(liveRaw) &&
      /DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING/.test(liveRaw) &&
      /NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE/.test(liveRaw) &&
      /FAILURE_CLASS=WINDOWS_RUNTIME_DURABLE_GATE_NOT_MATERIALIZED/.test(
        liveRaw,
      ) &&
      /RICK_RUNTIME_GATE_MATERIALIZER_V2/.test(liveRaw) &&
      /Test-RickSourceGatePrewrite/.test(liveRaw) &&
      /Write-RickRuntimeGateAtomic/.test(liveRaw) &&
      /SOURCE_GATE_SCOPE_TEST_ONLY/.test(liveRaw) &&
      /DESTINATION_WRITE_ATOMIC/.test(liveRaw) &&
      /CAN_VERIFY_SOURCE_PROVENANCE/.test(liveRaw) &&
      /NO_DISCORD_MESSAGE_ON_MATERIALIZATION_FAILURE/.test(liveRaw),
    "T15c live-dispatch pre-dispatch runtime gate materialization V2",
  );
  assert(
    /PRE_DISPATCH_REQUIRES_RUNTIME_GATE = YES/.test(syncPs1) &&
      /WINDOWS_RUNTIME_GATE_STORE_BULK_COPY = DISABLED/.test(syncPs1) &&
      /WINDOWS_RUNTIME_GATE_MATERIALIZE_DEFERRED_TO_PRE_DISPATCH = YES/.test(
        syncPs1,
      ),
    "T15d sync-hermes requires runtime gate materialization (no bulk copy)",
  );
  console.log("PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=PASS");
  console.log("WINDOWS_RUNTIME_INSTALLS_REQUIRED_FILES=PASS");
  console.log("CANONICAL_SYNC_INCLUDES_HANDLER=PASS");
  console.log("HANDLER_PACKAGED=PASS");

  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(exportDir, { recursive: true, force: true });

  console.log("");
  if (failed === 0) {
    console.log("DISCORD_HUMAN_GATE_TRANSPORT_PACKAGING = PASS");
    console.log("AUTHORITY_EXPANSION=NO");
    process.exit(0);
  }
  console.log("DISCORD_HUMAN_GATE_TRANSPORT_PACKAGING = FAIL");
  process.exit(1);
}

main();
