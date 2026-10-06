#!/usr/bin/env npx tsx
/**
 * Focused regression: Windows live-dispatch is gate-type-aware for
 * PR_MERGE + ROADMAP_TRANSITION (transport packaging repair).
 * No live Discord. No gate mutation. No Slice 2 start.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function pass(msg: string) {
  console.log(`PASS ${msg}`);
}

function read(p: string): string {
  return fs.readFileSync(p, "utf8");
}

function sha256File(p: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

const ROOT = process.cwd();
const LIVE_SRC = path.join(ROOT, "scripts/rick-discord-human-gate-live-dispatch.ps1");
const LIVE_CC = path.join(
  ROOT,
  "control-center/lib/rick-discord-human-gate-live-dispatch.ps1",
);
const SYNC = path.join(ROOT, "scripts/sync-hermes.ps1");
const EXISTING_GATE = path.join(
  ROOT,
  ".hermes/development/discord-human-gates/dhg_82d665f254cb57e9.json",
);
const EXPECTED_GATE_SHA256 =
  "86961d13e293d17c53f88ad9016a309a13e79bc8a058cf948b127e1fcd44587c";

function assertContains(hay: string, needle: string | RegExp, label: string) {
  if (typeof needle === "string") {
    assert.ok(hay.includes(needle), `missing: ${label} (${needle})`);
  } else {
    assert.match(hay, needle, `missing: ${label}`);
  }
}

function assertNotMandatoryMergeParams(ps1: string) {
  // Merge-specific params must NOT be Mandatory=$true (root defect after PR410).
  const start = ps1.indexOf("param(");
  assert.ok(start >= 0, "param() block present");
  // Find matching close paren for param(
  let depth = 0;
  let end = -1;
  for (let i = start + "param".length; i < ps1.length; i++) {
    const ch = ps1[i];
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  assert.ok(end > start, "param() block closed");
  const paramBlock = ps1.slice(start, end + 1);
  for (const name of [
    "PrNumber",
    "Branch",
    "BoundHead",
    "CompleteDiffSha256",
    "SupervisorReviewId",
    "SupervisorVerdict",
  ]) {
    const re = new RegExp(
      `\\[Parameter\\([^\\]]*Mandatory\\s*=\\s*\\$true[^\\]]*\\)\\][^\\n]*\\$${name}\\b`,
      "i",
    );
    assert.equal(re.test(paramBlock), false, `${name} must not be Mandatory=$true`);
  }
  // GateId/RunId/StageId remain mandatory — that is fine.
  assertContains(paramBlock, /\$AdvanceFrom/, "AdvanceFrom diagnostic param");
  assertContains(paramBlock, /\$AdvanceTo/, "AdvanceTo diagnostic param");
  assertContains(paramBlock, /\$GateType/, "GateType diagnostic param");
}

/** Simulate durable-gate bind rules mirrored by the repaired PS1 (fail-closed). */
function validateTransitionGateForDispatch(
  gate: Record<string, unknown>,
  opts: {
    channelId?: string;
    cliAdvanceFrom?: string;
    cliAdvanceTo?: string;
  } = {},
): { ok: boolean; reason: string } {
  const channelId = opts.channelId ?? "1555002829209600060";
  if (gate.kind !== "discord_human_gate_v1") {
    return { ok: false, reason: "SOURCE_GATE_SCHEMA_INVALID" };
  }
  if (gate.gate_type !== "ROADMAP_TRANSITION") {
    return { ok: false, reason: "GATE_TYPE_NOT_ROADMAP_TRANSITION" };
  }
  if (gate.requested_action !== "ADVANCE_ROADMAP") {
    return { ok: false, reason: "GATE_ACTION_NOT_ADVANCE_ROADMAP" };
  }
  if (gate.status !== "PENDING") {
    return { ok: false, reason: "WINDOWS_RUNTIME_GATE_NOT_PENDING" };
  }
  if (gate.consumed_at != null && String(gate.consumed_at) !== "") {
    return { ok: false, reason: "CONSUMED_GATE_REJECTED" };
  }
  if (gate.merge_forbidden !== true) {
    return { ok: false, reason: "MERGE_FORBIDDEN_REQUIRED" };
  }
  if (!gate.advance_from || String(gate.advance_from).trim() === "") {
    return { ok: false, reason: "ADVANCE_FROM_MISSING" };
  }
  if (!gate.advance_to || String(gate.advance_to).trim() === "") {
    return { ok: false, reason: "ADVANCE_TO_MISSING" };
  }
  if (gate.human_gate_channel_id !== channelId) {
    return { ok: false, reason: "WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH" };
  }
  if (gate.human_gate_channel_verified !== true) {
    return { ok: false, reason: "HUMAN_GATE_CHANNEL_NOT_VERIFIED" };
  }
  const walls = gate.walls as Record<string, string> | undefined;
  if (!walls || walls.businessOperationsGate !== "CLOSED") {
    return { ok: false, reason: "BUSINESS_OPERATIONS_GATE_NOT_CLOSED" };
  }
  if (walls.liveAuthorityDecisionD !== "NOT_AUTHORIZED") {
    return { ok: false, reason: "LIVE_AUTHORITY_DECISION_D_NOT_NOT_AUTHORIZED" };
  }
  if (walls.authorityExpansion !== "NO") {
    return { ok: false, reason: "AUTHORITY_EXPANSION_NOT_NO" };
  }
  if (
    opts.cliAdvanceFrom &&
    opts.cliAdvanceFrom.trim() !== String(gate.advance_from).trim()
  ) {
    return { ok: false, reason: "CLI_ADVANCE_FROM_NE_GATE" };
  }
  if (
    opts.cliAdvanceTo &&
    opts.cliAdvanceTo.trim() !== String(gate.advance_to).trim()
  ) {
    return { ok: false, reason: "CLI_ADVANCE_TO_NE_GATE" };
  }
  // PR fields intentionally null — must not be required
  return { ok: true, reason: "OK" };
}

