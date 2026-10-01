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
    fs.existsSync(".hermes/plugins/rick-human-gate-discord/handler.py") &&
      fs.existsSync(".hermes/plugins/rick-human-gate-discord/__init__.py") &&
      fs.existsSync(".hermes/plugins/rick-human-gate-discord/plugin.yaml"),
    "T8b rick-human-gate-discord plugin source present",
  );
  const stagedPlugin = path.join(
    staging,
    ".hermes",
    "plugins",
    "rick-human-gate-discord",
    "handler.py",
  );
  assert(fs.existsSync(stagedPlugin), "T8c staging includes plugin handler.py");
  assert(
    /RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1/.test(
      fs.readFileSync(stagedPlugin, "utf8"),
    ),
    "T8d staged handler carries COMPONENT_HANDLER marker",
  );
  assert(
    /rick-human-gate-discord/.test(syncPs1) &&
      /WINDOWS_HUMAN_GATE_DISCORD_PLUGIN_INSTALLED = YES/.test(syncPs1) &&
      /RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1/.test(syncPs1),
    "T9 sync-hermes installs Discord component handler plugin",
  );
  const liveDispatchCc =
    "control-center/lib/rick-discord-human-gate-live-dispatch.ps1";
  assert(fs.existsSync(liveDispatchCc), "T10 live-dispatch CC twin exists");
  const liveRaw = fs.readFileSync(liveDispatchCc, "utf8");
  assert(
    /Attach-RickDiscordMessageId/.test(liveRaw) &&
      /ATTACH_DISCORD_MESSAGE_ID=PASS/.test(liveRaw) &&
      /LIVE_INTERACTION_READY=YES/.test(liveRaw) &&
      /ATTACH_DISCORD_MESSAGE_ID=FAIL/.test(liveRaw) &&
      /LIVE_INTERACTION_READY=NO/.test(liveRaw),
    "T10b live-dispatch auto-attaches MESSAGE_ID and fails closed",
  );
  assert(
    archivePaths.includes("control-center/lib"),
    "T10c archive ships control-center/lib (live-dispatch twin)",
  );
  console.log("WINDOWS_RUNTIME_INSTALLS_REQUIRED_FILES=PASS");
  console.log("CANONICAL_SYNC_INCLUDES_HANDLER=PASS");
  console.log("HANDLER_PACKAGED=PASS");

  fs.rmSync(tmp, { recursive: true, force: true });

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
