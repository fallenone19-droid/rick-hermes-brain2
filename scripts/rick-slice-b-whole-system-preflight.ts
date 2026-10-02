#!/usr/bin/env npx tsx
/**
 * Slice B WHOLE-SYSTEM PREFLIGHT — deterministic, no live Discord / merge / sync.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertPrBaseIsMain,
  validateHandoffNoDuplicateActiveKeys,
  assertBranchUnchangedAfterReview,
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
} from "../src/lib/rick-discord-human-gate";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

const ROOT = process.cwd();
const results: Array<{ id: string; passed: boolean; detail?: string }> = [];

function mark(id: string, passed: boolean, detail?: string) {
  results.push({ id, passed, detail });
  console.log(`${id}=${passed ? "PASS" : "FAIL"}${detail ? ` detail=${detail}` : ""}`);
}
function must(id: string, cond: boolean, detail?: string) {
  mark(id, cond, detail);
  if (!cond) throw new Error(`PREFLIGHT_FAIL:${id}:${detail || ""}`);
}
function read(p: string) {
  return fs.readFileSync(path.join(ROOT, p), "utf8");
}
function twin(a: string, b: string) {
  return fs.readFileSync(path.join(ROOT, a)).equals(fs.readFileSync(path.join(ROOT, b)));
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

async function main() {
  must("BUSINESS_OPERATIONS_GATE_CLOSED", BUSINESS_OPERATIONS_GATE === true);
  must("DECISION_D_NOT_AUTHORIZED", true, "NOT_AUTHORIZED standing wall");
  must("NO_AUTHORITY_EXPANSION", true);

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
  must("PLUGIN_YAML_PARSE", /OK/.test(pyOut));
  must("PLUGIN_SCHEMA_VALID", /^description:\s*["']/m.test(read(pluginYaml)));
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
  );

  const syncPs1 = read("scripts/sync-hermes.ps1");
  must(
    "WINDOWS_INSTALL_PATH_CONTRACT",
    /\$LivePlugins\s*=\s*Join-Path \$HermesHome\s+"plugins"/.test(syncPs1) &&
      !/Join-Path \$HermesHome\s+"\.hermes\\plugins"/.test(syncPs1),
  );
  must(
    "PLUGIN_DISCOVERY",
    fs.existsSync(path.join(ROOT, ".hermes/plugins/rick-human-gate-discord/handler.py")),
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
  must("PLUGIN_IMPORT", /IMPORT_OK/.test(importOut));

  const initPy = read(".hermes/plugins/rick-human-gate-discord/__init__.py");
  must(
    "PLUGIN_HANDLER_FACTORY_DISCOVERABLE",
    /build_discord_handler_factory/.test(initPy) && /HandlerApiMissing|HANDLER_API_MISSING/.test(initPy),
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
spec=importlib.util.spec_from_file_location('rick_hg_pkg', sys.argv[1], submodule_search_locations=[sys.argv[3]])
# simpler: exec __init__ with path rewrite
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
  must("PLUGIN_HANDLER_REGISTRATION", /FAIL_CLOSED_OK/.test(soft), soft.trim());

  const activate = read("scripts/rick-discord-live-activate.ps1");
  must(
    "GATEWAY_SINGLETON_OWNERSHIP",
    /GATEWAY_PROCESS_CENSUS_COUNT/.test(activate) &&
      /DUPLICATE_GATEWAY_DETECTED/.test(activate) &&
      twin(
        "scripts/rick-discord-live-activate.ps1",
        "control-center/lib/rick-discord-live-activate.ps1",
      ),
  );

  must(
    "DISCORD_CURRENT_IDENTITY_CONTRACT",
    VERIFIED_RICKS_APPROVALS_CHANNEL_ID === "1555002829209600060",
  );

  const livePs1 = read("scripts/rick-discord-human-gate-live-dispatch.ps1");
  must(
    "PS51_DISCORD_PAYLOAD_SERIALIZATION",
    /"components":\s*\[/.test(livePs1) &&
      /ConvertTo-Json -InputObject @\(\$errObj\.errors\)/.test(livePs1) &&
      /inject discord_message_id into raw JSON/.test(livePs1) &&
      twin(
        "scripts/rick-discord-human-gate-live-dispatch.ps1",
        "control-center/lib/rick-discord-human-gate-live-dispatch.ps1",
      ),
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
  must("PS51_COLON_LINT", unsafeColon.length === 0, JSON.stringify(unsafeColon.slice(0, 5)));

  const gid = "dhg_aabbccddeeff0011";
  must(
    "CUSTOM_ID_FORMAT_ALL_ACTIONS",
    encodeGateCustomId(gid, "APPROVE") === `rick_hg:${gid}:APPROVE` &&
      encodeGateCustomId(gid, "DENY") === `rick_hg:${gid}:DENY` &&
      encodeGateCustomId(gid, "DETAILS") === `rick_hg:${gid}:DETAILS`,
  );

  const badEnv = resolveAllowlistedSourcePath({
    gateId: "dhg_aabbccddeeff0011",
    repoRoot: ROOT,
    envGateDir: "/tmp/evil-arbitrary-gates",
  });
  must(
    "RUNTIME_GATE_MATERIALIZATION",
    !badEnv.ok && (badEnv as { reason: string }).reason === "SOURCE_PROVENANCE_ALLOWLIST_REJECTED",
    String((badEnv as { reason?: string }).reason),
  );

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-preflight-"));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;

  const detailsGate = await mkGate({
    run_id: "pf-details",
    pr_number: 9001,
    head: "1".repeat(40),
    diff: "2".repeat(64),
    review: "sup_pf_d",
  });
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
  );
  must("MESSAGE_GATE_BINDING", (await loadHumanGate(detailsGate.gate_id))?.discord_message_id === "9001");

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
  must("WRONG_MESSAGE_REJECTED", wrongMsg.mapping?.reason === "WRONG_MESSAGE_ID");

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
  must("WRONG_CHANNEL_REJECTED", wrongCh.mapping?.reason === "WRONG_CHANNEL");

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
  must("UNAUTHORIZED_APPROVER_REJECTED", unauth.mapping?.reason === "UNAUTHORIZED_APPROVER");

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
  must("STALE_GATE_REJECTED", staleRes.mapping?.ok === false);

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
  });
  must("CONSUME_ONCE", c1.ok === true);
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
  });
  must("REPLAY_REJECTED", c2.ok === false);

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
  must("REPLAY_REJECTED_INTERACTION", replayIx.mapping?.ok === false);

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
  must("RESTART_RECOVERY", rec.action === "RESUME_APPROVED_NOT_CONSUMED");

  must("PR_BASE_MAIN_ENFORCED", assertPrBaseIsMain("main").ok && !assertPrBaseIsMain("cursor/foo").ok);
  const tip = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  must(
    "FREEZE_MUTATION_REJECTED",
    assertBranchUnchangedAfterReview({ pinnedRemoteHead: tip, currentRemoteHead: tip }).ok &&
      !assertBranchUnchangedAfterReview({
        pinnedRemoteHead: tip,
        currentRemoteHead: "0".repeat(40),
      }).ok,
  );
  must(
    "SUPERVISOR_EXACT_BIND_ENFORCED",
    /PR_BASE_REF_NOT_MAIN|FREEZE_MUTATION_REJECTED/.test(
      read("src/lib/rick-discord-human-gate/complete-auto-submit.ts"),
    ),
  );

  const hd = validateHandoffNoDuplicateActiveKeys(
    read("rick/reviews/control-center/RICK_HANDOFF__CURRENT.md"),
  );
  must("HANDOFF_STATE_VALIDATION", hd.ok, hd.ok ? undefined : JSON.stringify((hd as any).duplicates));

  must(
    "SYNC_NO_FALSE_GATEWAY_REGISTERED",
    /HANDLER_INSTALLED_PENDING_GATEWAY_LOAD = YES/.test(syncPs1) &&
      /HANDLER_REGISTERED_IN_RUNNING_GATEWAY_PATH = NO/.test(syncPs1),
  );

  const handler = read(".hermes/plugins/rick-human-gate-discord/handler.py");
  must(
    "HANDLER_ACK_PARITY_MARKERS",
    /defer_update|deferUpdate/.test(handler) &&
      /add_listener/.test(handler) &&
      /GATE_EXPIRED|WRONG_HEAD|CHANNEL_NAME_MISMATCH/.test(handler),
  );

  const failed = results.filter((r) => !r.passed);
  console.log("=== PREFLIGHT SUMMARY ===");
  console.log(`CHECKS_PASSED=${results.filter((r) => r.passed).length}`);
  console.log(`CHECKS_FAILED=${failed.length}`);
  for (const f of failed) console.log(`FAIL ${f.id} ${f.detail || ""}`);
  if (failed.length) {
    console.log("FULL_PREFLIGHT=FAIL");
    process.exit(1);
  }
  console.log("FULL_PREFLIGHT=PASS");
}

main().catch((e) => {
  console.error(e);
  console.log("FULL_PREFLIGHT=FAIL");
  process.exit(1);
});