function buildTransitionContent(gate: {
  gate_id: string;
  run_id: string;
  advance_from: string;
  advance_to: string;
}): string {
  return [
    "**Rick is ready to continue the roadmap**",
    "",
    "Completed:",
    gate.advance_from,
    "",
    "Next:",
    gate.advance_to,
    "",
    "Action: `ADVANCE_ROADMAP` (ADVANCE_FROM → ADVANCE_TO only)",
    `gate_id=\`${gate.gate_id}\``,
    `run_id=\`${gate.run_id}\``,
    "",
    "APPROVE authorizes ONLY this exact bound roadmap transition.",
    "It does NOT authorize a merge.",
    "It does NOT open BUSINESS_OPERATIONS_GATE.",
    "DETAILS grants no authority. DENY grants no authority. Replay is rejected.",
  ].join("\n");
}

async function main(): Promise<void> {
  console.log("=== ROADMAP_TRANSITION live-dispatch packaging smoke ===\n");

  assert.equal(fs.existsSync(LIVE_SRC), true);
  assert.equal(fs.existsSync(LIVE_CC), true);
  assert.equal(
    fs.readFileSync(LIVE_SRC).equals(fs.readFileSync(LIVE_CC)),
    true,
    "scripts/ and control-center/lib/ twins must be byte-identical",
  );
  pass("1/18 twin packaging identical (scripts ↔ control-center/lib)");

  const ps1 = read(LIVE_SRC);
  const sync = read(SYNC);

  assertContains(ps1, "GATE_TYPE_AWARE_DISPATCH=YES", "gate-type-aware marker");
  assertContains(
    ps1,
    "ROADMAP_TRANSITION_DISPATCH_SUPPORTED=YES",
    "RT dispatch supported marker",
  );
  assertContains(ps1, "ROADMAP_ADVANCED=NO", "ROADMAP_ADVANCED=NO output");
  assertContains(ps1, "MERGE_AUTHORIZED=NO", "MERGE_AUTHORIZED=NO");
  assertContains(ps1, "LIVE_AUTHORITY_EXECUTED=NO", "LIVE_AUTHORITY_EXECUTED=NO");
  assertNotMandatoryMergeParams(ps1);
  // PS5.1: bare `void $x` aborts Windows runtime (live failure after PR411).
  assert.equal(/\bvoid\s+\$contentJson\b/.test(ps1), false);
  assert.equal(/\bvoid\s+\$componentsJson\b/.test(ps1), false);
  assert.equal(
    ps1.split(/\r?\n/).filter((l) => /^\s*void(\s|\(|$)/.test(l.replace(/#.*$/, ""))).length,
    0,
  );
  pass("2/18 params optional + AdvanceFrom/To + markers (no PrNumber prompt)");

  // PR_MERGE path retained
  assertContains(ps1, 'ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD', "PR_MERGE scope");
  assertContains(ps1, "BLOCKER=PR_NUMBER_REQUIRED", "merge still requires PrNumber when merge fields present");
  assertContains(ps1, "BLOCKER=BOUND_HEAD_INVALID", "merge BoundHead check");
  assertContains(ps1, "BLOCKER=GATE_ACTION_NOT_MERGE", "merge requested_action check");
  assertContains(ps1, "GATE_BOUND_BASE_REF_REQUIRED", "merge base ref required");
  assertContains(ps1, "**RICK HUMAN MERGE GATE**", "merge Discord UX");
  pass("3/18 PR_MERGE dispatch path retained");

  // ROADMAP_TRANSITION path
  assertContains(ps1, "Test-RickIsRoadmapTransitionGate", "transition detector");
  assertContains(ps1, "ONLY_ADVANCE_FROM_TO_BOUND_ROADMAP_ITEMS", "transition scope");
  assertContains(ps1, "ADVANCE_FROM_MISSING", "missing advance_from fail-closed");
  assertContains(ps1, "ADVANCE_TO_MISSING", "missing advance_to fail-closed");
  assertContains(ps1, "CLI_ADVANCE_FROM_NE_GATE", "CLI AdvanceFrom mismatch");
  assertContains(ps1, "CLI_ADVANCE_TO_NE_GATE", "CLI AdvanceTo mismatch");
  assertContains(ps1, "MERGE_FORBIDDEN_REQUIRED", "merge_forbidden required");
  assertContains(ps1, "GATE_ACTION_NOT_ADVANCE_ROADMAP", "wrong requested_action");
  assertContains(ps1, "CONSUMED_GATE_REJECTED", "stale/consumed fail-closed");
  assertContains(ps1, "WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH", "wrong channel");
  assertContains(ps1, "N/A_ROADMAP_TRANSITION", "PR fields N/A for transition");
  assertContains(ps1, "PR_NUMBER_NOT_REQUIRED_UNTIL_GATE_TYPE_KNOWN=YES", "no early PrNumber");
  assertContains(ps1, "CLI_GATE_TYPE=DEFER_TO_DURABLE_GATE", "defer to durable gate");
  assertContains(
    ps1,
    "**Rick is ready to continue the roadmap**",
    "transition Discord UX",
  );
  assertContains(ps1, "It does NOT authorize a merge.", "no-merge UX");
  assertContains(
    ps1,
    "It does NOT open BUSINESS_OPERATIONS_GATE.",
    "no-BOG UX",
  );
  pass("4/18 ROADMAP_TRANSITION fail-closed + UX markers");

  // custom_id + message-id attach
  assertContains(ps1, /rick_hg:\$\{GateId\}:APPROVE/, "APPROVE custom_id binds gate");
  assertContains(ps1, /rick_hg:\$\{GateId\}:DENY/, "DENY custom_id");
  assertContains(ps1, /rick_hg:\$\{GateId\}:DETAILS/, "DETAILS custom_id");
  assertContains(ps1, "Attach-RickDiscordMessageId", "message-id attach");
  assertContains(ps1, "ATTACH_DISCORD_MESSAGE_ID=PASS", "attach pass marker");
  assertContains(ps1, "MESSAGE_ID_ATTACH_FAILED", "attach fail-closed");
  pass("5/18 custom_id bind + message-id attachment");

  // sync-hermes packages repaired dispatcher
  assertContains(
    sync,
    "rick-discord-human-gate-live-dispatch.ps1",
    "sync packages live-dispatch",
  );
  assertContains(
    sync,
    String.raw`scripts\rick-discord-human-gate-live-dispatch.ps1`,
    "sync prefers scripts/",
  );
  assertContains(
    sync,
    String.raw`control-center\lib\rick-discord-human-gate-live-dispatch.ps1`,
    "sync fallback control-center/lib",
  );
  pass("6/18 sync-hermes packages Windows-installed dispatcher");

  // Existing gate reusable proof (do NOT mutate)
  assert.equal(fs.existsSync(EXISTING_GATE), true, "existing transition gate present");
  const gateRaw = fs.readFileSync(EXISTING_GATE);
  const gateSha = crypto.createHash("sha256").update(gateRaw).digest("hex");
  assert.equal(gateSha, EXPECTED_GATE_SHA256, "RAW_GATE_SHA256 unchanged");
  const gate = JSON.parse(gateRaw.toString("utf8")) as Record<string, unknown>;
  assert.equal(gate.gate_id, "dhg_82d665f254cb57e9");
  assert.equal(gate.gate_type, "ROADMAP_TRANSITION");
  assert.equal(gate.requested_action, "ADVANCE_ROADMAP");
  assert.equal(gate.status, "PENDING");
  assert.equal(gate.consumed_at, null);
  assert.equal(gate.merge_forbidden, true);
  assert.equal(gate.pr_number, null);
  assert.equal(gate.branch, null);
  assert.equal(gate.bound_head, null);
  assert.equal(gate.bound_diff_sha256, null);
  assert.equal(gate.supervisor_review_id, null);
  assert.equal(gate.advance_from, "PHASE_9_OPPORTUNITY_ENGINE");
  assert.equal(gate.advance_to, "CONTROL_CENTER_ROADMAP_10_SLICE_2");

  const ok = validateTransitionGateForDispatch(gate);
  assert.equal(ok.ok, true, `existing gate should bind: ${ok.reason}`);
  pass("7/18 EXISTING_TRANSITION_GATE_REUSABLE=YES (dhg_82d665f254cb57e9)");

  // Fail-closed simulations (mirror PS1 blockers)
  assert.equal(
    validateTransitionGateForDispatch({ ...gate, advance_from: "" }).reason,
    "ADVANCE_FROM_MISSING",
  );
  assert.equal(
    validateTransitionGateForDispatch({ ...gate, advance_to: "" }).reason,
    "ADVANCE_TO_MISSING",
  );
  assert.equal(
    validateTransitionGateForDispatch(gate, {
      cliAdvanceFrom: "WRONG_PHASE",
    }).reason,
    "CLI_ADVANCE_FROM_NE_GATE",
  );
  assert.equal(
    validateTransitionGateForDispatch(gate, {
      cliAdvanceTo: "WRONG_NEXT",
    }).reason,
    "CLI_ADVANCE_TO_NE_GATE",
  );
  assert.equal(
    validateTransitionGateForDispatch({ ...gate, merge_forbidden: false }).reason,
    "MERGE_FORBIDDEN_REQUIRED",
  );
  assert.equal(
    validateTransitionGateForDispatch({
      ...gate,
      requested_action: "MERGE_APPROVED_PR",
    }).reason,
    "GATE_ACTION_NOT_ADVANCE_ROADMAP",
  );
  assert.equal(
    validateTransitionGateForDispatch(gate, {
      channelId: "0000000000000000000",
    }).reason,
    "WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH",
  );
  assert.equal(
    validateTransitionGateForDispatch({
      ...gate,
      consumed_at: "2026-10-04T00:00:00.000Z",
    }).reason,
    "CONSUMED_GATE_REJECTED",
  );
  assert.equal(
    validateTransitionGateForDispatch({ ...gate, status: "STALE" }).reason,
    "WINDOWS_RUNTIME_GATE_NOT_PENDING",
  );
  pass("8/18 fail-closed: missing advance / CLI mismatch / merge_forbidden / action / channel / consumed");

  // UX + custom id for existing gate
  const content = buildTransitionContent({
    gate_id: String(gate.gate_id),
    run_id: String(gate.run_id),
    advance_from: String(gate.advance_from),
    advance_to: String(gate.advance_to),
  });
  assert.match(content, /Rick is ready to continue the roadmap/);
  assert.match(content, /PHASE_9_OPPORTUNITY_ENGINE/);
  assert.match(content, /CONTROL_CENTER_ROADMAP_10_SLICE_2/);
  assert.match(content, /does NOT authorize a merge/);
  assert.match(content, /does NOT open BUSINESS_OPERATIONS_GATE/);
  const approveCid = `rick_hg:${gate.gate_id}:APPROVE`;
  assert.equal(approveCid, "rick_hg:dhg_82d665f254cb57e9:APPROVE");
  pass("9/18 transition UX + APPROVE custom_id binds exact gate");

  // Authority walls on dispatch markers
  assertContains(ps1, "BUSINESS_OPERATIONS_GATE=CLOSED", "BOG closed output");
  assertContains(ps1, "LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED", "Decision D");
  assertContains(ps1, "AUTHORITY_EXPANSION=NO", "authority expansion NO");
  // Transition success path must emit the triad
  const rtBlockStart = ps1.indexOf('if ($durableGateMode -eq "ROADMAP_TRANSITION")');
  assert.ok(rtBlockStart > 0, "ROADMAP_TRANSITION post-bind block present");
  const rtBlock = ps1.slice(rtBlockStart, rtBlockStart + 8000);
  assertContains(rtBlock, "MERGE_AUTHORIZED=NO", "RT MERGE_AUTHORIZED=NO");
  assertContains(rtBlock, "LIVE_AUTHORITY_EXECUTED=NO", "RT LIVE_AUTHORITY_EXECUTED=NO");
  assertContains(rtBlock, "ROADMAP_ADVANCED=NO", "RT ROADMAP_ADVANCED=NO");
  pass("10/18 ROADMAP_TRANSITION dispatch authority triad");

  // Prove we did not mutate the gate during this smoke
  assert.equal(sha256File(EXISTING_GATE), EXPECTED_GATE_SHA256);
  console.log("\nEXISTING_TRANSITION_GATE_REUSABLE=YES");
  console.log("GATE_dhg_82d665f254cb57e9_MUTATED=NO");
  console.log("SLICE_2_STARTED=NO");
  console.log("AUTHORITY_EXPANSION=NO");
  console.log("BUSINESS_OPERATIONS_GATE=CLOSED");
  console.log("PACKAGING_REGRESSION=PASS");
  console.log("ROADMAP_TRANSITION_DISPATCH_REGRESSION=PASS");
  console.log("\nALL PASS — roadmap-transition live-dispatch packaging smoke");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
