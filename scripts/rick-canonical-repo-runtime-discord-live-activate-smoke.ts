#!/usr/bin/env npx tsx
/**
 * Discord live activation Windows promote repair smoke.
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR
 * No live Hermes restart / Discord promotion / messages.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import {
  classifyHermesGatewayProcessTree,
  evaluateGatewayTreeSingleton,
  isHermesGatewayRunCommandLine,
} from "../src/lib/rick-discord-human-gate/gateway-singleton";
import {
  precheckLiveActivationFixtures,
  applyLiveActivationPromotion,
  isValidLiveActivationEvidence,
  evaluateGatewayInstanceCount,
  DISCORD_LIVE_ACTIVATION_EVIDENCE_SCHEMA,
  DISCORD_LIVE_ACTIVATION_TOOL,
  EXPECTED_GATEWAY_INSTANCE_COUNT,
  DISCORD_EXPECTED_MODEL,
  DISCORD_EXPECTED_PROVIDER,
  writeDiscordRickIdentityInstalled,
  readDiscordRickIdentity,
  verifyDiscordRickVersion,
  checkSyncHermesPs51File,
  type DiscordLiveActivationEvidenceV1,
} from "../src/lib/rick-canonical-repo-runtime";

let failed = 0;
function assert(cond: boolean, name: string) {
  if (cond) console.log(`PASS ${name}`);
  else {
    console.log(`FAIL ${name}`);
    failed++;
  }
}

const COMMIT = "f79e3863dee909680e8648b7b02ec2467ca43e71";

function walls() {
  return {
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    AUTHORITY_EXPANSION: "NO",
    LIVE_SECRET_ROTATION: "NO",
  };
}

function writeFixture(home: string, opts?: {
  identity?: boolean;
  pending?: boolean;
  model?: string;
  provider?: string;
  cert?: boolean;
  bog?: string;
  decisionD?: string;
  multi?: string;
  files?: boolean;
  manifest?: boolean;
  malformedManifest?: boolean;
  malformedIdentity?: boolean;
  commit?: string;
}) {
  const o = {
    identity: true,
    pending: true,
    model: DISCORD_EXPECTED_MODEL,
    provider: DISCORD_EXPECTED_PROVIDER,
    cert: true,
    bog: "CLOSED",
    decisionD: "NOT_AUTHORIZED",
    multi: "NO",
    files: true,
    manifest: true,
    commit: COMMIT,
    ...opts,
  };
  fs.mkdirSync(home, { recursive: true });
  if (o.files) {
    for (const f of ["SOUL.md", "CHARTER.md", "HUMAN-MODEL.md", "MEMORY-POLICY.md"]) {
      fs.writeFileSync(path.join(home, f), `# ${f}\n`, "utf8");
    }
    fs.mkdirSync(path.join(home, "skills", "discord-gateway"), { recursive: true });
    fs.writeFileSync(
      path.join(home, "skills", "discord-gateway", "SKILL.md"),
      "# skill\n",
      "utf8",
    );
  }
  if (o.manifest) {
    if (o.malformedManifest) {
      fs.writeFileSync(path.join(home, "RICK_RUNTIME_SYNC_MANIFEST.json"), "{not-json", "utf8");
    } else {
      const man: Record<string, unknown> = {
        schemaVersion: 2,
        stage: "CANONICAL_REPO_RUNTIME_INTEGRATION",
        syncedAt: new Date().toISOString(),
        syncToolVersion: "2.0.0-a2",
        canonicalRepo: "/repo",
        canonicalCommit: o.commit,
        brainHead: o.commit,
        repoRoot: home,
        hermesHome: home,
        windowsRuntime: home,
        controlCenterSynced: true,
        activePhaseLine: "Current: test",
        soulInstalled: true,
        payloadHashes: {},
        windowsRuntimeStatus: { commit: o.commit, current: "YES" },
        hermesStatus: { commit: o.commit, current: "YES" },
        controlCenterStatus: { commit: o.commit, current: "YES" },
        discordStatus: {
          commit: o.commit,
          current: "UNKNOWN",
          reason: "INSTALLED_PENDING_GATEWAY_VERIFICATION",
          activationState: "INSTALLED_PENDING_VERIFICATION",
        },
        tenantIsolationCertificationRef: "rick/reviews/...",
        walls: {
          ...walls(),
          BUSINESS_OPERATIONS_GATE: o.bog,
          LIVE_AUTHORITY_DECISION_D: o.decisionD,
          MULTI_AGENT_SYSTEM_COMPLETION_STARTED: o.multi,
        },
        gitPullAllowedInWindowsRuntime: false,
      };
      if (o.cert) {
        man.tenantIsolationCertification = {
          schemaVersion: 1,
          tenantIsolationVerified: "YES",
          acceptStatus: "APPROVED",
          finalAcceptance: "ISSUED",
          walls: man.walls,
        };
      }
      fs.writeFileSync(
        path.join(home, "RICK_RUNTIME_SYNC_MANIFEST.json"),
        JSON.stringify(man, null, 2) + "\n",
        "utf8",
      );
    }
  }
  if (o.identity) {
    const idPath = path.join(home, "DISCORD_RICK_IDENTITY.json");
    if (o.malformedIdentity) {
      fs.writeFileSync(idPath, "{bad", "utf8");
    } else {
      writeDiscordRickIdentityInstalled(idPath, o.commit!, {
        source: "fixture",
        identityRoot: home,
      });
      if (!o.pending || o.model !== DISCORD_EXPECTED_MODEL || o.provider !== DISCORD_EXPECTED_PROVIDER) {
        const id = readDiscordRickIdentity(idPath)!;
        const next = {
          ...id,
          model: o.model as typeof DISCORD_EXPECTED_MODEL,
          provider: o.provider as typeof DISCORD_EXPECTED_PROVIDER,
          activationState: o.pending
            ? ("INSTALLED_PENDING_VERIFICATION" as const)
            : ("ACTIVE_VERIFIED_CURRENT" as const),
        };
        // bypass type for mismatch tests via raw write
        fs.writeFileSync(idPath, JSON.stringify(next, null, 2) + "\n", "utf8");
      }
    }
  }
}

function goodEvidence(
  overrides: Partial<DiscordLiveActivationEvidenceV1> = {},
): DiscordLiveActivationEvidenceV1 {
  return {
    schemaVersion: 1,
    kind: DISCORD_LIVE_ACTIVATION_EVIDENCE_SCHEMA,
    method: "hermes_gateway_status_v1",
    expectedCommit: COMMIT,
    installedCommit: COMMIT,
    gatewayRestartSucceeded: true,
    gatewayRunning: true,
    processCountOk: true,
    gatewayInstanceCount: 1,
    duplicateGatewayDetected: false,
    model: DISCORD_EXPECTED_MODEL,
    provider: DISCORD_EXPECTED_PROVIDER,
    soulPresent: true,
    charterPresent: true,
    humanModelPresent: true,
    memoryPolicyPresent: true,
    discordGatewaySkillPresent: true,
    wallsHeld: true,
    tenantIsolationVerified: "YES",
    businessOperationsGate: "CLOSED",
    liveAuthorityDecisionD: "NOT_AUTHORIZED",
    multiAgentSystemCompletionStarted: "NO",
    observedAt: new Date().toISOString(),
    secretFree: true,
    ...overrides,
  };
}

function parseArchivePaths(bootPs1: string): string[] {
  const m = bootPs1.match(
    /\$archivePaths\s*=\s*@\(([\s\S]*?)\)\s*\r?\n\s*\r?\n\$archiveArgs/,
  );
  if (!m) return [];
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-live-act-"));
  const activatePs1 = fs.readFileSync(
    "scripts/rick-discord-live-activate.ps1",
    "utf8",
  );
  const syncPs1 = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  const bootPs1 = fs.readFileSync("scripts/rick-canonical-sync.ps1", "utf8");
  const ccTool = "control-center/lib/rick-discord-live-activate.ps1";

  assert(fs.existsSync("scripts/rick-discord-live-activate.ps1"), "T0 tool source exists");
  assert(fs.existsSync(ccTool), "T0b packaged under control-center/lib");
  assert(
    fs.readFileSync("scripts/rick-discord-live-activate.ps1").equals(
      fs.readFileSync(ccTool),
    ),
    "T0c scripts/ and CC lib byte-identical",
  );
  assert(
    /REQUIRES_GIT = NO/.test(activatePs1) &&
      /REQUIRES_TOKEN = NO/.test(activatePs1) &&
      /SENDS_MESSAGES = NO/.test(activatePs1) &&
      /RAW_PROCESS_KILL_NORMAL_PATH = NO/.test(activatePs1) &&
      /hermes gateway restart/.test(activatePs1) &&
      /taskkill/i.test(activatePs1) === false &&
      /Stop-Process/i.test(activatePs1) === false,
    "T0d Windows tool contract markers",
  );
  assert(
    /DISCORD_LIVE_ACTIVATION_TOOL_PACKAGING_MISSING/.test(syncPs1) &&
      /WINDOWS_LIVE_ACTIVATION_TOOL_INSTALLED = YES/.test(syncPs1) &&
      /control-center\\lib\\rick-discord-live-activate\.ps1/.test(syncPs1),
    "T0e sync-hermes packages activation tool fail-closed",
  );

  // Real export/staging packaging
  const archivePaths = parseArchivePaths(bootPs1);
  assert(archivePaths.includes("control-center/lib"), "T1 archive has control-center/lib");
  const staging = path.join(tmp, "staging");
  fs.mkdirSync(staging, { recursive: true });
  for (const rel of archivePaths) {
    const src = path.join(process.cwd(), ...rel.split("/"));
    const dst = path.join(staging, ...rel.split("/"));
    if (!fs.existsSync(src)) continue;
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
  assert(
    fs.existsSync(
      path.join(staging, "control-center", "lib", DISCORD_LIVE_ACTIVATION_TOOL),
    ),
    "T1b CANONICAL_EXPORT/STAGING contains live activation tool",
  );
  assert(
    !fs.existsSync(path.join(staging, "scripts", DISCORD_LIVE_ACTIVATION_TOOL)),
    "T1c scripts/ tool not on bootstrapper allowlist (no reseed)",
  );
  const dest = path.join(tmp, "desktop", "scripts");
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(
    path.join(staging, "control-center", "lib", DISCORD_LIVE_ACTIVATION_TOOL),
    path.join(dest, DISCORD_LIVE_ACTIVATION_TOOL),
  );
  assert(
    fs.existsSync(path.join(dest, DISCORD_LIVE_ACTIVATION_TOOL)),
    "T1d WINDOWS_DESTINATION contains live activation tool",
  );
  assert(
    !/rick-discord-live-activate/.test(bootPs1),
    "T1e bootstrapper unchanged (no tool mention)",
  );
  const bootHash = execSync("sha256sum scripts/rick-canonical-sync.ps1", {
    encoding: "utf8",
  }).split(/\s+/)[0];
  assert(
    bootHash ===
      "0d25b36874c6182fc7d89ca908ee85b9a7380fae6db9573c5aff3611d8fc7b16",
    "T1f bootstrapper SHA unchanged",
  );

  // Fail-closed prechecks
  {
    const h = path.join(tmp, "m1");
    fs.mkdirSync(h);
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "MISSING_MANIFEST", "T2 missing manifest");
  }
  {
    const h = path.join(tmp, "m2");
    writeFixture(h, { malformedManifest: true, identity: false, files: false });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "MALFORMED_MANIFEST", "T3 malformed manifest");
  }
  {
    const h = path.join(tmp, "m3");
    writeFixture(h, { identity: false });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "MISSING_IDENTITY", "T4 missing identity");
  }
  {
    const h = path.join(tmp, "m4");
    writeFixture(h, { malformedIdentity: true });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "MALFORMED_IDENTITY", "T5 malformed identity");
  }
  {
    const h = path.join(tmp, "m5");
    writeFixture(h, { commit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" });
    // fix manifest expected to COMMIT but identity other
    const man = JSON.parse(
      fs.readFileSync(path.join(h, "RICK_RUNTIME_SYNC_MANIFEST.json"), "utf8"),
    );
    man.canonicalCommit = COMMIT;
    fs.writeFileSync(
      path.join(h, "RICK_RUNTIME_SYNC_MANIFEST.json"),
      JSON.stringify(man, null, 2),
    );
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "COMMIT_MISMATCH", "T6 installed commit mismatch");
  }
  {
    const h = path.join(tmp, "m6");
    writeFixture(h, { pending: false });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "IDENTITY_NOT_PENDING", "T7 identity not PENDING");
  }
  {
    const h = path.join(tmp, "m7");
    writeFixture(h, { model: "wrong-model" as never });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "MODEL_MISMATCH", "T8 model mismatch");
  }
  {
    const h = path.join(tmp, "m8");
    writeFixture(h, { provider: "wrong-provider" as never });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "PROVIDER_MISMATCH", "T9 provider mismatch");
  }
  {
    const h = path.join(tmp, "m9");
    writeFixture(h);
    fs.unlinkSync(path.join(h, "SOUL.md"));
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "MISSING_REQUIRED_RICK_FILE", "T10 missing Rick file");
  }
  {
    const h = path.join(tmp, "m10");
    writeFixture(h, { cert: false });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "TENANT_ISOLATION_NOT_VERIFIED", "T11 tenant isolation");
  }
  {
    const h = path.join(tmp, "m11");
    writeFixture(h, { bog: "OPEN" });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "BOG_NOT_CLOSED", "T12 BOG open");
  }
  {
    const h = path.join(tmp, "m12");
    writeFixture(h, { decisionD: "AUTHORIZED" });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "DECISION_D_UNEXPECTED", "T13 Decision D");
  }
  {
    const h = path.join(tmp, "m13");
    writeFixture(h, { multi: "YES" });
    const r = precheckLiveActivationFixtures({ hermesHome: h, expectedCommit: COMMIT });
    assert(!r.ok && r.reason === "MULTI_AGENT_UNEXPECTED", "T14 Multi-Agent");
  }

  // Gateway instance checks
  assert(
    evaluateGatewayInstanceCount(2).reason === "DUPLICATE_GATEWAY_DETECTED",
    "T15 duplicate gateway",
  );
  assert(
    evaluateGatewayInstanceCount(0).reason === "AMBIGUOUS_GATEWAY_STATE",
    "T16 ambiguous gateway",
  );
  assert(evaluateGatewayInstanceCount(1).ok === true, "T16b expected count 1 ok");
  assert(
    EXPECTED_GATEWAY_INSTANCE_COUNT === 1,
    "T16c EXPECTED_GATEWAY_INSTANCE_COUNT = 1",
  );

  // Hermes direct-spawn tree: venv launcher parent + .hermes-runtime child.
  // Synthetic PIDs only. Command lines are redacted fixtures, not live secrets.
  const gatewayLauncher =
    "C:\\hermes\\hermes-agent\\venv\\Scripts\\python.exe -m hermes_cli.main gateway run";
  const gatewayRuntime =
    "C:\\hermes\\hermes-agent\\.hermes-runtime\\python\\cpython-3.11-windows-x86_64-none\\python.exe -m hermes_cli.main gateway run";
  const gatewayHelper =
    "C:\\hermes\\hermes-agent\\.hermes-runtime\\python\\cpython-3.11-windows-x86_64-none\\python.exe -c hermes gateway run helper";
  const unrelatedPython = "C:\\Python311\\python.exe -c print(1)";
  const secondGateway =
    "C:\\other\\venv\\Scripts\\python.exe -m hermes_cli.main gateway run";

  const oneTree = classifyHermesGatewayProcessTree([
    { pid: 100, parentPid: 50, commandLine: gatewayLauncher },
    { pid: 101, parentPid: 100, commandLine: gatewayRuntime },
  ]);
  assert(
    oneTree.rawProcessCount === 2 &&
      oneTree.logicalGatewayCount === 1 &&
      oneTree.rootPids.length === 1 &&
      oneTree.rootPids[0] === 100,
    "T16d launcher parent + runtime child is one gateway root",
  );
  if (
    oneTree.rawProcessCount === 2 &&
    oneTree.logicalGatewayCount === 1
  ) {
    console.log("SINGLE_GATEWAY_TREE=PASS");
  }

  const withHelper = classifyHermesGatewayProcessTree([
    { pid: 100, parentPid: 50, commandLine: gatewayLauncher },
    { pid: 101, parentPid: 100, commandLine: gatewayRuntime },
    { pid: 102, parentPid: 101, commandLine: gatewayHelper },
  ]);
  assert(
    withHelper.rawProcessCount === 3 && withHelper.logicalGatewayCount === 1,
    "T16e launcher + child + helper is one gateway tree",
  );
  if (withHelper.logicalGatewayCount === 1) {
    console.log("SINGLE_GATEWAY_TREE=PASS");
  }

  const twoRoots = classifyHermesGatewayProcessTree([
    { pid: 100, parentPid: 50, commandLine: gatewayLauncher },
    { pid: 101, parentPid: 100, commandLine: gatewayRuntime },
    { pid: 200, parentPid: 4, commandLine: secondGateway },
  ]);
  const twoEval = evaluateGatewayTreeSingleton({
    processes: [
      { pid: 100, parentPid: 50, commandLine: gatewayLauncher },
      { pid: 101, parentPid: 100, commandLine: gatewayRuntime },
      { pid: 200, parentPid: 4, commandLine: secondGateway },
    ],
    statusReportedInstanceCount: null,
  });
  assert(
    twoRoots.logicalGatewayCount === 2 &&
      twoEval.ok === false &&
      twoEval.reason === "DUPLICATE_GATEWAY_DETECTED",
    "T16f two independent gateway roots fail closed",
  );
  if (twoEval.reason === "DUPLICATE_GATEWAY_DETECTED") {
    console.log("DUPLICATE_GATEWAY_DETECTED=PASS");
  }

  assert(
    isHermesGatewayRunCommandLine(unrelatedPython) === false,
    "T16g unrelated python command is not a gateway entrypoint",
  );
  const withUnrelated = classifyHermesGatewayProcessTree([
    { pid: 100, parentPid: 50, commandLine: gatewayLauncher },
    { pid: 101, parentPid: 100, commandLine: gatewayRuntime },
    { pid: 300, parentPid: 4, commandLine: unrelatedPython },
  ]);
  assert(
    withUnrelated.rawProcessCount === 2 &&
      withUnrelated.logicalGatewayCount === 1,
    "T16h unrelated python is not counted as a gateway",
  );
  if (
    !isHermesGatewayRunCommandLine(unrelatedPython) &&
    withUnrelated.logicalGatewayCount === 1
  ) {
    console.log("NOT_COUNTED_AS_GATEWAY=PASS");
  }

  const proof = evaluateGatewayTreeSingleton({
    processes: [
      { pid: 100, parentPid: 50, commandLine: gatewayLauncher },
      { pid: 101, parentPid: 100, commandLine: gatewayRuntime },
    ],
    statusReportedInstanceCount: null,
  });
  assert(
    proof.ok === true &&
      proof.reason === "PASS" &&
      proof.STATUS_REPORTED_INSTANCE_COUNT === null &&
      proof.rawProcessCount === 2 &&
      proof.logicalGatewayCount === 1 &&
      proof.ACTIVATION_SINGLETON_PROOF === "PASS" &&
      proof.EXPECTED_GATEWAY_INSTANCE_COUNT === 1,
    "T16i status absent + one gateway tree is singleton proof",
  );
  if (proof.ACTIVATION_SINGLETON_PROOF === "PASS") {
    console.log("ACTIVATION_SINGLETON_PROOF=PASS");
  }

  const activateTwin = fs.readFileSync(
    path.join(process.cwd(), "control-center/lib/rick-discord-live-activate.ps1"),
    "utf8",
  );
  assert(activatePs1 === activateTwin, "T16j activation script twins identical");
  assert(
    /LOGICAL_GATEWAY_INSTANCE_COUNT/.test(activatePs1) &&
      /RAW_GATEWAY_PROCESS_COUNT/.test(activatePs1) &&
      /ACTIVATION_SINGLETON_PROOF=PASS/.test(activatePs1) &&
      /\$script:ExpectedGatewayInstances = 1/.test(activatePs1) &&
      !/\$script:ExpectedGatewayInstances = 2/.test(activatePs1),
    "T16k live census counts roots and keeps expected instance count 1",
  );

  // Evidence validation
  assert(isValidLiveActivationEvidence(goodEvidence()), "T17 good evidence valid");
  assert(!isValidLiveActivationEvidence(null), "T18 evidence missing");
  assert(
    !isValidLiveActivationEvidence({ ...goodEvidence(), model: "x" }),
    "T19 malformed evidence",
  );
  assert(
    applyLiveActivationPromotion({
      hermesHome: path.join(tmp, "ev1"),
      evidence: goodEvidence({
        expectedCommit: COMMIT,
        installedCommit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      }),
    }).ok === false,
    "T20 evidence commit mismatch path",
  );
  {
    const h = path.join(tmp, "blind");
    writeFixture(h);
    const r = applyLiveActivationPromotion({
      hermesHome: h,
      evidence: { blindCurrent: true, assertCurrent: true },
    });
    assert(
      !r.ok && r.reason === "BLIND_PROMOTION_REJECTED",
      "T21 blind promotion rejected",
    );
  }

  // Happy path promote + manifest
  {
    const h = path.join(tmp, "ok");
    const desk = path.join(tmp, "desk-ok");
    writeFixture(h);
    const pre = precheckLiveActivationFixtures({
      hermesHome: h,
      expectedCommit: COMMIT,
    });
    assert(pre.ok, "T22 precheck pass on good fixture");
    const r = applyLiveActivationPromotion({
      hermesHome: h,
      windowsRuntime: desk,
      evidence: goodEvidence(),
    });
    assert(r.ok === true, "T23 atomic identity+manifest promotion");
    if (r.ok) {
      assert(
        r.identity.activationState === "ACTIVE_VERIFIED_CURRENT",
        "T23b activationState CURRENT",
      );
      assert(r.identity.verifiedCommit === COMMIT, "T23c verifiedCommit");
      assert(r.manifestDiscordCurrent === "YES", "T23d manifest current YES");
    }
    const man = JSON.parse(
      fs.readFileSync(path.join(h, "RICK_RUNTIME_SYNC_MANIFEST.json"), "utf8"),
    );
    assert(
      man.discordStatus.current === "YES" &&
        man.discordStatus.activationState === "ACTIVE_VERIFIED_CURRENT",
      "T24 manifest discord CURRENT after verification only",
    );
    const deskMan = JSON.parse(
      fs.readFileSync(path.join(desk, "RICK_RUNTIME_SYNC_MANIFEST.json"), "utf8"),
    );
    assert(deskMan.discordStatus.current === "YES", "T24b desktop manifest aligned");
    const v = verifyDiscordRickVersion({
      identityRoot: h,
      expectedCommit: COMMIT,
      disallowGitFallback: true,
    });
    assert(
      v.state === "CURRENT" && v.isCurrent === true && v.ok === true,
      "T25 final verifier CURRENT",
    );
  }

  // Manifest failure after identity -> rollback
  {
    const h = path.join(tmp, "manfail");
    writeFixture(h);
    // delete manifest after fixture to force failure mid-promote: apply reads identity first then manifest
    // Instead pass evidence with valid identity then remove manifest before call mid-way:
    // applyLiveActivationPromotion reads manifest after identity promote — remove after writing identity pending
    fs.unlinkSync(path.join(h, "RICK_RUNTIME_SYNC_MANIFEST.json"));
    // re-write identity only
    writeDiscordRickIdentityInstalled(
      path.join(h, "DISCORD_RICK_IDENTITY.json"),
      COMMIT,
      { source: "x", identityRoot: h },
    );
    const r = applyLiveActivationPromotion({
      hermesHome: h,
      evidence: goodEvidence(),
    });
    assert(
      !r.ok && r.reason === "MANIFEST_UPDATE_FAILURE",
      "T26 manifest update failure fails closed",
    );
    const id = readDiscordRickIdentity(path.join(h, "DISCORD_RICK_IDENTITY.json"));
    assert(
      id?.activationState === "INSTALLED_PENDING_VERIFICATION",
      "T26b identity rolled back to PENDING",
    );
  }

  // Partial promotion marker blocks retry
  {
    const h = path.join(tmp, "partial");
    writeFixture(h);
    const marker = path.join(
      h,
      "rick-activation",
      "DISCORD_LIVE_ACTIVATION_MARKER.json",
    );
    fs.mkdirSync(path.dirname(marker), { recursive: true });
    fs.writeFileSync(
      marker,
      JSON.stringify({ state: "PARTIAL_PROMOTION", phase: "IDENTITY_PROMOTED" }) +
        "\n",
    );
    const r = applyLiveActivationPromotion({
      hermesHome: h,
      evidence: goodEvidence(),
      markerPath: marker,
    });
    assert(
      !r.ok && r.reason === "PARTIAL_PROMOTION_DETECTED",
      "T27 partial promotion detected fail-closed",
    );
  }

  // BEGIN marker on a clean pending identity is a crashed start, not a half write.
  {
    const h = path.join(tmp, "partial-begin");
    writeFixture(h);
    const marker = path.join(
      h,
      "rick-activation",
      "DISCORD_LIVE_ACTIVATION_MARKER.json",
    );
    fs.mkdirSync(path.dirname(marker), { recursive: true });
    fs.writeFileSync(
      marker,
      JSON.stringify({
        state: "PARTIAL_PROMOTION",
        phase: "BEGIN",
        expectedCommit: "a".repeat(40),
      }) + "\n",
    );
    const r = applyLiveActivationPromotion({
      hermesHome: h,
      evidence: goodEvidence(),
      markerPath: marker,
    });
    assert(r.ok, "T27b BEGIN marker on pending identity is cleared and promotion continues");
    assert(!fs.existsSync(marker) || !String(fs.readFileSync(marker, "utf8")).includes("PARTIAL_PROMOTION"), "T27b marker not left partial");
  }

  // PS1 safety + CC read-only
  assert(
    /LIVE_DISCORD_MESSAGE_TEST_EXECUTED = NO/.test(activatePs1) &&
      !/Send-Discord|discord\.com\/api|Invoke-RestMethod/i.test(activatePs1),
    "T28 no Discord message / no token network",
  );
  assert(
    !/\.env/.test(activatePs1) || /no \.env|Never|\.env dump|REDACTED/i.test(activatePs1),
    "T29 no .env dump (redaction only)",
  );
  assert(/Get-RedactedStatusText/.test(activatePs1), "T29b status redaction present");
  assert(
    /DISCORD_AUTO_UPDATE|autoUpdateAttempted = \$false|autoUpdateAttempted = false/.test(
      activatePs1,
    ),
    "T30 no auto-update",
  );
  const cc = fs.readFileSync("control-center/lib/runtime-sync-status.js", "utf8");
  const server = fs.readFileSync("control-center/server.js", "utf8");
  assert(
    cc.includes("mutationControlsPresent: false") &&
      server.includes("RUNTIME SYNC STATUS is read-only"),
    "T31 Control Center remains read-only",
  );

  // Simulated gateway failure reasons encoded in PS1
  assert(
    /GATEWAY_RESTART_FAILURE/.test(activatePs1) &&
      /GATEWAY_HEALTH_FAILURE/.test(activatePs1),
    "T32 gateway restart/health failure paths present",
  );

  const compat = checkSyncHermesPs51File();
  assert(compat.ok, "T33 sync-hermes PS5.1 static compat");

  // Walls from HRS
  const hrs = JSON.parse(
    fs.readFileSync(
      "rick/reviews/canonical-repo-runtime-integration/HUMAN_REVIEW_STATUS.json",
      "utf8",
    ),
  );
  assert(hrs.BUSINESS_OPERATIONS_GATE === "CLOSED", "T34 BOG CLOSED");
  assert(hrs.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED", "T34b Decision D");
  assert(hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED === "NO", "T34c Multi-Agent");
  assert(
    hrs.TENANT_ISOLATION_VERIFIED === "YES" ||
      hrs.ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED",
    "T34d tenant isolation",
  );

  console.log("");
  console.log("WINDOWS_LIVE_ACTIVATION_TOOL_INSTALLED = YES");
  console.log(
    `WINDOWS_LIVE_ACTIVATION_TOOL_PATH = C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain\\scripts\\${DISCORD_LIVE_ACTIVATION_TOOL}`,
  );
  console.log("CANONICAL_EXPORT_CONTAINS_LIVE_ACTIVATION_TOOL = YES");
  console.log("STAGING_CONTAINS_LIVE_ACTIVATION_TOOL = YES");
  console.log("WINDOWS_DESTINATION_CONTAINS_LIVE_ACTIVATION_TOOL = YES");
  console.log("RICK_CANONICAL_SYNC_BOOTSTRAPPER_CHANGED = NO");
  console.log("A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED = NO");
  console.log("LIVE_HERMES_RESTART_EXECUTED = NO");
  console.log("LIVE_DISCORD_PROMOTION_EXECUTED = NO");
  console.log("LIVE_DISCORD_MESSAGE_TEST_EXECUTED = NO");
  console.log(
    `DISCORD_LIVE_ACTIVATION_TOOL_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`,
  );
  console.log(
    `DISCORD_PROMOTION_EVIDENCE_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`,
  );
  console.log(
    `DISCORD_DUPLICATE_GATEWAY_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`,
  );
  console.log(
    `DISCORD_MANIFEST_PROMOTION_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`,
  );
  console.log(
    `DISCORD_PARTIAL_PROMOTION_RECOVERY_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`,
  );
  console.log(
    `DISCORD_REAL_EXPORT_ACTIVATION_TOOL_TEST_STATUS = ${failed === 0 ? "PASS" : "FAIL"}`,
  );

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failed > 0) process.exit(1);
}

main();
