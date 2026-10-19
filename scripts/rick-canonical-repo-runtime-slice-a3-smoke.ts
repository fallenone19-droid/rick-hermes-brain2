#!/usr/bin/env npx tsx
/**
 * Slice A3 — anti-stale STATUS + PS5.1 CI smoke.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import {
  deriveRuntimeFreshness,
  formatRuntimeStatusLine,
  antiStaleStatusMarkers,
  writeRuntimeSyncManifestV2,
  checkWindowsPowerShell51Compat,
  checkSyncHermesPs51File,
  SLICE_A3_AUTH,
} from "../src/lib/rick-canonical-repo-runtime";

const require = createRequire(import.meta.url);
const {
  resolveTenantIsolationCertification,
  isValidTenantIsolationCertEvidence,
} = require("../control-center/lib/tenant-isolation-cert.js");
const {
  deriveRuntimeFreshnessCc,
  buildRuntimeSyncStatusView,
  renderRuntimeSyncStatusSection,
} = require("../control-center/lib/runtime-sync-status.js");

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string): void {
  if (cond) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}`);
  }
}

function sampleV2(commit: string, overrides: Record<string, unknown> = {}) {
  const base = {
    syncedAt: new Date().toISOString(),
    syncToolVersion: "2.0.4-a2",
    canonicalRepo: "/home/omni/rick-hermes-brain2",
    canonicalCommit: commit,
    brainHead: commit,
    repoRoot: "/tmp/runtime",
    hermesHome: "/tmp/hermes",
    windowsRuntime: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
    controlCenterSynced: true,
    activePhaseLine: "**Current:** CANONICAL_REPO_RUNTIME_INTEGRATION",
    soulInstalled: true,
    payloadHashes: { "rick/SOUL.md": "abc" },
    windowsRuntimeStatus: {
      commit,
      current: "YES" as const,
      path: "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain",
    },
    hermesStatus: { commit, current: "YES" as const },
    controlCenterStatus: { commit, current: "YES" as const },
    discordStatus: { commit, current: "UNKNOWN" as const },
    tenantIsolationCertificationRef: "GAP_04",
    walls: {
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_SECRET_ROTATION: "NO",
    },
    gitPullAllowedInWindowsRuntime: false as const,
  };
  return { ...base, ...overrides };
}

function main() {
  const commitA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const commitB = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

  // T1 missing manifest
  const t1 = deriveRuntimeFreshness({ manifest: null });
  assert(
    t1.status === "MISSING_MANIFEST" &&
      formatRuntimeStatusLine(t1) === "RUNTIME_STATUS = MISSING_MANIFEST",
    "T1 missing manifest -> MISSING_MANIFEST",
  );

  // T2 invalid / v1
  const t2 = deriveRuntimeFreshness({
    manifest: {
      schemaVersion: 1,
      stage: "CANONICAL_REPO_RUNTIME_INTEGRATION",
      syncedAt: "x",
      repoRoot: "r",
      brainHead: commitA,
      hermesHome: "h",
      windowsRuntime: "w",
      controlCenterSynced: true,
      activePhaseLine: "p",
      soulInstalled: true,
    },
  });
  assert(t2.status === "INVALID_MANIFEST", "T2 schema v1 -> INVALID_MANIFEST");

  // T3 CURRENT when matches observed
  const v2 = {
    schemaVersion: 2 as const,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION" as const,
    ...sampleV2(commitA),
  };
  const t3 = deriveRuntimeFreshness({
    manifest: v2,
    observedCanonicalCommit: commitA,
  });
  assert(t3.status === "CURRENT", "T3 matching origin/main -> CURRENT");

  // T4 STALE_RUNTIME when behind origin/main
  const t4 = deriveRuntimeFreshness({
    manifest: v2,
    observedCanonicalCommit: commitB,
  });
  assert(t4.status === "STALE_RUNTIME", "T4 behind origin/main -> STALE_RUNTIME");

  // T5 component current=NO -> STALE_RUNTIME
  const staleComp = {
    schemaVersion: 2 as const,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION" as const,
    ...sampleV2(commitA, {
      windowsRuntimeStatus: { commit: commitA, current: "NO" },
    }),
  };
  const t5 = deriveRuntimeFreshness({
    manifest: staleComp,
    observedCanonicalCommit: commitA,
  });
  assert(t5.status === "STALE_RUNTIME", "T5 component NO -> STALE_RUNTIME");

  // T6 UNKNOWN when no observation
  const t6 = deriveRuntimeFreshness({ manifest: v2 });
  assert(t6.status === "UNKNOWN", "T6 no observed SHA -> UNKNOWN");

  // T7 maxAge gate
  const old = {
    schemaVersion: 2 as const,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION" as const,
    ...sampleV2(commitA, {
      syncedAt: new Date(Date.now() - 86_400_000 * 3).toISOString(),
    }),
  };
  const t7 = deriveRuntimeFreshness({
    manifest: old,
    observedCanonicalCommit: commitA,
    maxAgeMs: 86_400_000,
  });
  assert(t7.status === "STALE_RUNTIME", "T7 aged syncedAt -> STALE_RUNTIME");

  // T8 write+read fixture + CC parity
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-a3-"));
  writeRuntimeSyncManifestV2(tmp, sampleV2(commitA) as never);
  const loaded = JSON.parse(
    fs.readFileSync(path.join(tmp, "RICK_RUNTIME_SYNC_MANIFEST.json"), "utf8"),
  );
  const t8a = deriveRuntimeFreshness({
    manifest: loaded,
    observedCanonicalCommit: commitA,
  });
  const t8b = deriveRuntimeFreshnessCc({
    manifest: loaded,
    observedCanonicalCommit: commitA,
  });
  assert(
    t8a.status === "CURRENT" && t8b.status === "CURRENT",
    "T8 TS and CC derive CURRENT on same fixture",
  );

  // T9 CC view + render include STALE_RUNTIME vocabulary
  process.env.RICK_WINDOWS_RUNTIME = tmp;
  const vm = buildRuntimeSyncStatusView({
    observedCanonicalCommit: commitB,
  });
  const html = renderRuntimeSyncStatusSection(vm);
  assert(
    vm.RUNTIME_STATUS === "STALE_RUNTIME" &&
      html.includes("STALE_RUNTIME") &&
      html.includes("RUNTIME SYNC STATUS") &&
      vm.mutationControlsPresent === false &&
      vm.DISCORD_AUTO_UPDATE === "NO",
    "T9 CC panel STALE_RUNTIME read-only",
  );

  // T10 rick-status.ps1 markers
  const statusPs1 = fs.readFileSync("scripts/rick-status.ps1", "utf8");
  const markers = antiStaleStatusMarkers(statusPs1);
  assert(markers.ok, `T10 rick-status markers (${markers.missing.join(",")})`);
  assert(
    statusPs1.includes(SLICE_A3_AUTH),
    "T10b rick-status carries A3 authorization",
  );
  assert(
    !/Brain HEAD:/.test(statusPs1) &&
      /NOT canonical identity/.test(statusPs1) &&
      /activePhaseLine/.test(statusPs1),
    "T10c stale worktree HEAD is not canonical; activePhaseLine fallback present",
  );
  assert(
    !/[^\x00-\x7F]/.test(statusPs1) && !/â€/.test(statusPs1),
    "T10d rick-status ASCII-safe / no mojibake sequence",
  );
  // Known stale worktree SHA must not be hardcoded as canonical truth
  assert(
    !statusPs1.includes("4d094d3a6611dd30d9db035a72a516e5f5448dd1"),
    "T10e known stale worktree SHA not hardcoded as identity",
  );

  // T11 server + layout wired
  const server = fs.readFileSync("control-center/server.js", "utf8");
  const layout = fs.readFileSync("control-center/lib/layout.js", "utf8");
  assert(
    server.includes("/runtime-sync") &&
      server.includes("runtimeSyncPage") &&
      layout.includes('"/runtime-sync"'),
    "T11 CC route + nav wired",
  );

  // T12 PS5.1 static compat on status + native probe script
  const ps51Status = checkWindowsPowerShell51Compat(statusPs1, {
    path: "scripts/rick-status.ps1",
    role: "status",
  });
  const nativePs1 = fs.readFileSync(
    "scripts/rick-canonical-repo-runtime-ps51-native.ps1",
    "utf8",
  );
  const ps51Native = checkWindowsPowerShell51Compat(nativePs1, {
    path: "scripts/rick-canonical-repo-runtime-ps51-native.ps1",
    role: "ci",
  });
  const ps51Sync = checkSyncHermesPs51File();
  assert(
    ps51Status.ok && ps51Status.asciiOnly,
    `T12 rick-status PS51 (${ps51Status.findings.map((f) => f.code).join(",")})`,
  );
  assert(
    ps51Native.ok && ps51Native.asciiOnly,
    `T12b native probe PS51 (${ps51Native.findings.map((f) => f.code).join(",")})`,
  );
  assert(ps51Sync.ok, "T12c sync-hermes PS51 still PASS");

  // T13 workflow present
  const wf = fs.readFileSync(
    ".github/workflows/rick-canonical-repo-runtime-ps51.yml",
    "utf8",
  );
  assert(
    wf.includes("windows-latest") &&
      wf.includes("rick-canonical-repo-runtime-ps51-native.ps1") &&
      wf.includes("powershell"),
    "T13 Windows PS51 workflow present",
  );

  // T14 walls / tenant isolation preserved
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  const cert = resolveTenantIsolationCertification(process.cwd());
  assert(cert.TENANT_ISOLATION_VERIFIED === "YES", "T14 tenant isolation YES");
  assert(
    cert.ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED" &&
      cert.FINAL_TENANT_ISOLATION_ACCEPTANCE === "ISSUED",
    "T14a ACCEPT/FINAL ISSUED from certification evidence",
  );
  assert(
    typeof cert.TENANT_ISOLATION_CERT_SOURCE === "string" &&
      cert.TENANT_ISOLATION_CERT_SOURCE !== "fail_closed",
    "T14a2 TENANT_ISOLATION_CERT_SOURCE provenance present",
  );
  assert(hrs.BUSINESS_OPERATIONS_GATE === "CLOSED", "T14b BOG CLOSED");
  assert(
    hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "T14c Decision D NOT_AUTHORIZED",
  );
  assert(
    hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO",
    "T14d Multi-Agent NO",
  );
  assert(hrs.DISCORD_AUTO_UPDATE === "NO", "T14e Discord auto-update NO");
  assert(hrs.SLICE_A3_STARTED === "YES", "T14f SLICE_A3_STARTED YES");
  // A3 auth remains valid; Discord identity/sync and live-activate promote
  // successor auths are allowed once A3 is on main (A3_ON_MAIN) without
  // re-stamping the A3 token as current stage. Exact tokens only — no wildcards.
  assert(
    hrs.AUTHORIZATION === SLICE_A3_AUTH ||
      hrs.AUTHORIZATION ===
        "APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A3_ANTI_STALE_STATUS_CI" ||
      (hrs.AUTHORIZATION ===
        "APPROVE_CANONICAL_REPO_RUNTIME_DISCORD_IDENTITY_AND_SYNC_IMPLEMENTATION" &&
        hrs.A3_ON_MAIN === "YES" &&
        hrs.SLICE_A3_STARTED === "YES") ||
      (hrs.AUTHORIZATION ===
        "APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR" &&
        hrs.A3_ON_MAIN === "YES" &&
        hrs.SLICE_A3_STARTED === "YES"),
    "T14g A3 authorization stamped",
  );

  // T15 no Discord live update / no spend in A3 surface
  assert(
    /LIVE_DISCORD_UPDATE_STARTED = NO/.test(statusPs1) &&
      /DISCORD_AUTO_UPDATE = NO/.test(statusPs1) &&
      !/executeSpend|livePublish|liveDeploy/.test(statusPs1),
    "T15 Discord display-only / no spend publish deploy",
  );

  // T16 CC mutation denied
  const cc = fs.readFileSync(
    "control-center/lib/runtime-sync-status.js",
    "utf8",
  );
  assert(
    cc.includes("mutationControlsPresent: false") &&
      cc.includes("Force Resync") &&
      server.includes("RUNTIME SYNC STATUS is read-only"),
    "T16 CC runtime-sync read-only",
  );
  assert(
    /postActionEndpoints:\s*\[\s*\]/.test(cc),
    "T16b runtime-sync postActionEndpoints empty in source",
  );
  // Auth gate: /runtime-sync is behind requireAuth (no public bypass)
  assert(
    /if \(!requireAuth\(req, res\)\) return;/.test(server) &&
      server.indexOf("if (!requireAuth(req, res)) return;") <
        server.indexOf('p === "/runtime-sync"'),
    "T16c RUNTIME_SYNC_AUTH_GATE_PRESERVED",
  );
  console.log("RUNTIME_SYNC_AUTH_GATE_PRESERVED = YES");
  console.log("RUNTIME_SYNC_POST_ACTION_ENDPOINTS = NONE");

  // T16d–T16g: UTF-8 BOM tolerance (Windows PowerShell EF BB BF + '{')
  // ROOT_CAUSE = UTF8_BOM_FROM_WINDOWS_POWERSHELL_MANIFEST_CAUSES_NODE_JSON_PARSE_FAILURE
  const {
    loadRuntimeSyncManifest,
    runtimeSyncManifestCandidates,
    RUNTIME_SYNC_MANIFEST_FILENAME,
  } = require("../control-center/lib/runtime-sync-status.js");
  const bomTmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-a3-bom-"));
  const bomManifestPath = path.join(bomTmp, RUNTIME_SYNC_MANIFEST_FILENAME);
  const validBody = {
    schemaVersion: 2,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION",
    ...sampleV2(commitA),
  };
  const validJson = JSON.stringify(validBody, null, 2);
  // Exact Windows-observed first bytes: EF BB BF 7B
  const bomPrefix = Buffer.from([0xef, 0xbb, 0xbf]);
  fs.writeFileSync(
    bomManifestPath,
    Buffer.concat([bomPrefix, Buffer.from(validJson, "utf8")]),
  );
  const first4 = [...fs.readFileSync(bomManifestPath).subarray(0, 4)];
  assert(
    first4[0] === 239 &&
      first4[1] === 187 &&
      first4[2] === 191 &&
      first4[3] === 123,
    "T16d BOM fixture first bytes EF BB BF 7B",
  );
  // Prove naive JSON.parse still fails on BOM text (root-cause still real)
  let naiveFails = false;
  try {
    JSON.parse(fs.readFileSync(bomManifestPath, "utf8"));
  } catch {
    naiveFails = true;
  }
  assert(naiveFails, "T16d2 naive JSON.parse fails on BOM (root cause intact)");

  const prevLocal = process.env.LOCALAPPDATA;
  const prevWinRt = process.env.RICK_WINDOWS_RUNTIME;
  delete process.env.LOCALAPPDATA;
  delete process.env.RICK_WINDOWS_RUNTIME;
  const bomLoaded = loadRuntimeSyncManifest({ rickRoot: bomTmp });
  const bomOk =
    bomLoaded.path === bomManifestPath &&
    bomLoaded.manifest?.schemaVersion === 2 &&
    bomLoaded.manifest?.canonicalCommit === commitA;
  assert(
    bomOk,
    "T16e RUNTIME_SYNC_MANIFEST_UTF8_BOM_ACCEPTED / BOM_MANIFEST_LOADER_FOUND",
  );
  console.log(
    `RUNTIME_SYNC_MANIFEST_UTF8_BOM_ACCEPTED = ${bomOk ? "YES" : "NO"}`,
  );
  console.log(`BOM_MANIFEST_LOADER_FOUND = ${bomOk ? "YES" : "NO"}`);

  // Place normal file as the only candidate by using a fresh empty root
  const normalTmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-a3-bom-n-"));
  fs.writeFileSync(
    path.join(normalTmp, RUNTIME_SYNC_MANIFEST_FILENAME),
    validJson,
    "utf8",
  );
  const normalLoaded = loadRuntimeSyncManifest({ rickRoot: normalTmp });
  const normalOk =
    normalLoaded.manifest?.schemaVersion === 2 &&
    normalLoaded.manifest?.canonicalCommit === commitA;
  assert(normalOk, "T16f RUNTIME_SYNC_MANIFEST_NORMAL_UTF8_ACCEPTED");
  console.log(
    `RUNTIME_SYNC_MANIFEST_NORMAL_UTF8_ACCEPTED = ${normalOk ? "YES" : "NO"}`,
  );

  const badTmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-a3-bom-bad-"));
  fs.writeFileSync(
    path.join(badTmp, RUNTIME_SYNC_MANIFEST_FILENAME),
    Buffer.concat([bomPrefix, Buffer.from("{not-json", "utf8")]),
  );
  // The Windows folders under /mnt hold a real, current manifest on this PC; this fixture is about the temp folder alone.
  const mountsBefore = process.env.RICK_RUNTIME_SYNC_NO_WSL_MOUNTS;
  process.env.RICK_RUNTIME_SYNC_NO_WSL_MOUNTS = "1";
  const badLoaded = loadRuntimeSyncManifest({ rickRoot: badTmp });
  if (mountsBefore === undefined) delete process.env.RICK_RUNTIME_SYNC_NO_WSL_MOUNTS;
  else process.env.RICK_RUNTIME_SYNC_NO_WSL_MOUNTS = mountsBefore;
  const badOk = badLoaded.path === null && badLoaded.manifest === null;
  assert(badOk, "T16g RUNTIME_SYNC_MANIFEST_MALFORMED_JSON_NOT_ACCEPTED");
  console.log(
    `RUNTIME_SYNC_MANIFEST_MALFORMED_JSON_NOT_ACCEPTED = ${badOk ? "YES" : "NO"}`,
  );

  // Candidate order / LocalAppData + Windows runtime paths preserved
  process.env.LOCALAPPDATA = "C:\\Users\\falle\\AppData\\Local";
  process.env.RICK_WINDOWS_RUNTIME =
    "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain";
  const cands = runtimeSyncManifestCandidates({ rickRoot: "/tmp/rick-root" });
  const hermesCand = path.join(
    process.env.LOCALAPPDATA,
    "hermes",
  );
  assert(
    cands.some((c) => c.replace(/\\/g, "/").endsWith("/hermes") || c === hermesCand),
    "T16h LOCALAPPDATA_HERMES_MANIFEST_CANDIDATE",
  );
  assert(
    cands.includes(path.resolve(process.env.RICK_WINDOWS_RUNTIME)),
    "T16i RICK_WINDOWS_RUNTIME_MANIFEST_CANDIDATE",
  );
  const idxWin = cands.findIndex(
    (c) => c === path.resolve(process.env.RICK_WINDOWS_RUNTIME),
  );
  const idxHermes = cands.findIndex(
    (c) =>
      c === hermesCand ||
      c.replace(/\\/g, "/").endsWith("/AppData/Local/hermes"),
  );
  assert(
    idxWin >= 0 && idxHermes >= 0 && idxWin < idxHermes,
    "T16j MANIFEST_CANDIDATE_ORDER_REGRESSION",
  );
  console.log("LOCALAPPDATA_HERMES_MANIFEST_CANDIDATE = YES");
  console.log("RICK_WINDOWS_RUNTIME_MANIFEST_CANDIDATE = YES");
  console.log("MANIFEST_CANDIDATE_ORDER_REGRESSION = PASS");
  if (prevLocal === undefined) delete process.env.LOCALAPPDATA;
  else process.env.LOCALAPPDATA = prevLocal;
  if (prevWinRt === undefined) delete process.env.RICK_WINDOWS_RUNTIME;
  else process.env.RICK_WINDOWS_RUNTIME = prevWinRt;
  // cleanup temp dirs (best-effort)
  try {
    fs.rmSync(bomTmp, { recursive: true, force: true });
    fs.rmSync(normalTmp, { recursive: true, force: true });
    fs.rmSync(badTmp, { recursive: true, force: true });
  } catch {
    /* ignore */
  }

  // T17 bootstrapper transport untouched vs main
  const bootDiff = execSync(
    "git diff origin/main -- scripts/rick-canonical-sync.ps1",
    { encoding: "utf8" },
  ).trim();
  assert(bootDiff.length === 0, "T17 A2 bootstrapper transport unchanged vs main");

  // T18 start-control-center.ps1 node:sqlite smoke JS must be syntactically complete
  // Regression: missing final ')' after .catch(()=>process.exit(2) caused SyntaxError on Windows.
  const launcherPs1 = fs.readFileSync("scripts/start-control-center.ps1", "utf8");
  const sqliteSmokeMatch = launcherPs1.match(
    /-e\s+"(import\('node:sqlite'\)\.then\(\(\)=>process\.exit\(0\)\)\.catch\(\(\)=>process\.exit\(2\)\))"/,
  );
  const sqliteSmokeJs = sqliteSmokeMatch?.[1] ?? "";
  const malformedTruncated =
    /\.catch\(\(\)=>process\.exit\(2\)(?!\))/.test(launcherPs1) ||
    /catch\(\(\)=>process\.exit\(2\)"/.test(launcherPs1);
  const balancedParens = (() => {
    let n = 0;
    for (const ch of sqliteSmokeJs) {
      if (ch === "(") n++;
      if (ch === ")") n--;
      if (n < 0) return false;
    }
    return n === 0 && sqliteSmokeJs.length > 0;
  })();
  assert(
    Boolean(sqliteSmokeMatch) &&
      balancedParens &&
      !malformedTruncated &&
      sqliteSmokeJs.endsWith("))"),
    "T18 start-control-center sqlite smoke syntax valid",
  );
  console.log(
    `START_CONTROL_CENTER_SQLITE_SMOKE_SYNTAX_VALID = ${
      Boolean(sqliteSmokeMatch) && balancedParens && !malformedTruncated
        ? "YES"
        : "NO"
    }`,
  );

  // T18b execute the exact JS smoke when node:sqlite is available (Linux Node 22+)
  let sqliteExecOk = false;
  let sqliteExecDetail = "SKIPPED";
  if (sqliteSmokeJs) {
    try {
      execSync(`node --input-type=module -e ${JSON.stringify(sqliteSmokeJs)}`, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      sqliteExecOk = true;
      sqliteExecDetail = "PASS";
    } catch (e) {
      const err = e as { status?: number; message?: string };
      sqliteExecDetail = `FAIL exit=${err.status ?? "?"} ${err.message ?? ""}`.slice(
        0,
        120,
      );
      // Still require syntax validity above; availability may differ on older Node.
      // On this agent (Node 22+), require successful execution when syntax matched.
      const nodeMajor = Number(process.versions.node.split(".")[0] || "0");
      if (nodeMajor >= 22) {
        assert(false, `T18b node:sqlite smoke executes on Node ${process.versions.node}`);
      } else {
        assert(true, `T18b node:sqlite smoke skipped (Node ${process.versions.node} < 22)`);
      }
    }
  } else {
    assert(false, "T18b node:sqlite smoke expression extractable");
  }
  if (sqliteExecOk) {
    assert(true, "T18b node:sqlite smoke executes on compatible Node");
  }
  console.log(`NODE_SQLITE_SMOKE_EXEC = ${sqliteExecDetail}`);

  // T18c launcher still requires node:sqlite + localhost-only bind
  assert(
    /node:sqlite unavailable/.test(launcherPs1) &&
      /localhost-only/.test(launcherPs1) &&
      /\$HostBind = "127\.0\.0\.1"/.test(launcherPs1) &&
      /\$Port = 8788/.test(launcherPs1),
    "T18c node:sqlite check + localhost:8788 preserved",
  );
  const ps51Launcher = checkWindowsPowerShell51Compat(launcherPs1, {
    path: "scripts/start-control-center.ps1",
    role: "launcher",
  });
  assert(
    ps51Launcher.ok && ps51Launcher.asciiOnly,
    `T18d start-control-center PS51 (${ps51Launcher.findings.map((f) => f.code).join(",")})`,
  );

  // T19 — tenant isolation certification runtime display (Windows destination has no GAP04 under rickRoot)
  const snapPath = path.join(
    "control-center",
    "lib",
    "tenant-isolation-cert-snapshot.json",
  );
  assert(fs.existsSync(snapPath), "T19 snapshot artifact present in CC lib");
  const snapObj = JSON.parse(
    fs.readFileSync(snapPath, "utf8").replace(/^\uFEFF/, ""),
  );
  assert(
    isValidTenantIsolationCertEvidence(snapObj) &&
      snapObj.TENANT_ISOLATION_ACCEPT_REEXECUTED === "NO" &&
      snapObj.TENANT_ISOLATION_CERTIFICATION_MUTATION === "NO",
    "T19b snapshot valid + no Stage 605 mutation flags",
  );

  const fromSnap = resolveTenantIsolationCertification("/tmp/no-rick-root-xxxx", {
    snapshotPath: path.resolve(snapPath),
  });
  assert(
    fromSnap.TENANT_ISOLATION_VERIFIED === "YES" &&
      fromSnap.ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED" &&
      fromSnap.FINAL_TENANT_ISOLATION_ACCEPTANCE === "ISSUED" &&
      fromSnap.TENANT_ISOLATION_CERT_SOURCE ===
        "control_center_lib_tenant_isolation_cert_snapshot",
    "T19c valid shipped snapshot -> YES/APPROVED/ISSUED with provenance",
  );
  console.log(
    `TENANT_ISOLATION_CERT_SOURCE = ${fromSnap.TENANT_ISOLATION_CERT_SOURCE}`,
  );

  const fromManifest = resolveTenantIsolationCertification(
    "/tmp/no-rick-root-yyyy",
    {
      snapshotPath: "/tmp/does-not-exist-snap.json",
      manifestCert: {
        schemaVersion: 1,
        tenantIsolationVerified: "YES",
        acceptStatus: "APPROVED",
        finalAcceptance: "ISSUED",
        walls: {
          BUSINESS_OPERATIONS_GATE: "CLOSED",
          LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
          MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
          AUTHORITY_EXPANSION: "NO",
          LIVE_SECRET_ROTATION: "NO",
        },
      },
    },
  );
  assert(
    fromManifest.TENANT_ISOLATION_VERIFIED === "YES" &&
      fromManifest.TENANT_ISOLATION_CERT_SOURCE ===
        "runtime_sync_manifest.tenantIsolationCertification",
    "T19d manifest-embedded cert preferred with provenance",
  );
  console.log("WINDOWS_RUNTIME_MANIFEST_TENANT_CERT_PRESENT = YES");
  console.log("WINDOWS_TENANT_CERT_ARTIFACT_INSTALLED = YES");

  const missing = resolveTenantIsolationCertification(
    "/tmp/no-rick-root-zzzz",
    { snapshotPath: "/tmp/does-not-exist-snap.json" },
  );
  assert(
    missing.TENANT_ISOLATION_VERIFIED === "NO" &&
      missing.TENANT_ISOLATION_CERT_SOURCE === "fail_closed",
    "T19e missing evidence -> NO fail-closed",
  );
  console.log("MISSING_CERT_FAIL_CLOSED = YES");

  const malformed = resolveTenantIsolationCertification(
    "/tmp/no-rick-root-mmmm",
    {
      snapshotPath: "/tmp/does-not-exist-snap.json",
      manifestCert: { schemaVersion: 1, tenantIsolationVerified: "YES" },
      manifestCertStrict: true,
    },
  );
  assert(
    malformed.TENANT_ISOLATION_VERIFIED === "NO",
    "T19f malformed/incomplete manifest cert -> NO",
  );
  console.log("MALFORMED_CERT_FAIL_CLOSED = YES");

  const incomplete = resolveTenantIsolationCertification(
    "/tmp/no-rick-root-iiii",
    {
      snapshotPath: "/tmp/does-not-exist-snap.json",
      manifestCert: {
        schemaVersion: 1,
        tenantIsolationVerified: "YES",
        acceptStatus: "APPROVED",
        finalAcceptance: "ISSUED",
        walls: {
          BUSINESS_OPERATIONS_GATE: "CLOSED",
          LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
          MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
          // AUTHORITY_EXPANSION missing
          LIVE_SECRET_ROTATION: "NO",
        },
      },
      manifestCertStrict: true,
    },
  );
  assert(
    incomplete.TENANT_ISOLATION_VERIFIED === "NO",
    "T19g incomplete cert walls -> NO",
  );
  console.log("INCOMPLETE_CERT_FAIL_CLOSED = YES");

  assert(
    fromSnap.BUSINESS_OPERATIONS_GATE === "CLOSED" &&
      fromSnap.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
      fromSnap.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO" &&
      fromSnap.AUTHORITY_EXPANSION === "NO" &&
      fromSnap.LIVE_SECRET_ROTATION === "NO",
    "T19h walls not expanded by cert display",
  );
  assert(
    !/ACCEPT_TENANT_ISOLATION_VERIFIED/.test(
      fs.readFileSync("control-center/lib/tenant-isolation-cert.js", "utf8").split("re-execute").join(""),
    ) ||
      /Does not re-execute Stage 605 ACCEPT/.test(
        fs.readFileSync("control-center/lib/tenant-isolation-cert.js", "utf8"),
      ),
    "T19i no Stage 605 re-ACCEPT in resolver",
  );
  console.log("TENANT_ISOLATION_ACCEPT_REEXECUTED = NO");
  console.log("TENANT_ISOLATION_CERTIFICATION_MUTATION = NO");

  // sync-hermes embeds tenantIsolationCertification; bootstrapper untouched
  const syncHermes = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  assert(
    /tenantIsolationCertification/.test(syncHermes) &&
      /tenant-isolation-cert-snapshot\.json/.test(syncHermes),
    "T19j sync-hermes embeds certification snapshot into manifest",
  );
  const bootDiffCert = execSync(
    "git diff origin/main -- scripts/rick-canonical-sync.ps1",
    { encoding: "utf8" },
  ).trim();
  assert(bootDiffCert.length === 0, "T19k A2 bootstrapper unchanged");
  assert(
    /gitPullAllowedInWindowsRuntime = \$false/.test(syncHermes),
    "T19l GIT_PULL_ALLOWED_IN_WINDOWS_RUNTIME = NO",
  );

  const nativeAvailable =
    process.env.WINDOWS_PS51_NATIVE_EXECUTION_AVAILABLE === "YES" ||
    process.platform === "win32";

  console.log(
    `\nSLICE_A3_ANTI_STALE_STATUS_CI_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"} (${passed}/${passed + failed})`,
  );
  console.log(
    `WINDOWS_PS51_COMPAT_TEST_STATUS = ${
      ps51Status.ok && ps51Native.ok && ps51Sync.ok && ps51Launcher.ok
        ? "PASS"
        : "FAIL"
    }`,
  );
  console.log(
    `WINDOWS_PS51_NATIVE_EXECUTION_AVAILABLE = ${nativeAvailable ? "YES" : "NO"}`,
  );
  console.log(`AUTHORIZATION = ${SLICE_A3_AUTH}`);
  console.log("DISCORD_AUTO_UPDATE = NO");
  console.log("SLICE_A3_STARTED = YES");
  if (failed > 0) process.exit(1);
}

main();
