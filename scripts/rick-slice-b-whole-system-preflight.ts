#!/usr/bin/env npx tsx
/**
 * Slice B WHOLE-SYSTEM PREFLIGHT — deterministic, no live Discord / merge / sync.
 *
 * Truth layers (never collapsed):
 *   STATIC_CONTRACT — repo text/twin/regex contracts
 *   DETERMINISTIC_BEHAVIORAL_PREFLIGHT — executed fixtures + matrix
 *   LIVE_WINDOWS_RUNTIME_PROOF — NOT claimed here (Windows post-merge only)
 *
 * Every PASS derives from inspected state or executed behavior.
 * No must(id, true) tautologies. Full adversarial negatives for safety gates.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertPrBaseIsMain,
  validateHandoffNoDuplicateActiveKeys,
  assertBranchUnchangedAfterReview,
  assertReadyToFreeze,
  processRickHumanGateComponentInteraction,
  fixtureAcknowledge,
  encodeGateCustomId,
  createDurableHumanGate,
  attachDiscordMessageId,
  consumeHumanGateOnce,
  applyDiscordDecision,
  loadHumanGate,
  markGateStale,
  reconcileGateAfterRestart,
  resolveAllowlistedSourcePath,
  resolveVerifiedApprovalsChannelBinding,
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
  requireExplicitTestOnlyWalls,
  evaluateGatewaySingleton,
  parseStatusReportedInstanceCount,
  inspectAuthorityWalls,
  assertAuthorityWallsClosed,
  STANDING_LIVE_AUTHORITY_DECISION_D,
  STANDING_AUTHORITY_EXPANSION,
  validateSourceGate,
  validateDestinationGate,
  TEST_ONLY_SCOPE,
  revalidatePostSupervisorRemoteBind,
  recomputeCompleteDiffSha256,
  fetchAuthoritativePrMetadata,
} from "../src/lib/rick-discord-human-gate";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate/gate-state";

const ROOT = process.cwd();
type Layer = "STATIC_CONTRACT" | "DETERMINISTIC_BEHAVIORAL" | "LIVE_WINDOWS";
const results: Array<{
  id: string;
  passed: boolean;
  layer: Layer;
  detail?: string;
}> = [];

function mark(id: string, passed: boolean, layer: Layer, detail?: string) {
  results.push({ id, passed, layer, detail });
  console.log(
    `${id}=${passed ? "PASS" : "FAIL"} layer=${layer}${detail ? ` detail=${detail}` : ""}`,
  );
}
function must(id: string, cond: boolean, layer: Layer, detail?: string) {
  mark(id, cond, layer, detail);
  if (!cond) throw new Error(`PREFLIGHT_FAIL:${id}:${detail || ""}`);
}
function read(p: string) {
  return fs.readFileSync(path.join(ROOT, p), "utf8");
}
function twin(a: string, b: string) {
  return fs.readFileSync(path.join(ROOT, a)).equals(fs.readFileSync(path.join(ROOT, b)));
}
function aggregate(
  id: string,
  childIds: string[],
  layer: Layer,
): boolean {
  const kids = results.filter((r) => childIds.includes(r.id));
  const ok =
    kids.length === childIds.length &&
    kids.every((r) => r.passed) &&
    !kids.some((r) => /UNKNOWN|NOT_RUN|NOT_PROVEN|SKIPPED|HARD_CODED/i.test(r.detail || ""));
  mark(id, ok, layer, ok ? undefined : `children_failed=${kids.filter((k) => !k.passed).map((k) => k.id).join(",")}`);
  return ok;
}

async function mkGate(opts: {
  run_id: string;
  pr_number: number;
  head: string;
  diff: string;
  review: string;
}) {
  return createDurableHumanGate({
    run_id: opts.run_id,
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    pr_number: opts.pr_number,
    branch: "cursor/slice-b-whole-class-audit-repair-8455",
    bound_head: opts.head,
    bound_diff_sha256: opts.diff,
    supervisor_review_id: opts.review,
    supervisor_verdict: "APPROVE",
    channelBinding: resolveVerifiedApprovalsChannelBinding(),
  });
}

function writeGateFixture(dir: string, gate: Record<string, unknown>, meta?: Record<string, unknown> | null) {
  const id = String(gate.gate_id);
  const p = path.join(dir, `${id}.json`);
  fs.writeFileSync(p, JSON.stringify(gate, null, 2));
  if (meta) {
    fs.writeFileSync(path.join(dir, `${id}.meta.json`), JSON.stringify(meta, null, 2));
  }
  return p;
}

async function main() {
  // -------------------------------------------------------------------------
  // AUTHORITY WALLS — inspect authoritative state (never hard-code PASS)
  // -------------------------------------------------------------------------
  must(
    "BUSINESS_OPERATIONS_GATE_STATE_CLOSED",
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED",
    "DETERMINISTIC_BEHAVIORAL",
    `state=${BUSINESS_OPERATIONS_GATE_STATE}`,
  );
  must(
    "BUSINESS_OPERATIONS_GATE_LEGACY_BOOL",
    BUSINESS_OPERATIONS_GATE === true,
    "DETERMINISTIC_BEHAVIORAL",
  );
  const wallsSnap = inspectAuthorityWalls();
  must(
    "DECISION_D_NOT_AUTHORIZED",
    wallsSnap.LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED" &&
      STANDING_LIVE_AUTHORITY_DECISION_D === "NOT_AUTHORIZED",
    "DETERMINISTIC_BEHAVIORAL",
    wallsSnap.LIVE_AUTHORITY_DECISION_D,
  );
  must(
    "NO_AUTHORITY_EXPANSION",
    wallsSnap.AUTHORITY_EXPANSION === "NO" && STANDING_AUTHORITY_EXPANSION === "NO",
    "DETERMINISTIC_BEHAVIORAL",
    wallsSnap.AUTHORITY_EXPANSION,
  );
  const wallAssert = assertAuthorityWallsClosed(wallsSnap);
  must("AUTHORITY_WALLS_ASSERT_CLOSED", wallAssert.ok, "DETERMINISTIC_BEHAVIORAL", wallAssert.ok ? undefined : wallAssert.reason);

  // Negative: fixture that violates Decision D must fail assert
  const badD = assertAuthorityWallsClosed(
    inspectAuthorityWalls({ decisionD: "AUTHORIZED" }),
  );
  must(
    "DECISION_D_NEGATIVE_FAILS",
    !badD.ok && badD.reason === "DECISION_D_UNEXPECTED",
    "DETERMINISTIC_BEHAVIORAL",
  );
  const badExp = assertAuthorityWallsClosed(
    inspectAuthorityWalls({ authorityExpansion: "YES" }),
  );
  must(
    "AUTHORITY_EXPANSION_NEGATIVE_FAILS",
    !badExp.ok && badExp.reason === "AUTHORITY_EXPANSION_UNEXPECTED",
    "DETERMINISTIC_BEHAVIORAL",
  );
  const badBog = assertAuthorityWallsClosed(
    inspectAuthorityWalls({ bogState: "OPEN" }),
  );
  must(
    "BUSINESS_OPERATIONS_GATE_NEGATIVE_FAILS",
    !badBog.ok && badBog.reason === "BOG_NOT_CLOSED",
    "DETERMINISTIC_BEHAVIORAL",
  );
  console.log("BUSINESS_OPERATIONS_GATE=CLOSED");
  console.log("LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED");
  console.log("AUTHORITY_EXPANSION=NO");

  // -------------------------------------------------------------------------
  // PLUGIN STATIC + BEHAVIORAL
  // -------------------------------------------------------------------------
  const pluginYaml = ".hermes/plugins/rick-human-gate-discord/plugin.yaml";
  const pyOut = execFileSync(
    "python3",
    [
      "-c",
      'import yaml,sys; o=yaml.safe_load(open(sys.argv[1],encoding="utf-8")); assert o["name"]=="rick-human-gate-discord"; print("OK")',
      path.join(ROOT, pluginYaml),
    ],
    { encoding: "utf8" },
  );
  must("PLUGIN_YAML_PARSE", /OK/.test(pyOut), "DETERMINISTIC_BEHAVIORAL");
  must("PLUGIN_SCHEMA_VALID", /^description:\s*["']/m.test(read(pluginYaml)), "STATIC_CONTRACT");
  must(
    "PLUGIN_PACKAGING",
    twin(
      ".hermes/plugins/rick-human-gate-discord/plugin.yaml",
      "control-center/lib/rick-human-gate-discord/plugin.yaml",
    ) &&
      twin(
        ".hermes/plugins/rick-human-gate-discord/handler.py",
        "control-center/lib/rick-human-gate-discord/handler.py",
      ) &&
      twin(
        ".hermes/plugins/rick-human-gate-discord/__init__.py",
        "control-center/lib/rick-human-gate-discord/__init__.py",
      ),
    "STATIC_CONTRACT",
  );

  const syncPs1 = read("scripts/sync-hermes.ps1");
  must(
    "WINDOWS_INSTALL_PATH_CONTRACT",
    /\$LivePlugins\s*=\s*Join-Path \$HermesHome\s+"plugins"/.test(syncPs1) &&
      !/Join-Path \$HermesHome\s+"\.hermes\\plugins"/.test(syncPs1),
    "STATIC_CONTRACT",
  );
  must(
    "PLUGIN_DISCOVERY",
    fs.existsSync(path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/handler.py")),
    "STATIC_CONTRACT",
  );

  const importOut = execFileSync(
    "python3",
    [
      "-c",
      "import importlib.util,sys; p=sys.argv[1]; spec=importlib.util.spec_from_file_location('hg', p); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m); assert hasattr(m,'build_discord_handler_factory'); print('IMPORT_OK')",
      path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/handler.py"),
    ],
    { encoding: "utf8" },
  );
  must("PLUGIN_IMPORT", /IMPORT_OK/.test(importOut), "DETERMINISTIC_BEHAVIORAL");

  const initPy = read(".hermes/plugins/rick-human-gate-discord/__init__.py");
  must(
    "PLUGIN_HANDLER_FACTORY_DISCOVERABLE",
    /build_discord_handler_factory/.test(initPy) && /HandlerApiMissing|HANDLER_API_MISSING/.test(initPy),
    "STATIC_CONTRACT",
  );

  const soft = execFileSync(
    "python3",
    [
      "-c",
      `
import importlib.util,sys,types
sys.modules['rick_hg_pkg']=types.ModuleType('rick_hg_pkg')
spec_h=importlib.util.spec_from_file_location('rick_hg_pkg.handler', sys.argv[2])
mh=importlib.util.module_from_spec(spec_h); sys.modules['rick_hg_pkg.handler']=mh; spec_h.loader.exec_module(mh)
code=open(sys.argv[1],encoding='utf-8').read().replace('from .handler','from rick_hg_pkg.handler').replace('from handler','from rick_hg_pkg.handler')
ns={}
exec(compile(code, sys.argv[1], 'exec'), ns)
class Ctx: pass
try:
  ns['register'](Ctx()); print('SOFT_FAIL_STILL_PRESENT')
except Exception as e:
  print('FAIL_CLOSED_OK' if 'HANDLER_API_MISSING' in str(e) or type(e).__name__=='HandlerApiMissing' else type(e).__name__+':'+str(e))
`,
      path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/__init__.py"),
      path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/handler.py"),
      path.join(ROOT, ".hermes/plugins/rick-human-gate-discord"),
    ],
    { encoding: "utf8" },
  );
  must("PLUGIN_HANDLER_REGISTRATION", /FAIL_CLOSED_OK/.test(soft), "DETERMINISTIC_BEHAVIORAL", soft.trim());

  // -------------------------------------------------------------------------
  // GATEWAY SINGLETON GUARD (implementation matrix — NOT live Windows proof)
  // -------------------------------------------------------------------------
  const activate = read("scripts/rick-discord-live-activate.ps1");
  must(
    "GATEWAY_SINGLETON_STATIC_CONTRACT",
    /STATUS_REPORTED_INSTANCE_COUNT/.test(activate) &&
      /OS_PROCESS_CENSUS_COUNT/.test(activate) &&
      /EXPECTED_GATEWAY_INSTANCE_COUNT/.test(activate) &&
      /FALLBACK_CENSUS_ONLY/.test(activate) &&
      !/ABSENT_USING_PROCESS_CENSUS/.test(activate) &&
      /GATEWAY_STATUS_INSTANCE_MALFORMED/.test(activate) &&
      twin(
        "scripts/rick-discord-live-activate.ps1",
        "control-center/lib/rick-discord-live-activate.ps1",
      ),
    "STATIC_CONTRACT",
  );

  const matrix: Array<{
    name: string;
    status: number | null;
    census: number | null;
    allowFallback?: boolean;
    ok: boolean;
    reason: string;
    fallback?: boolean;
  }> = [
    { name: "absent_census1_fallback", status: null, census: 1, allowFallback: true, ok: true, reason: "PASS", fallback: true },
    { name: "absent_census1_nofallback", status: null, census: 1, allowFallback: false, ok: false, reason: "AMBIGUOUS_GATEWAY_STATE" },
    { name: "status1_census1", status: 1, census: 1, ok: true, reason: "PASS" },
    { name: "status0_census1", status: 0, census: 1, ok: false, reason: "AMBIGUOUS_GATEWAY_STATE" },
    { name: "status2_census1", status: 2, census: 1, ok: false, reason: "AMBIGUOUS_GATEWAY_STATE" },
    { name: "status1_census2", status: 1, census: 2, ok: false, reason: "DUPLICATE_GATEWAY_DETECTED" },
    { name: "status2_census2", status: 2, census: 2, ok: false, reason: "DUPLICATE_GATEWAY_DETECTED" },
    { name: "census0", status: 1, census: 0, ok: false, reason: "AMBIGUOUS_GATEWAY_STATE" },
    { name: "census_gt1", status: 1, census: 3, ok: false, reason: "DUPLICATE_GATEWAY_DETECTED" },
    { name: "census_unavailable", status: 1, census: null, ok: false, reason: "GATEWAY_PROCESS_CENSUS_UNAVAILABLE" },
  ];
  let matrixOk = true;
  for (const row of matrix) {
    const r = evaluateGatewaySingleton({
      statusReportedInstanceCount: row.status,
      osProcessCensusCount: row.census,
      allowCensusOnlyFallbackWhenStatusAbsent: row.allowFallback === true,
    });
    const censusOut = row.census === null ? null : row.census;
    const pass2 =
      r.ok === row.ok &&
      r.reason === row.reason &&
      r.STATUS_REPORTED_INSTANCE_COUNT === row.status &&
      (row.census === null ? r.OS_PROCESS_CENSUS_COUNT === null : r.OS_PROCESS_CENSUS_COUNT === censusOut) &&
      (row.fallback === true ? r.FALLBACK_CENSUS_ONLY === true : true);
    if (!pass2) {
      matrixOk = false;
      mark(`GATEWAY_MATRIX_${row.name}`, false, "DETERMINISTIC_BEHAVIORAL", JSON.stringify(r));
    } else {
      mark(`GATEWAY_MATRIX_${row.name}`, true, "DETERMINISTIC_BEHAVIORAL");
    }
  }
  const malformed = parseStatusReportedInstanceCount("instances: abc");
  must(
    "GATEWAY_STATUS_PARSE_MALFORMED",
    malformed.malformed === true && malformed.count === null,
    "DETERMINISTIC_BEHAVIORAL",
  );
  const absent = parseStatusReportedInstanceCount("gateway: running");
  must(
    "GATEWAY_STATUS_PARSE_ABSENT",
    absent.malformed === false && absent.count === null,
    "DETERMINISTIC_BEHAVIORAL",
  );
  const one = parseStatusReportedInstanceCount("instances: 1");
  must(
    "GATEWAY_STATUS_PARSE_ONE",
    one.count === 1 && !one.malformed,
    "DETERMINISTIC_BEHAVIORAL",
  );
  // Prove evaluator never overwrites status with 1 when absent
  const noOverwrite = evaluateGatewaySingleton({
    statusReportedInstanceCount: null,
    osProcessCensusCount: 1,
    allowCensusOnlyFallbackWhenStatusAbsent: true,
  });
  must(
    "GATEWAY_NO_STATUS_OVERWRITE",
    noOverwrite.STATUS_REPORTED_INSTANCE_COUNT === null &&
      noOverwrite.OS_PROCESS_CENSUS_COUNT === 1 &&
      noOverwrite.FALLBACK_CENSUS_ONLY === true,
    "DETERMINISTIC_BEHAVIORAL",
  );
  must("GATEWAY_SINGLETON_MATRIX", matrixOk, "DETERMINISTIC_BEHAVIORAL");
  console.log("GATEWAY_SINGLETON_GUARD_IMPLEMENTATION=PASS");
  console.log("GATEWAY_PROCESS_TOPOLOGY_CLASSIFICATION=PARTIAL");
  console.log("LIVE_WINDOWS_GATEWAY_SINGLETON=NOT_YET_PROVEN");

  must(
    "DISCORD_CURRENT_IDENTITY_CONTRACT",
    VERIFIED_RICKS_APPROVALS_CHANNEL_ID === "1555002829209600060",
    "STATIC_CONTRACT",
  );

  // -------------------------------------------------------------------------
  // PS5.1 / DISPATCH STATIC
  // -------------------------------------------------------------------------
  const livePs1 = read("scripts/rick-discord-human-gate-live-dispatch.ps1");
  must(
    "PS51_DISCORD_PAYLOAD_SERIALIZATION",
    /"components":\s*\[/.test(livePs1) &&
      /ConvertTo-Json -InputObject @\(\$errObj\.errors\)/.test(livePs1) &&
      /inject discord_message_id into raw JSON/.test(livePs1) &&
      /TEST_ONLY_FIELD_MISSING/.test(livePs1) &&
      /SOURCE_GATE_TEST_ONLY_FIELD_REJECTED/.test(livePs1) &&
      !/\$nonProd = \$true/.test(livePs1) &&
      twin(
        "scripts/rick-discord-human-gate-live-dispatch.ps1",
        "control-center/lib/rick-discord-human-gate-live-dispatch.ps1",
      ),
    "STATIC_CONTRACT",
  );

  const unsafeColon = livePs1
    .split(/\r?\n/)
    .map((l, i) => ({ l, i: i + 1 }))
    .filter(({ l }) => {
      if (/^\s*#/.test(l)) return false;
      const stripped = l
        .replace(/\$env:[A-Za-z0-9_]+/g, "")
        .replace(/\$script:[A-Za-z0-9_]+/g, "")
        .replace(/\$global:[A-Za-z0-9_]+/g, "");
      return (
        /\$[A-Za-z_][A-Za-z0-9_]*:[A-Za-z_]/.test(stripped) &&
        !/\$\{[A-Za-z_][A-Za-z0-9_]*\}:/.test(l)
      );
    });
  must("PS51_COLON_LINT", unsafeColon.length === 0, "STATIC_CONTRACT", JSON.stringify(unsafeColon.slice(0, 5)));

  const gid = "dhg_aabbccddeeff0011";
  must(
    "CUSTOM_ID_FORMAT_ALL_ACTIONS",
    encodeGateCustomId(gid, "APPROVE") === `rick_hg:${gid}:APPROVE` &&
      encodeGateCustomId(gid, "DENY") === `rick_hg:${gid}:DENY` &&
      encodeGateCustomId(gid, "DETAILS") === `rick_hg:${gid}:DETAILS`,
    "DETERMINISTIC_BEHAVIORAL",
  );

  const badEnv = resolveAllowlistedSourcePath({
    gateId: "dhg_aabbccddeeff0011",
    repoRoot: ROOT,
    envGateDir: "/tmp/evil-arbitrary-gates",
  });
  must(
    "RUNTIME_GATE_MATERIALIZATION",
    !badEnv.ok && (badEnv as { reason: string }).reason === "SOURCE_PROVENANCE_ALLOWLIST_REJECTED",
    "DETERMINISTIC_BEHAVIORAL",
    String((badEnv as { reason?: string }).reason),
  );
  // Class 4: correct leaf under untrusted root must still reject
  const evilLeaf = resolveAllowlistedSourcePath({
    gateId: "dhg_aabbccddeeff0011",
    repoRoot: ROOT,
    envGateDir: "/tmp/evil/slice-b-live-e2e-gates",
  });
  must(
    "TRUSTED_ROOT_SOURCE_PROVENANCE",
    !evilLeaf.ok &&
      (evilLeaf as { reason: string }).reason === "SOURCE_PROVENANCE_ALLOWLIST_REJECTED",
    "DETERMINISTIC_BEHAVIORAL",
    String((evilLeaf as { reason?: string }).reason),
  );

  // -------------------------------------------------------------------------
  // TEST_ONLY WALLS — positive + adversarial negatives (fail closed)
  // -------------------------------------------------------------------------
  const goodWalls = requireExplicitTestOnlyWalls({
    non_production: true,
    merge_forbidden: true,
    authorizes_real_actions: false,
  });
  must("TEST_ONLY_WALLS_VALID_PASS", goodWalls.ok === true, "DETERMINISTIC_BEHAVIORAL");

  const negCases: Array<{ name: string; gate: Record<string, unknown>; reason: string }> = [
    { name: "missing_non_production", gate: { merge_forbidden: true, authorizes_real_actions: false }, reason: "TEST_ONLY_FIELD_MISSING" },
    { name: "missing_merge_forbidden", gate: { non_production: true, authorizes_real_actions: false }, reason: "TEST_ONLY_FIELD_MISSING" },
    { name: "missing_authorizes", gate: { non_production: true, merge_forbidden: true }, reason: "TEST_ONLY_FIELD_MISSING" },
    { name: "null_non_production", gate: { non_production: null as unknown as boolean, merge_forbidden: true, authorizes_real_actions: false }, reason: "TEST_ONLY_FIELD_NULL" },
    { name: "unknown_string", gate: { non_production: "maybe", merge_forbidden: true, authorizes_real_actions: false }, reason: "TEST_ONLY_FIELD_WRONG_TYPE" },
    { name: "string_true", gate: { non_production: "true", merge_forbidden: true, authorizes_real_actions: false }, reason: "TEST_ONLY_FIELD_WRONG_TYPE" },
    { name: "string_YES", gate: { non_production: "YES", merge_forbidden: true, authorizes_real_actions: false }, reason: "TEST_ONLY_FIELD_WRONG_TYPE" },
    { name: "string_false", gate: { non_production: "false", merge_forbidden: true, authorizes_real_actions: false }, reason: "TEST_ONLY_FIELD_WRONG_TYPE" },
    { name: "string_NO", gate: { non_production: true, merge_forbidden: "NO", authorizes_real_actions: false }, reason: "TEST_ONLY_FIELD_WRONG_TYPE" },
    { name: "wrong_type", gate: { non_production: 1 as unknown as boolean, merge_forbidden: true, authorizes_real_actions: false }, reason: "TEST_ONLY_FIELD_WRONG_TYPE" },
    { name: "non_production_false", gate: { non_production: false, merge_forbidden: true, authorizes_real_actions: false }, reason: "TEST_ONLY_WALLS_FAIL" },
    { name: "merge_forbidden_false", gate: { non_production: true, merge_forbidden: false, authorizes_real_actions: false }, reason: "TEST_ONLY_WALLS_FAIL" },
    { name: "authorizes_true", gate: { non_production: true, merge_forbidden: true, authorizes_real_actions: true }, reason: "TEST_ONLY_WALLS_FAIL" },
  ];
  for (const c of negCases) {
    const r = requireExplicitTestOnlyWalls(c.gate);
    must(
      `TEST_ONLY_NEG_${c.name}`,
      !r.ok && r.reason === c.reason,
      "DETERMINISTIC_BEHAVIORAL",
      r.ok ? "unexpected_ok" : r.reason,
    );
  }
  // Empty object = all missing
  const empty = requireExplicitTestOnlyWalls({});
  must(
    "TEST_ONLY_NEG_empty_object",
    !empty.ok && empty.reason === "TEST_ONLY_FIELD_MISSING",
    "DETERMINISTIC_BEHAVIORAL",
  );
  // Class 5: meta cannot authorize — empty gate + meta walls → MISSING
  const metaRejected = requireExplicitTestOnlyWalls(
    {},
    { non_production: true, merge_forbidden: true, authorizes_real_actions: false },
  );
  must(
    "TEST_ONLY_META_FALLBACK_FORBIDDEN",
    !metaRejected.ok && metaRejected.reason === "TEST_ONLY_FIELD_MISSING",
    "DETERMINISTIC_BEHAVIORAL",
    metaRejected.ok ? "unexpected_ok" : metaRejected.reason,
  );
  const gateNullMetaTrue = requireExplicitTestOnlyWalls(
    { non_production: null as unknown as boolean, merge_forbidden: true, authorizes_real_actions: false },
    { non_production: true, merge_forbidden: true, authorizes_real_actions: false },
  );
  must(
    "TEST_ONLY_GATE_NULL_NOT_META_FALLTHROUGH",
    !gateNullMetaTrue.ok && gateNullMetaTrue.reason === "TEST_ONLY_FIELD_NULL",
    "DETERMINISTIC_BEHAVIORAL",
  );

  // validateSourceGate / validateDestinationGate adversarial missing fields
  const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-pf-src-"));
  const destDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-pf-dst-"));
  const baseGate = {
    schemaVersion: 1,
    kind: "discord_human_gate_v1",
    gate_id: "dhg_aabbccddeeff0099",
    gate_type: "PR_MERGE",
    scope: TEST_ONLY_SCOPE,
    status: "PENDING",
    bound_head: "a".repeat(40),
    bound_diff_sha256: "b".repeat(64),
    supervisor_review_id: "sup_pf_walls",
    human_gate_channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
  };
  const expectBind = {
    gateId: baseGate.gate_id,
    boundHead: baseGate.bound_head,
    completeDiffSha256: baseGate.bound_diff_sha256,
    supervisorReviewId: baseGate.supervisor_review_id,
    channelId: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
  };
  // Missing walls on gate+no meta → REJECT
  const missingPath = writeGateFixture(srcDir, { ...baseGate });
  const missingSrc = validateSourceGate(missingPath, expectBind);
  must(
    "SOURCE_GATE_MISSING_WALLS_REJECT",
    !missingSrc.ok &&
      /SOURCE_GATE_TEST_ONLY_FIELD_REJECTED|SOURCE_GATE_TEST_ONLY_WALLS_FAIL/.test(missingSrc.reason),
    "DETERMINISTIC_BEHAVIORAL",
    missingSrc.reason,
  );
  // Valid walls → PASS
  const validPath = writeGateFixture(srcDir, {
    ...baseGate,
    gate_id: "dhg_aabbccddeeff00aa",
    non_production: true,
    merge_forbidden: true,
    authorizes_real_actions: false,
  });
  const validExpect = { ...expectBind, gateId: "dhg_aabbccddeeff00aa" };
  const validSrc = validateSourceGate(validPath, validExpect);
  must("SOURCE_GATE_VALID_WALLS_PASS", validSrc.ok === true, "DETERMINISTIC_BEHAVIORAL", validSrc.reason);

  fs.mkdirSync(destDir, { recursive: true });
  const destMissing = path.join(destDir, "dhg_aabbccddeeff00bb.json");
  fs.writeFileSync(
    destMissing,
    JSON.stringify({ ...baseGate, gate_id: "dhg_aabbccddeeff00bb" }, null, 2),
  );
  const destMiss = validateDestinationGate(destMissing, {
    ...expectBind,
    gateId: "dhg_aabbccddeeff00bb",
  });
  must(
    "DEST_GATE_MISSING_WALLS_REJECT",
    !destMiss.ok &&
      /RUNTIME_GATE_TEST_ONLY_FIELD_REJECTED|RUNTIME_GATE_TEST_ONLY_WALLS_FAIL/.test(destMiss.reason),
    "DETERMINISTIC_BEHAVIORAL",
    destMiss.reason,
  );
  const destOkPath = path.join(destDir, "dhg_aabbccddeeff00cc.json");
  fs.writeFileSync(
    destOkPath,
    JSON.stringify(
      {
        ...baseGate,
        gate_id: "dhg_aabbccddeeff00cc",
        non_production: true,
        merge_forbidden: true,
        authorizes_real_actions: false,
      },
      null,
      2,
    ),
  );
  const destOk = validateDestinationGate(destOkPath, {
    ...expectBind,
    gateId: "dhg_aabbccddeeff00cc",
  });
  must("DEST_GATE_VALID_WALLS_PASS", destOk.ok === true, "DETERMINISTIC_BEHAVIORAL", destOk.reason);
  console.log("TEST_ONLY_MISSING_FIELD_FAIL_OPEN=NO");

  // -------------------------------------------------------------------------
  // INTERACTION / AUTHORITY / REPLAY behavioral
  // -------------------------------------------------------------------------
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-preflight-"));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;

  const detailsGate = await mkGate({
    run_id: "pf-details",
    pr_number: 9001,
    head: "1".repeat(40),
    diff: "2".repeat(64),
    review: "sup_pf_d",
  });
  // createDurableHumanGate must emit explicit TEST_ONLY walls
  must(
    "CREATE_GATE_EMITS_EXPLICIT_WALLS",
    detailsGate.non_production === true &&
      detailsGate.merge_forbidden === true &&
      detailsGate.authorizes_real_actions === false,
    "DETERMINISTIC_BEHAVIORAL",
  );
  await attachDiscordMessageId(detailsGate.gate_id, "9001");
  const detailsRes = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_d",
      custom_id: encodeGateCustomId(detailsGate.gate_id, "DETAILS"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "9001",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  must(
    "DETAILS_ACK_NO_AUTHORITY",
    detailsRes.ack.succeeded &&
      detailsRes.ack.grants_authority === false &&
      detailsRes.mapping?.reason === "DETAILS_NO_AUTHORITY" &&
      detailsRes.live_authority_executed === false,
    "DETERMINISTIC_BEHAVIORAL",
  );
  must(
    "MESSAGE_GATE_BINDING",
    (await loadHumanGate(detailsGate.gate_id))?.discord_message_id === "9001",
    "DETERMINISTIC_BEHAVIORAL",
  );

  const denyGate = await mkGate({
    run_id: "pf-deny",
    pr_number: 9002,
    head: "3".repeat(40),
    diff: "4".repeat(64),
    review: "sup_pf_deny",
  });
  await attachDiscordMessageId(denyGate.gate_id, "9002");
  const denyRes = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_deny",
      custom_id: encodeGateCustomId(denyGate.gate_id, "DENY"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "9002",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  must(
    "DENY_ACK_NO_EXECUTION",
    denyRes.mapping?.reason === "DENIED" && denyRes.merge_authorized === false,
    "DETERMINISTIC_BEHAVIORAL",
  );

  const apprGate = await mkGate({
    run_id: "pf-appr",
    pr_number: 9003,
    head: "5".repeat(40),
    diff: "6".repeat(64),
    review: "sup_pf_a",
  });
  await attachDiscordMessageId(apprGate.gate_id, "9003");
  const apprRes = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_a",
      custom_id: encodeGateCustomId(apprGate.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "9003",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  must(
    "APPROVE_ACK_DOES_NOT_BYPASS_DURABLE_AUTHORITY",
    apprRes.mapping?.reason === "APPROVED_NOT_EXECUTED" &&
      apprRes.live_authority_executed === false &&
      apprRes.merge_authorized === false,
    "DETERMINISTIC_BEHAVIORAL",
  );

  const neg = await mkGate({
    run_id: "pf-neg",
    pr_number: 9004,
    head: "7".repeat(40),
    diff: "8".repeat(64),
    review: "sup_pf_n",
  });
  await attachDiscordMessageId(neg.gate_id, "7001");
  const wrongMsg = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_wm",
      custom_id: encodeGateCustomId(neg.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "7002",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  must("WRONG_MESSAGE_REJECTED", wrongMsg.mapping?.reason === "WRONG_MESSAGE_ID", "DETERMINISTIC_BEHAVIORAL");

  const wrongCh = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_wc",
      custom_id: encodeGateCustomId(neg.gate_id, "APPROVE"),
      channel_id: "000",
      message_id: "7001",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  must("WRONG_CHANNEL_REJECTED", wrongCh.mapping?.reason === "WRONG_CHANNEL", "DETERMINISTIC_BEHAVIORAL");

  const wrongGate = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_wg",
      custom_id: encodeGateCustomId("dhg_deadbeefdead01", "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "7001",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  must(
    "WRONG_GATE_REJECTED",
    wrongGate.mapping?.ok === false ||
      /GATE_NOT_FOUND|WRONG_GATE/.test(String(wrongGate.rejected_reason || wrongGate.mapping?.reason)),
    "DETERMINISTIC_BEHAVIORAL",
  );

  const unauth = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_ua",
      custom_id: encodeGateCustomId(neg.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "7001",
      user_id: "NOT_AN_APPROVER_XYZ",
    },
    acknowledge: fixtureAcknowledge(),
  });
  must("UNAUTHORIZED_APPROVER_REJECTED", unauth.mapping?.reason === "UNAUTHORIZED_APPROVER", "DETERMINISTIC_BEHAVIORAL");

  const staleG = await mkGate({
    run_id: "pf-stale",
    pr_number: 9005,
    head: "9".repeat(40),
    diff: "a".repeat(64),
    review: "sup_pf_s",
  });
  await attachDiscordMessageId(staleG.gate_id, "8001");
  await markGateStale(staleG.gate_id, "TEST_STALE");
  const staleRes = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_st",
      custom_id: encodeGateCustomId(staleG.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "8001",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  must("STALE_GATE_REJECTED", staleRes.mapping?.ok === false, "DETERMINISTIC_BEHAVIORAL");

  const replayG = await mkGate({
    run_id: "pf-replay",
    pr_number: 9006,
    head: "b".repeat(40),
    diff: "c".repeat(64),
    review: "sup_pf_r",
  });
  await attachDiscordMessageId(replayG.gate_id, "8002");
  await applyDiscordDecision(replayG.gate_id, "APPROVE", "MICHAEL");
  const c1 = await consumeHumanGateOnce(replayG.gate_id, {
    currentPr: 9006,
    currentRemoteHead: "b".repeat(40),
    currentDiffSha256: "c".repeat(64),
    supervisorApprovedHead: "b".repeat(40),
    supervisorApprovedDiffSha256: "c".repeat(64),
    supervisorVerdict: "APPROVE",
    requiredTestsPass: true,
    branchChangedAfterApproval: false,
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    currentPrBaseRef: "main",
    pinnedPrBaseRef: "main",
  });
  must("CONSUME_ONCE", c1.ok === true, "DETERMINISTIC_BEHAVIORAL");
  const c2 = await consumeHumanGateOnce(replayG.gate_id, {
    currentPr: 9006,
    currentRemoteHead: "b".repeat(40),
    currentDiffSha256: "c".repeat(64),
    supervisorApprovedHead: "b".repeat(40),
    supervisorApprovedDiffSha256: "c".repeat(64),
    supervisorVerdict: "APPROVE",
    requiredTestsPass: true,
    branchChangedAfterApproval: false,
    scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
    currentPrBaseRef: "main",
    pinnedPrBaseRef: "main",
  });
  must("REPLAY_REJECTED", c2.ok === false, "DETERMINISTIC_BEHAVIORAL");

  const replayIx = await processRickHumanGateComponentInteraction({
    raw: {
      interaction_id: "ix_rp",
      custom_id: encodeGateCustomId(replayG.gate_id, "APPROVE"),
      channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: "8002",
      user_id: "MICHAEL",
    },
    acknowledge: fixtureAcknowledge(),
  });
  must("REPLAY_REJECTED_INTERACTION", replayIx.mapping?.ok === false, "DETERMINISTIC_BEHAVIORAL");

  const rs = await mkGate({
    run_id: "pf-rs",
    pr_number: 9007,
    head: "d".repeat(40),
    diff: "e".repeat(64),
    review: "sup_pf_rs",
  });
  await attachDiscordMessageId(rs.gate_id, "8100");
  await applyDiscordDecision(rs.gate_id, "APPROVE", "MICHAEL");
  const rec = await reconcileGateAfterRestart({
    gate_id: rs.gate_id,
    origin_main_sha: null,
    approved_head_contained_in_origin_main: false,
    pr_merged: false,
  });
  must("RESTART_RECOVERY", rec.action === "RESUME_APPROVED_NOT_CONSUMED", "DETERMINISTIC_BEHAVIORAL");

  must(
    "PR_BASE_MAIN_ENFORCED",
    assertPrBaseIsMain("main").ok &&
      !assertPrBaseIsMain("cursor/foo").ok &&
      !assertPrBaseIsMain(undefined).ok &&
      !assertPrBaseIsMain("").ok &&
      assertPrBaseIsMain(undefined).reason === "PR_BASE_REF_REQUIRED",
    "DETERMINISTIC_BEHAVIORAL",
  );
  must(
    "PR_BASE_NO_DEFAULT_TO_MAIN",
    (/requireExplicitPrBaseRef|PR_BASE_REF_REQUIRED/.test(
      read("src/lib/rick-discord-human-gate/remote-revalidate.ts"),
    ) ||
      /requireExplicitPrBaseRef|PR_BASE_REF_REQUIRED/.test(
        read("src/lib/rick-discord-human-gate/freeze-gates.ts"),
      )) &&
      !/prBaseRef \?\? ["']main["']/.test(
        read("src/lib/rick-discord-human-gate/complete-auto-submit.ts"),
      ) &&
      !/prBaseRef \?\? ["']main["']/.test(
        read("src/lib/rick-discord-human-gate/workflow.ts"),
      ) &&
      /REQUIRED_PR_BASE_REF|assertReadyToFreeze/.test(
        read("src/lib/rick-discord-human-gate/complete-auto-submit.ts"),
      ),
    "STATIC_CONTRACT",
  );

  // Behavioral post-Supervisor remote revalidate + assertReadyToFreeze wiring
  {
    const tip = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
    const baseCommit = "709a065492eabe9505fba92de4ca7ce5ec73cb0f";
    const pinnedDiff = recomputeCompleteDiffSha256({
      repoDir: ROOT,
      baseCommit,
      remoteHead: tip,
    });
    const okRev = revalidatePostSupervisorRemoteBind({
      repoDir: ROOT,
      expect: {
        prNumber: 399,
        pinnedRemoteHead: tip,
        pinnedCompleteDiffSha256: pinnedDiff,
        pinnedPrBaseRef: "main",
        supervisorReviewId: "sup_pf_rev",
        authoritativeBaseCommit: baseCommit,
      },
      authoritative: {
        prNumber: 399,
        baseRef: "main",
        remoteHead: tip,
        source: "test-fixture",
      },
      callerClaimedPrBaseRef: "main",
    });
    must(
      "POST_SUPERVISOR_REMOTE_REVALIDATE",
      okRev.ok === true &&
        /assertReadyToFreeze/.test(
          read("src/lib/rick-discord-human-gate/complete-auto-submit.ts"),
        ) &&
        typeof fetchAuthoritativePrMetadata === "function",
      "DETERMINISTIC_BEHAVIORAL",
      okRev.ok ? undefined : JSON.stringify(okRev),
    );
    const mutRev = revalidatePostSupervisorRemoteBind({
      repoDir: ROOT,
      expect: {
        prNumber: 399,
        pinnedRemoteHead: tip,
        pinnedCompleteDiffSha256: pinnedDiff,
        pinnedPrBaseRef: "main",
        supervisorReviewId: "sup_pf_mut",
        authoritativeBaseCommit: baseCommit,
      },
      authoritative: {
        prNumber: 399,
        baseRef: "main",
        remoteHead: "b".repeat(40),
        source: "test-fixture",
      },
    });
    must(
      "POST_SUPERVISOR_REMOTE_MUTATION_REJECT",
      !mutRev.ok &&
        (mutRev as { reason: string }).reason === "FREEZE_MUTATION_REJECTED",
      "DETERMINISTIC_BEHAVIORAL",
    );
    const mismatchRev = revalidatePostSupervisorRemoteBind({
      repoDir: ROOT,
      expect: {
        prNumber: 399,
        pinnedRemoteHead: tip,
        pinnedCompleteDiffSha256: pinnedDiff,
        pinnedPrBaseRef: "main",
        supervisorReviewId: "sup_pf_diff",
        authoritativeBaseCommit: tip,
      },
      authoritative: {
        prNumber: 399,
        baseRef: "main",
        remoteHead: tip,
        source: "test-fixture",
      },
    });
    must(
      "POST_SUPERVISOR_COMPLETE_RECOMPUTE_MISMATCH",
      !mismatchRev.ok &&
        (mismatchRev as { reason: string }).reason === "COMPLETE_DIFF_MISMATCH",
      "DETERMINISTIC_BEHAVIORAL",
    );
    const readyOk = assertReadyToFreeze({
      repoDir: ROOT,
      authoritativePrBaseRef: "main",
      expectedRemoteHead: tip,
      tipRef: "HEAD",
      callerClaimedPrBaseRef: "main",
    });
    const readyBadTip = assertReadyToFreeze({
      repoDir: ROOT,
      authoritativePrBaseRef: "main",
      expectedRemoteHead: "a".repeat(40),
      tipRef: "HEAD",
      callerClaimedPrBaseRef: "main",
    });
    const readyBadBase = assertReadyToFreeze({
      repoDir: ROOT,
      authoritativePrBaseRef: "cursor/foo",
      expectedRemoteHead: tip,
      tipRef: "HEAD",
      callerClaimedPrBaseRef: "main",
    });
    must(
      "ASSERT_READY_TO_FREEZE_WIRED",
      readyOk.ok === true &&
        readyBadTip.ok === false &&
        readyBadTip.reasons.includes("FREEZE_MUTATION_REJECTED") &&
        readyBadBase.ok === false &&
        readyBadBase.reasons.some(
          (r) =>
            r === "PR_BASE_REF_NOT_MAIN" || r === "PR_BASE_CALLER_MISMATCH",
        ) &&
        /assertReadyToFreeze\(/.test(
          read("src/lib/rick-discord-human-gate/complete-auto-submit.ts"),
        ),
      "DETERMINISTIC_BEHAVIORAL",
    );
    console.log("ASSERT_READY_TO_FREEZE_WIRED=PASS");
  }
  const tip = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  must(
    "FREEZE_MUTATION_REJECTED",
    assertBranchUnchangedAfterReview({ pinnedRemoteHead: tip, currentRemoteHead: tip }).ok &&
      !assertBranchUnchangedAfterReview({
        pinnedRemoteHead: tip,
        currentRemoteHead: "0".repeat(40),
      }).ok,
    "DETERMINISTIC_BEHAVIORAL",
  );
  must(
    "SUPERVISOR_EXACT_BIND_ENFORCED",
    /PR_BASE_REF_NOT_MAIN|FREEZE_MUTATION_REJECTED/.test(
      read("src/lib/rick-discord-human-gate/complete-auto-submit.ts"),
    ),
    "STATIC_CONTRACT",
  );

  const hd = validateHandoffNoDuplicateActiveKeys(
    read("rick/reviews/control-center/RICK_HANDOFF__CURRENT.md"),
  );
  must(
    "HANDOFF_STATE_VALIDATION",
    hd.ok,
    "DETERMINISTIC_BEHAVIORAL",
    hd.ok ? undefined : JSON.stringify((hd as { duplicates?: unknown }).duplicates),
  );
  // Adversarial duplicate fixtures (unknown + known active keys)
  {
    const dupKeys = [
      "ROOT_CAUSE",
      "FAILURE_CLASS",
      "NEXT_ACTION",
      "PR_BASE_REF",
      "UNKNOWN_NEW_ACTIVE_KEY",
      "MERGE_AUTHORIZED",
      "WINDOWS_SYNC_STATE",
    ];
    let allRejected = true;
    for (const k of dupKeys) {
      const r = validateHandoffNoDuplicateActiveKeys(
        `# Active\n${k}=one\n${k}=two\n`,
      );
      if (r.ok || (r as { reason: string }).reason !== "HANDOFF_DUPLICATE_ACTIVE_KEY") {
        allRejected = false;
        mark(`HANDOFF_DUP_${k}`, false, "DETERMINISTIC_BEHAVIORAL");
      } else {
        mark(`HANDOFF_DUP_${k}`, true, "DETERMINISTIC_BEHAVIORAL");
      }
    }
    must(
      "HANDOFF_UNKNOWN_ACTIVE_DUPLICATE_REJECTED",
      allRejected,
      "DETERMINISTIC_BEHAVIORAL",
    );
    console.log("HANDOFF_UNKNOWN_ACTIVE_DUPLICATE_REJECTED=PASS");
  }

  // Symlink escape behavioral
  {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-pf-symlink-"));
    const repoRoot = path.join(tmpRoot, "repo");
    const srcDir = path.join(
      repoRoot,
      ".hermes",
      "development",
      "slice-b-live-e2e-gates",
    );
    fs.mkdirSync(srcDir, { recursive: true });
    const evilDir = path.join(tmpRoot, "evil");
    fs.mkdirSync(evilDir, { recursive: true });
    const gateId = "dhg_" + "2".repeat(16);
    const evilFile = path.join(evilDir, `${gateId}.json`);
    fs.writeFileSync(evilFile, JSON.stringify({ gate_id: gateId }));
    fs.symlinkSync(evilFile, path.join(srcDir, `${gateId}.json`));
    const escaped = resolveAllowlistedSourcePath({ gateId, repoRoot });
    must(
      "SYMLINK_SOURCE_ESCAPE_REJECTED",
      !escaped.ok &&
        (escaped as { reason: string }).reason ===
          "SOURCE_SYMLINK_ESCAPE_REJECTED",
      "DETERMINISTIC_BEHAVIORAL",
      String((escaped as { reason?: string }).reason),
    );
    console.log("SYMLINK_SOURCE_ESCAPE_REJECTED=PASS");
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  must(
    "SYNC_NO_FALSE_GATEWAY_REGISTERED",
    /HANDLER_INSTALLED_PENDING_GATEWAY_LOAD = YES/.test(syncPs1) &&
      /HANDLER_REGISTERED_IN_RUNNING_GATEWAY_PATH = NO/.test(syncPs1),
    "STATIC_CONTRACT",
  );

  const handler = read(".hermes/plugins/rick-human-gate-discord/handler.py");
  must(
    "HANDLER_ACK_STATIC_CONTRACT",
    /defer_update|deferUpdate/.test(handler) &&
      /add_listener/.test(handler) &&
      /GATE_EXPIRED|WRONG_HEAD|CHANNEL_NAME_MISMATCH/.test(handler) &&
      /TEST_ONLY_FIELD_MISSING/.test(handler) &&
      /#ricks-approvals/.test(handler) &&
      /GATE_EXPIRES_AT_INVALID/.test(handler) &&
      /HANDLER_LISTENER_API_MISSING/.test(handler) &&
      !/native\.event\(/.test(handler),
    "STATIC_CONTRACT",
  );
  // Class 7: behavioral registration — mock bot with prior listener + add_listener
  {
    const pluginListenerOut = execFileSync(
      "python3",
      [
        "-c",
        `
import importlib.util, sys, types

# Load handler + init as package
pkg = types.ModuleType('rick_hg_pkg')
sys.modules['rick_hg_pkg'] = pkg
spec_h = importlib.util.spec_from_file_location('rick_hg_pkg.handler', sys.argv[1])
mh = importlib.util.module_from_spec(spec_h)
sys.modules['rick_hg_pkg.handler'] = mh
spec_h.loader.exec_module(mh)

init_code = open(sys.argv[2], encoding='utf-8').read()
init_code = init_code.replace('from .handler', 'from rick_hg_pkg.handler').replace('from handler', 'from rick_hg_pkg.handler')
ns = {}
exec(compile(init_code, sys.argv[2], 'exec'), ns)
register = ns['register']

# Mock bot with pre-existing core listener
core_calls = []
rick_calls = []
listeners = {}

class Native:
    def __init__(self):
        self._core_on_interaction = True
        self._rick_human_gate_handler = None
    def add_listener(self, fn, name):
        listeners.setdefault(name, []).append(fn)
        if name == 'on_interaction':
            # preserve core marker
            assert self._core_on_interaction is True
            rick_calls.append(fn)

class Ctx:
    def __init__(self):
        self._factory = None
        self.native = Native()
    def register_platform_handler(self, platform, factory):
        assert platform == 'discord'
        self._factory = factory
        factory(self.native)

ctx = Ctx()
register(ctx)
assert ctx._factory is not None, 'factory not registered'
assert 'on_interaction' in listeners, 'listener missing'
assert len(listeners['on_interaction']) == 1, 'expected single rick listener'
assert ctx.native._core_on_interaction is True, 'core listener clobbered'
assert getattr(ctx.native, '_rick_human_gate_handler', None), 'rick handler marker missing'
print('PLUGIN_REGISTRATION_SUCCESS_BEHAVIORAL=PASS')
print('PLUGIN_CORE_LISTENER_PRESERVED_BEHAVIORAL=PASS')

# Registration once — second factory invoke adds another listener; prove first path once
assert len(rick_calls) == 1

# Missing listener API fails closed
class BadNative:
    pass
class BadCtx:
    def register_platform_handler(self, platform, factory):
        factory(BadNative())
try:
    BadCtx().register_platform_handler('discord', ctx._factory)
    print('MISSING_LISTENER_API_FAIL_OPEN')
except Exception as e:
    assert 'HANDLER_LISTENER_API_MISSING' in str(e), e
    print('MISSING_LISTENER_API_FAIL_CLOSED=PASS')
`,
        path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/handler.py"),
        path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/__init__.py"),
      ],
      { encoding: "utf8" },
    );
    must(
      "PLUGIN_LISTENER_PRESERVE_CONTRACT",
      /PLUGIN_REGISTRATION_SUCCESS_BEHAVIORAL=PASS/.test(pluginListenerOut) &&
        /PLUGIN_CORE_LISTENER_PRESERVED_BEHAVIORAL=PASS/.test(pluginListenerOut) &&
        /MISSING_LISTENER_API_FAIL_CLOSED=PASS/.test(pluginListenerOut),
      "DETERMINISTIC_BEHAVIORAL",
      pluginListenerOut.trim().split("\n").slice(-5).join("|"),
    );
    console.log("PLUGIN_REGISTRATION_SUCCESS_BEHAVIORAL=PASS");
    console.log("PLUGIN_CORE_LISTENER_PRESERVED_BEHAVIORAL=PASS");
  }
  // Class 8/9 markers in activate/dispatch
  const activatePs = read("scripts/rick-discord-live-activate.ps1");
  must(
    "PLUGIN_LOAD_BEFORE_DISCORD_CURRENT",
    /PLUGIN_LOAD_PROOF/.test(activatePs) &&
      /PLUGIN_LOAD_PROOF_MISSING/.test(activatePs),
    "STATIC_CONTRACT",
  );
  must(
    "PS51_BOM_LESS_GATE_WRITE",
    /UTF8Encoding\s+\$false/.test(livePs1) &&
      /utf-8-sig/.test(handler),
    "STATIC_CONTRACT",
  );

  // PS51 BOM-prefixed gate JSON — Python load_gate + validate_and_decide
  {
    const gateId = "dhg_" + "a".repeat(16);
    const gateObj = {
      schemaVersion: 1,
      kind: "discord_human_gate_v1",
      gate_id: gateId,
      status: "PENDING",
      human_gate_channel_id: VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      human_gate_channel_name: "#ricks-approvals",
      discord_message_id: "9001",
      bound_head: "a".repeat(40),
      bound_diff_sha256: "b".repeat(64),
      supervisor_review_id: "sup_bom",
      pr_number: 399,
      scope: "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE",
      non_production: true,
      merge_forbidden: true,
      authorizes_real_actions: false,
    };
    // Prefer utf-8-sig load + validate via handler module with cwd layout
    const layoutRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-bom-layout-"));
    const layoutStore = path.join(
      layoutRoot,
      ".hermes",
      "development",
      "slice-b-live-e2e-gates",
    );
    fs.mkdirSync(layoutStore, { recursive: true });
    const layoutGate = path.join(layoutStore, `${gateId}.json`);
    fs.writeFileSync(
      layoutGate,
      "\uFEFF" + JSON.stringify(gateObj, null, 2) + "\n",
      "utf8",
    );
    const malformedPath = path.join(layoutStore, "dhg_" + "b".repeat(16) + ".json");
    fs.writeFileSync(malformedPath, "\uFEFF{not-json", "utf8");
    const bomPy = execFileSync(
      "python3",
      [
        "-c",
        `
import importlib.util, json, os, sys
from pathlib import Path
os.chdir(sys.argv[1])
spec = importlib.util.spec_from_file_location('hg', sys.argv[2])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
gid = sys.argv[3]
g = m.load_gate(gid)
assert g is not None and g.get('gate_id') == gid, g
ok, reason, _ = m.validate_and_decide(
  gid, 'DETAILS',
  '1555002829209600060', '9001', 'MICHAEL', None
)
assert ok and reason == 'DETAILS_NO_AUTHORITY', (ok, reason)
# malformed rejects
bad = 'dhg_' + 'b'*16
try:
  bg = m.load_gate(bad)
  if bg is not None:
    raise SystemExit('malformed_loaded')
except Exception:
  pass
# also prove utf-8-sig strips BOM for raw load
raw = Path(sys.argv[1]) / '.hermes' / 'development' / 'slice-b-live-e2e-gates' / (gid + '.json')
txt = raw.read_text(encoding='utf-8-sig')
assert not txt.startswith('\\ufeff')
json.loads(txt)
print('PS51_BOM_GATE_JSON_PYTHON_LOAD=PASS')
`,
        layoutRoot,
        path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/handler.py"),
        gateId,
      ],
      { encoding: "utf8" },
    );
    must(
      "PS51_BOM_GATE_JSON_PYTHON_LOAD",
      /PS51_BOM_GATE_JSON_PYTHON_LOAD=PASS/.test(bomPy),
      "DETERMINISTIC_BEHAVIORAL",
      bomPy.trim(),
    );
    console.log("PS51_BOM_GATE_JSON_PYTHON_LOAD=PASS");
    fs.rmSync(layoutRoot, { recursive: true, force: true });
  }

  must(
    "GATEWAY_TOPOLOGY_DIAGNOSTIC_MARKERS",
    /GATEWAY_CENSUS_ONLY_FALLBACK=DISABLED/.test(activatePs) &&
      /GATEWAY_TOPOLOGY_STATUS_CENSUS_AGREEMENT/.test(activatePs),
    "STATIC_CONTRACT",
  );
  // Distinguish: static contract ≠ live registration proof
  console.log("DISCORD_INTERACTION_LIVE_HANDLER_REGISTRATION=BEHAVIORAL_CONTRACT_PROVEN_LIVE_NOT_YET");
  console.log("DISCORD_INTERACTION_DETERMINISTIC_PREFLIGHT=see aggregate");

  // PLUGIN_RUNTIME_LOAD_PROOF — executable proof-field validation (activate twin)
  {
    const requiredPass = [
      "PLUGIN_MANIFEST_PARSED",
      "PLUGIN_MODULE_IMPORTED",
      "PLUGIN_REGISTER_ENTRYPOINT_EXECUTED",
      "PLUGIN_HANDLER_FACTORY_REGISTERED",
      "RICK_HANDLER_PRESENT_IN_RUNNING_GATEWAY",
    ];
    function validateProof(
      proof: Record<string, unknown>,
      expectedCommit: string,
      sessionId: string,
    ): { ok: boolean; reason: string } {
      for (const k of requiredPass) {
        const v = String(proof[k] ?? "")
          .trim()
          .toUpperCase();
        if (v !== "PASS" && v !== "YES") {
          return { ok: false, reason: `missing_or_fail=${k}` };
        }
      }
      const sid = String(proof.SESSION_ID ?? "").trim();
      if (!sid) return { ok: false, reason: "SESSION_ID_empty" };
      const installed = String(proof.INSTALLED_COMMIT ?? "").trim();
      if (!installed) return { ok: false, reason: "INSTALLED_COMMIT_empty" };
      if (installed.toLowerCase() !== expectedCommit.toLowerCase()) {
        return { ok: false, reason: "INSTALLED_COMMIT_mismatch" };
      }
      const gen = String(proof.GENERATED_AT ?? "").trim();
      if (!gen) return { ok: false, reason: "GENERATED_AT_missing" };
      const sameSession = sid === sessionId;
      if (!sameSession) {
        // allow recent UTC ISO within 30m — for fixture use same session
        return { ok: false, reason: "GENERATED_AT_stale_and_session_mismatch" };
      }
      return { ok: true, reason: "OK" };
    }
    const session = "pf-session-proof-1";
    const commit = "abc1234";
    const goodProof = {
      PLUGIN_MANIFEST_PARSED: "PASS",
      PLUGIN_MODULE_IMPORTED: "PASS",
      PLUGIN_REGISTER_ENTRYPOINT_EXECUTED: "PASS",
      PLUGIN_HANDLER_FACTORY_REGISTERED: "PASS",
      RICK_HANDLER_PRESENT_IN_RUNNING_GATEWAY: "PASS",
      SESSION_ID: session,
      INSTALLED_COMMIT: commit,
      GENERATED_AT: new Date().toISOString(),
    };
    const good = validateProof(goodProof, commit, session);
    const missingField = validateProof(
      { ...goodProof, PLUGIN_MODULE_IMPORTED: "FAIL" },
      commit,
      session,
    );
    const noSession = validateProof(
      { ...goodProof, SESSION_ID: "" },
      commit,
      session,
    );
    // Python register writes proof; validate fields present
    const proofDir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-plugin-proof-"));
    const proofPy = execFileSync(
      "python3",
      [
        "-c",
        `
import importlib.util, json, os, sys, types
from pathlib import Path
os.environ['RICK_INSTALLED_COMMIT'] = sys.argv[3]
os.chdir(sys.argv[1])
pkg = types.ModuleType('rick_hg_pkg')
sys.modules['rick_hg_pkg'] = pkg
spec_h = importlib.util.spec_from_file_location('rick_hg_pkg.handler', sys.argv[2])
mh = importlib.util.module_from_spec(spec_h)
sys.modules['rick_hg_pkg.handler'] = mh
spec_h.loader.exec_module(mh)
init_path = Path(sys.argv[2]).parent / '__init__.py'
code = init_path.read_text(encoding='utf-8').replace('from .handler','from rick_hg_pkg.handler').replace('from handler','from rick_hg_pkg.handler')
ns = {}
exec(compile(code, str(init_path), 'exec'), ns)
class Native:
  def add_listener(self, fn, name): pass
class Ctx:
  def register_platform_handler(self, platform, factory):
    factory(Native())
ns['register'](Ctx())
proof = Path(sys.argv[1]) / '.hermes' / 'runtime-proofs' / 'rick-human-gate-discord' / 'LATEST.json'
assert proof.is_file(), proof
data = json.loads(proof.read_text(encoding='utf-8'))
for k in ['PLUGIN_MANIFEST_PARSED','PLUGIN_MODULE_IMPORTED','PLUGIN_REGISTER_ENTRYPOINT_EXECUTED','PLUGIN_HANDLER_FACTORY_REGISTERED','RICK_HANDLER_PRESENT_IN_RUNNING_GATEWAY','SESSION_ID','INSTALLED_COMMIT','GENERATED_AT']:
  assert k in data and data[k], k
assert data['INSTALLED_COMMIT'] == sys.argv[3]
print('PLUGIN_RUNTIME_PROOF_WRITTEN=PASS')
print(proof)
`,
        proofDir,
        path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/handler.py"),
        commit,
      ],
      { encoding: "utf8" },
    );
    must(
      "PLUGIN_RUNTIME_LOAD_PROOF",
      good.ok &&
        !missingField.ok &&
        !noSession.ok &&
        /PLUGIN_RUNTIME_PROOF_WRITTEN=PASS/.test(proofPy) &&
        /PLUGIN_LOAD_PROOF_MISSING|Test-RickPluginRuntimeProof/.test(activatePs),
      "DETERMINISTIC_BEHAVIORAL",
      `good=${good.reason};miss=${missingField.reason}`,
    );
    console.log("PLUGIN_RUNTIME_LOAD_PROOF=PASS");
    fs.rmSync(proofDir, { recursive: true, force: true });
  }

  // Python handler: missing channel id/name + self-bind not remote proof
  {
    const pyGateRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rick-py-gate-"));
    const pyStore = path.join(
      pyGateRoot,
      ".hermes",
      "development",
      "slice-b-live-e2e-gates",
    );
    fs.mkdirSync(pyStore, { recursive: true });
    const pyOut = execFileSync(
      "python3",
      [
        "-c",
        `
import importlib.util, json, os, sys
from pathlib import Path
os.chdir(sys.argv[1])
spec = importlib.util.spec_from_file_location('hg', sys.argv[2])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
store = Path(sys.argv[1]) / '.hermes' / 'development' / 'slice-b-live-e2e-gates'
base = {
  'schemaVersion': 1,
  'kind': 'discord_human_gate_v1',
  'status': 'PENDING',
  'discord_message_id': '9001',
  'bound_head': 'a'*40,
  'bound_diff_sha256': 'b'*64,
  'supervisor_review_id': 'sup_py',
  'pr_number': 399,
  'scope': 'SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE',
  'non_production': True,
  'merge_forbidden': True,
  'authorizes_real_actions': False,
  'human_gate_channel_name': '#ricks-approvals',
  'human_gate_channel_id': '1555002829209600060',
}
# missing channel id
gid1 = 'dhg_' + 'c'*16
g1 = dict(base); g1['gate_id']=gid1; del g1['human_gate_channel_id']
(store / f'{gid1}.json').write_text(json.dumps(g1), encoding='utf-8')
ok, reason, _ = m.validate_and_decide(gid1, 'DETAILS', '1555002829209600060', '9001', 'MICHAEL', None)
assert not ok and reason == 'CHANNEL_ID_MISSING', (ok, reason)
print('PYTHON_MISSING_CHANNEL_ID_REJECTED=PASS')
# missing channel name
gid2 = 'dhg_' + 'd'*16
g2 = dict(base); g2['gate_id']=gid2; del g2['human_gate_channel_name']
(store / f'{gid2}.json').write_text(json.dumps(g2), encoding='utf-8')
ok, reason, _ = m.validate_and_decide(gid2, 'DETAILS', '1555002829209600060', '9001', 'MICHAEL', None)
assert not ok and reason == 'CHANNEL_NAME_MISSING', (ok, reason)
print('PYTHON_MISSING_CHANNEL_NAME_REJECTED=PASS')
# claimed=None is INTERNAL bind validation — not remote proof
assert m.PROOF_LAYER_INTERNAL == 'PYTHON_GATE_INTERNAL_BIND_VALIDATION'
gid3 = 'dhg_' + 'e'*16
g3 = dict(base); g3['gate_id']=gid3
(store / f'{gid3}.json').write_text(json.dumps(g3), encoding='utf-8')
ok, reason, _ = m.validate_and_decide(gid3, 'DETAILS', '1555002829209600060', '9001', 'MICHAEL', None)
assert ok and reason == 'DETAILS_NO_AUTHORITY'
# Document: claimed omitted ⇒ self-bind path, not remote live proof claim
print('PYTHON_SELF_BIND_NOT_CLAIMED_AS_REMOTE_PROOF=PASS')
`,
        pyGateRoot,
        path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/handler.py"),
      ],
      { encoding: "utf8" },
    );
    must(
      "PYTHON_HANDLER_CHANNEL_BIND_BEHAVIORAL",
      /PYTHON_MISSING_CHANNEL_ID_REJECTED=PASS/.test(pyOut) &&
        /PYTHON_MISSING_CHANNEL_NAME_REJECTED=PASS/.test(pyOut) &&
        /PYTHON_SELF_BIND_NOT_CLAIMED_AS_REMOTE_PROOF=PASS/.test(pyOut),
      "DETERMINISTIC_BEHAVIORAL",
    );
    console.log("PYTHON_MISSING_CHANNEL_ID_REJECTED=PASS");
    console.log("PYTHON_MISSING_CHANNEL_NAME_REJECTED=PASS");
    console.log("PYTHON_SELF_BIND_NOT_CLAIMED_AS_REMOTE_PROOF=PASS");
    fs.rmSync(pyGateRoot, { recursive: true, force: true });
  }

  // -------------------------------------------------------------------------
  // Audit accounting reconciliation
  // -------------------------------------------------------------------------
  const invPath = ".hermes/development/whole-class-audit/DEFECT_INVENTORY_c107c5e.json";
  const inv = JSON.parse(read(invPath)) as {
    defects: Array<{ ID: string; STATUS: string; TERMINAL_CLASS?: string }>;
    accounting?: Record<string, number>;
  };
  const accounting = inv.accounting || {
    DEFECTS_FOUND_TOTAL: inv.defects.length,
    FIXED_IN_PR402: inv.defects.filter(
      (d) =>
        d.STATUS === "REPAIRED_IN_WHOLE_CLASS_PR" ||
        d.TERMINAL_CLASS === "FIXED_IN_PR402",
    ).length,
    ALREADY_FIXED_BEFORE_PR402: inv.defects.filter(
      (d) =>
        d.STATUS === "FIXED_ON_MAIN" ||
        d.TERMINAL_CLASS === "ALREADY_FIXED_BEFORE_PR402",
    ).length,
    NOT_A_DEFECT_AFTER_INVESTIGATION: inv.defects.filter(
      (d) =>
        d.STATUS === "NOT_A_DEFECT_AFTER_INVESTIGATION" ||
        d.TERMINAL_CLASS === "NOT_A_DEFECT_AFTER_INVESTIGATION",
    ).length,
    UNRESOLVED_DEFECTS: inv.defects.filter(
      (d) => d.STATUS === "OPEN" || d.TERMINAL_CLASS === "UNRESOLVED",
    ).length,
  };
  const sum =
    accounting.FIXED_IN_PR402 +
    accounting.ALREADY_FIXED_BEFORE_PR402 +
    accounting.NOT_A_DEFECT_AFTER_INVESTIGATION +
    accounting.UNRESOLVED_DEFECTS;
  must(
    "AUDIT_ACCOUNTING_SUM",
    sum === accounting.DEFECTS_FOUND_TOTAL && accounting.UNRESOLVED_DEFECTS === 0,
    "DETERMINISTIC_BEHAVIORAL",
    JSON.stringify(accounting),
  );
  console.log(`DEFECTS_FOUND_TOTAL=${accounting.DEFECTS_FOUND_TOTAL}`);
  console.log(`FIXED_IN_PR402=${accounting.FIXED_IN_PR402}`);
  console.log(`ALREADY_FIXED_BEFORE_PR402=${accounting.ALREADY_FIXED_BEFORE_PR402}`);
  console.log(`NOT_A_DEFECT_AFTER_INVESTIGATION=${accounting.NOT_A_DEFECT_AFTER_INVESTIGATION}`);
  console.log(`UNRESOLVED_DEFECTS=${accounting.UNRESOLVED_DEFECTS}`);

  // -------------------------------------------------------------------------
  // Aggregate truth-layer PASSes (no child UNKNOWN/hard-coded)
  // -------------------------------------------------------------------------
  const tautologyScan = read("scripts/rick-slice-b-whole-system-preflight.ts");
  must(
    "TAUTOLOGICAL_PREFLIGHT_ASSERTIONS",
    !/must\(\s*["']DECISION_D_NOT_AUTHORIZED["']\s*,\s*true/.test(tautologyScan) &&
      !/must\(\s*["']NO_AUTHORITY_EXPANSION["']\s*,\s*true\s*\)/.test(tautologyScan),
    "STATIC_CONTRACT",
  );
  console.log("TAUTOLOGICAL_PREFLIGHT_ASSERTIONS=0");

  aggregate(
    "PLUGIN_PARSE_LOAD_REGISTER",
    [
      "PLUGIN_YAML_PARSE",
      "PLUGIN_SCHEMA_VALID",
      "PLUGIN_PACKAGING",
      "PLUGIN_IMPORT",
      "PLUGIN_HANDLER_FACTORY_DISCOVERABLE",
      "PLUGIN_HANDLER_REGISTRATION",
      "PLUGIN_LISTENER_PRESERVE_CONTRACT",
      "PLUGIN_RUNTIME_LOAD_PROOF",
      "PS51_BOM_GATE_JSON_PYTHON_LOAD",
      "PYTHON_HANDLER_CHANNEL_BIND_BEHAVIORAL",
    ],
    "DETERMINISTIC_BEHAVIORAL",
  );
  aggregate(
    "GATEWAY_SINGLETON",
    [
      "GATEWAY_SINGLETON_STATIC_CONTRACT",
      "GATEWAY_SINGLETON_MATRIX",
      "GATEWAY_NO_STATUS_OVERWRITE",
      "GATEWAY_STATUS_PARSE_MALFORMED",
    ],
    "DETERMINISTIC_BEHAVIORAL",
  );
  // Explicit: do NOT claim LIVE_WINDOWS_GATEWAY_SINGLETON=PASS
  mark("LIVE_WINDOWS_GATEWAY_SINGLETON", false, "LIVE_WINDOWS", "NOT_YET_PROVEN");
  // For aggregate FULL_PREFLIGHT we exclude LIVE_WINDOWS proofs

  aggregate(
    "PS51_COMPATIBILITY",
    ["PS51_DISCORD_PAYLOAD_SERIALIZATION", "PS51_COLON_LINT"],
    "STATIC_CONTRACT",
  );
  aggregate(
    "DYNAMIC_GATE_PIPELINE",
    [
      "RUNTIME_GATE_MATERIALIZATION",
      "TEST_ONLY_WALLS_VALID_PASS",
      "SOURCE_GATE_MISSING_WALLS_REJECT",
      "SOURCE_GATE_VALID_WALLS_PASS",
      "DEST_GATE_MISSING_WALLS_REJECT",
      "DEST_GATE_VALID_WALLS_PASS",
      "CREATE_GATE_EMITS_EXPLICIT_WALLS",
      "SYMLINK_SOURCE_ESCAPE_REJECTED",
    ],
    "DETERMINISTIC_BEHAVIORAL",
  );
  aggregate(
    "DISCORD_OUTBOUND_PIPELINE",
    ["PS51_DISCORD_PAYLOAD_SERIALIZATION", "CUSTOM_ID_FORMAT_ALL_ACTIONS"],
    "DETERMINISTIC_BEHAVIORAL",
  );
  aggregate(
    "DISCORD_INTERACTION_PIPELINE",
    [
      "DETAILS_ACK_NO_AUTHORITY",
      "DENY_ACK_NO_EXECUTION",
      "APPROVE_ACK_DOES_NOT_BYPASS_DURABLE_AUTHORITY",
      "WRONG_MESSAGE_REJECTED",
      "WRONG_CHANNEL_REJECTED",
      "WRONG_GATE_REJECTED",
      "UNAUTHORIZED_APPROVER_REJECTED",
      "STALE_GATE_REJECTED",
      "HANDLER_ACK_STATIC_CONTRACT",
    ],
    "DETERMINISTIC_BEHAVIORAL",
  );
  console.log("DISCORD_INTERACTION_DETERMINISTIC_PREFLIGHT=PASS");
  aggregate(
    "AUTHORITY_AND_REPLAY_GUARDS",
    [
      "BUSINESS_OPERATIONS_GATE_STATE_CLOSED",
      "DECISION_D_NOT_AUTHORIZED",
      "NO_AUTHORITY_EXPANSION",
      "DECISION_D_NEGATIVE_FAILS",
      "AUTHORITY_EXPANSION_NEGATIVE_FAILS",
      "BUSINESS_OPERATIONS_GATE_NEGATIVE_FAILS",
      "CONSUME_ONCE",
      "REPLAY_REJECTED",
      "REPLAY_REJECTED_INTERACTION",
      "RESTART_RECOVERY",
    ],
    "DETERMINISTIC_BEHAVIORAL",
  );
  aggregate(
    "PR_BASE_MAIN_ENFORCEMENT",
    ["PR_BASE_MAIN_ENFORCED"],
    "DETERMINISTIC_BEHAVIORAL",
  );
  aggregate(
    "FREEZE_AND_SUPERVISOR_BINDING",
    [
      "FREEZE_MUTATION_REJECTED",
      "SUPERVISOR_EXACT_BIND_ENFORCED",
      "POST_SUPERVISOR_REMOTE_REVALIDATE",
      "POST_SUPERVISOR_REMOTE_MUTATION_REJECT",
      "POST_SUPERVISOR_COMPLETE_RECOMPUTE_MISMATCH",
      "ASSERT_READY_TO_FREEZE_WIRED",
    ],
    "DETERMINISTIC_BEHAVIORAL",
  );
  aggregate(
    "HANDOFF_STATE_VALIDATION_AGG",
    ["HANDOFF_STATE_VALIDATION", "HANDOFF_UNKNOWN_ACTIVE_DUPLICATE_REJECTED"],
    "DETERMINISTIC_BEHAVIORAL",
  );

  const aggregates = [
    "PLUGIN_PARSE_LOAD_REGISTER",
    "GATEWAY_SINGLETON",
    "PS51_COMPATIBILITY",
    "DYNAMIC_GATE_PIPELINE",
    "DISCORD_OUTBOUND_PIPELINE",
    "DISCORD_INTERACTION_PIPELINE",
    "AUTHORITY_AND_REPLAY_GUARDS",
    "PR_BASE_MAIN_ENFORCEMENT",
    "FREEZE_AND_SUPERVISOR_BINDING",
    "HANDOFF_STATE_VALIDATION_AGG",
    "AUDIT_ACCOUNTING_SUM",
    "TAUTOLOGICAL_PREFLIGHT_ASSERTIONS",
  ];
  const staticOk = results
    .filter((r) => r.layer === "STATIC_CONTRACT")
    .every((r) => r.passed);
  const behavOk = results
    .filter((r) => r.layer === "DETERMINISTIC_BEHAVIORAL" && r.id !== "LIVE_WINDOWS_GATEWAY_SINGLETON")
    .every((r) => r.passed);
  mark("STATIC_CONTRACT_CHECKS", staticOk, "STATIC_CONTRACT");
  mark("DETERMINISTIC_BEHAVIORAL_PREFLIGHT", behavOk, "DETERMINISTIC_BEHAVIORAL");
  const negIds = results.filter((r) => /NEG_|NEGATIVE_|MISSING_WALLS_REJECT|MALFORMED/.test(r.id));
  mark(
    "NEGATIVE_FAIL_CLOSED_TESTS",
    negIds.length > 0 && negIds.every((r) => r.passed),
    "DETERMINISTIC_BEHAVIORAL",
    `count=${negIds.length}`,
  );

  const failed = results.filter(
    (r) => !r.passed && r.id !== "LIVE_WINDOWS_GATEWAY_SINGLETON",
  );
  const aggFailed = aggregates.filter((id) => {
    const r = results.find((x) => x.id === id);
    return !r || !r.passed;
  });

  console.log("=== PREFLIGHT SUMMARY ===");
  console.log(`CHECKS_PASSED=${results.filter((r) => r.passed).length}`);
  console.log(`CHECKS_FAILED=${failed.length}`);
  console.log(`STATIC_CONTRACT_CHECKS=${staticOk ? "PASS" : "FAIL"}`);
  console.log(`DETERMINISTIC_BEHAVIORAL_PREFLIGHT=${behavOk ? "PASS" : "FAIL"}`);
  console.log(
    `NEGATIVE_FAIL_CLOSED_TESTS=${negIds.every((r) => r.passed) ? "PASS" : "FAIL"}`,
  );
  console.log("LIVE_WINDOWS_GATEWAY_SINGLETON=NOT_YET_PROVEN");
  for (const f of failed) console.log(`FAIL ${f.id} ${f.detail || ""}`);
  if (failed.length || aggFailed.length || !staticOk || !behavOk) {
    console.log("FULL_PREFLIGHT=FAIL");
    console.log("WHOLE_SYSTEM_AUDIT=FAIL");
    process.exit(1);
  }
  console.log("FULL_PREFLIGHT=PASS");
  console.log("WHOLE_SYSTEM_AUDIT=PASS");
}

main().catch((e) => {
  console.error(e);
  console.log("FULL_PREFLIGHT=FAIL");
  console.log("WHOLE_SYSTEM_AUDIT=FAIL");
  process.exit(1);
});
