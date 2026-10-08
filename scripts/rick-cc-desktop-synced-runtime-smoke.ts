#!/usr/bin/env npx tsx
/**
 * Smoke: desktop app prefers synced Control Center; never regresses over sync.
 * Also checks visible build identity + Roadmap modern marker.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rp = require("../desktop/rick-control-center/src/runtime-payload.js");
const walls = require("../desktop/rick-control-center/src/walls.js");

function main(): void {
  assert.equal(walls.PREFER_WINDOWS_DESKTOP_SYNC_PAYLOAD, true);
  assert.equal(walls.REFUSE_PACKAGED_REGRESSION_OVER_SYNC, true);
  assert.equal(walls.APP_VERSION, "2.4.0");
  console.log("PASS walls prefer-sync flags + APP_VERSION 2.4.0");

  const markerIds = rp.MODERN_MARKERS.map((m: { id: string }) => m.id);
  for (const id of ["roadmap", "controller", "workers"]) {
    assert.ok(markerIds.includes(id), `missing modern marker ${id}`);
  }
  console.log("PASS MODERN_MARKERS include Mission Roadmap/Controller/Workers");

  const nav = fs.readFileSync("control-center/lib/nav.js", "utf8");
  assert.match(nav, /href: "\/roadmap", label: "Roadmap"/);
  assert.match(nav, /href: "\/controller", label: "Controller"/);
  assert.match(nav, /href: "\/workers", label: "Workers"/);
  console.log("PASS live nav.js has Mission Roadmap items");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cc-sync-src-"));
  const desktopRoot = path.join(tmp, "rick-hermes-brain");
  const desktopCc = path.join(desktopRoot, "control-center");
  fs.mkdirSync(path.join(desktopCc, "lib"), { recursive: true });
  fs.mkdirSync(path.join(desktopCc, "public"), { recursive: true });
  fs.copyFileSync("control-center/server.js", path.join(desktopCc, "server.js"));
  fs.copyFileSync("control-center/package.json", path.join(desktopCc, "package.json"));
  fs.cpSync("control-center/lib", path.join(desktopCc, "lib"), { recursive: true });
  fs.cpSync("control-center/public", path.join(desktopCc, "public"), { recursive: true });
  fs.writeFileSync(
    path.join(desktopRoot, "RICK_RUNTIME_SYNC_MANIFEST.json"),
    JSON.stringify({
      schemaVersion: 2,
      canonicalCommit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    }),
  );

  const resolved = rp.resolveControlCenterPayloadSource({
    windowsRuntime: desktopRoot,
    desktopControlCenterRoot: desktopCc,
    resourcesPath: path.join(tmp, "missing-resources"),
    deployedManifest: {
      CONTROL_CENTER_SOURCE_COMMIT: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      CONTROL_CENTER_PAYLOAD_HASH: "old",
      deploySource: "canonical_sync_staging",
    },
    appVersion: "2.4.0",
  });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.source, "windows_desktop_sync");
  assert.equal(
    resolved.manifest.CONTROL_CENTER_SOURCE_COMMIT,
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  );
  console.log("PASS resolve prefers windows_desktop_sync");

  const keep = rp.resolveControlCenterPayloadSource({
    windowsRuntime: path.join(tmp, "no-desktop"),
    resourcesPath: path.join(tmp, "missing-resources"),
    deployedManifest: {
      CONTROL_CENTER_SOURCE_COMMIT: "cccccccccccccccccccccccccccccccccccccccc",
      CONTROL_CENTER_PAYLOAD_HASH: "sync-hash",
      deploySource: "canonical_sync_staging",
    },
    // Provide a fake packaged root via env-less path: packaged missing -> keep sync
  });
  // Without packaged payload, preferKeep or fail — either must not UPDATE from packaged.
  assert.ok(
    keep.preferKeepDeployed === true || keep.ok === false,
    "must not invent packaged regression",
  );
  console.log("PASS no packaged regression when Desktop missing");

  const planKeep = rp.planRuntimeUpdate({
    preferKeepDeployed: true,
    reason: "REFUSE_PACKAGED_REGRESSION_OVER_SYNC",
    packagedManifest: {
      CONTROL_CENTER_PAYLOAD_HASH: "stale",
      CONTROL_CENTER_SOURCE_COMMIT: "dddddddddddddddddddddddddddddddddddddddd",
    },
    deployedManifest: {
      CONTROL_CENTER_PAYLOAD_HASH: "fresh",
      CONTROL_CENTER_SOURCE_COMMIT: "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      deploySource: "canonical_sync_staging",
    },
  });
  assert.equal(planKeep.action, "NOOP");
  assert.equal(planKeep.updateNeeded, false);
  console.log("PASS planRuntimeUpdate keep sync deployed");

  const planRefuse = rp.planRuntimeUpdate({
    packagedManifest: {
      CONTROL_CENTER_PAYLOAD_HASH: "stale-pack",
      CONTROL_CENTER_SOURCE_COMMIT: "1111111111111111111111111111111111111111",
      deploySource: undefined,
    },
    deployedManifest: {
      CONTROL_CENTER_PAYLOAD_HASH: "sync-hash",
      CONTROL_CENTER_SOURCE_COMMIT: "2222222222222222222222222222222222222222",
      deploySource: "canonical_sync_staging",
    },
  });
  assert.equal(planRefuse.action, "NOOP");
  assert.equal(planRefuse.reason, "REFUSE_PACKAGED_REGRESSION_OVER_SYNC");
  console.log("PASS planRuntimeUpdate refuses packaged regression over sync");

  const syncPs1 = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  assert.match(syncPs1, /Sync-InstalledElectronControlCenterPayload/);
  assert.match(syncPs1, /installed_electron_payload_sync/);
  assert.match(syncPs1, /Programs\\Rick Control Center\\resources\\control-center-payload/);
  console.log("PASS sync-hermes refreshes installed Electron payload");

  const identitySrc = fs.readFileSync(
    "control-center/lib/runtime-identity.js",
    "utf8",
  );
  assert.match(identitySrc, /readRuntimeIdentity/);
  assert.match(identitySrc, /runtimeIdentityFooterHtml/);
  const layout = fs.readFileSync("control-center/lib/layout.js", "utf8");
  assert.match(layout, /runtimeIdentityFooterHtml/);
  const css = fs.readFileSync("control-center/public/styles.css", "utf8");
  assert.match(css, /\.runtime-build-id/);
  assert.match(css, /body\.exact-ref-v7 \.lab-footer/);
  assert.doesNotMatch(
    css,
    /body\.exact-ref-v7 \.lab-footer \{\s*display:\s*none/,
  );
  const health = fs.readFileSync("control-center/server.js", "utf8");
  assert.match(health, /buildLabel/);
  assert.match(health, /readRuntimeIdentity/);
  console.log("PASS UI build identity wired (sidebar + footer + /api/health)");

  const mainJs = fs.readFileSync("desktop/rick-control-center/src/main.js", "utf8");
  assert.match(mainJs, /resolveControlCenterPayloadSource/);
  assert.match(mainJs, /windows_desktop_sync/);
  console.log("PASS Electron main uses resolveControlCenterPayloadSource");

  console.log("PASS CC_DESKTOP_SYNCED_RUNTIME_SMOKE");
}

main();
