#!/usr/bin/env npx tsx
/**
 * Local publish/pull/tamper-reject smoke for refs/rick-gates transport.
 * Also asserts sync-hermes packages planner-wsl + gates-ref-poll.
 *
 * HOURLY_UNATTENDED_POLLING=OFF
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  RICK_GATES_REF_PREFIX,
  buildGateRefBundle,
  fetchVerifyAndMaterializeGateRef,
  gateRefName,
  publishGateToRickGatesRef,
} from "../src/lib/rick-discord-human-gate/gate-ref-transport";
import {
  DISCORD_HUMAN_GATE_SCHEMA,
  type DiscordHumanGate,
} from "../src/lib/rick-discord-human-gate/types";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

function main(): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-gates-smoke-"));
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(repo);
  execFileSync("git", ["init"], { cwd: repo });
  execFileSync("git", ["config", "user.email", "rick@test.local"], {
    cwd: repo,
  });
  execFileSync("git", ["config", "user.name", "Rick"], { cwd: repo });
  fs.writeFileSync(path.join(repo, "README"), "gates\n");
  execFileSync("git", ["add", "README"], { cwd: repo });
  execFileSync("git", ["commit", "-m", "init"], { cwd: repo });

  const hermes = path.join(tmp, "hermes");
  fs.mkdirSync(hermes);

  const head = "a".repeat(40);
  const base = "b".repeat(40);
  const diff = "c".repeat(64);
  const gate = {
    schemaVersion: 1 as const,
    kind: DISCORD_HUMAN_GATE_SCHEMA,
    gate_id: "dhg_abcdef0123456789",
    gate_type: "PR_MERGE" as const,
    roadmap_item: "phase9-scan-receipt",
    stage_id: "continuous-endstate",
    task_id: null,
    run_id: "run_gates_ref_smoke",
    requested_action: "MERGE_APPROVED_PR",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    pr_number: 451,
    branch: "cursor/continuous-endstate-693d",
    bound_head: head,
    bound_diff_sha256: diff,
    bound_base_ref: "main",
    bound_base_sha: base,
    supervisor_review_id: "sup_test",
    supervisor_verdict: "APPROVE",
    raw_external_verdict: "APPROVE",
    normalized_internal_verdict: "APPROVE",
    created_at: new Date().toISOString(),
    expires_at: null,
    status: "PENDING" as const,
    approved_by: null,
    approved_at: null,
    denied_at: null,
    stale_at: null,
    stale_reason: null,
    consumed_at: null,
    execution_receipt_id: null,
    discord_message_id: null,
    human_gate_channel_id: "1555002829209600060",
    human_gate_channel_name: "#ricks-approvals" as const,
    human_gate_channel_verified: true,
    walls: {
      businessOperationsGate: "CLOSED" as const,
      liveAuthorityDecisionD: "NOT_AUTHORIZED" as const,
      authorityExpansion: "NO" as const,
      autoUpdate: "NO" as const,
      hourlyUnattendedPolling: "OFF" as const,
    },
  } satisfies DiscordHumanGate;

  const { gateSha256 } = buildGateRefBundle(gate);
  assert.match(gateSha256, /^[0-9a-f]{64}$/);
  pass("bundle hash");

  const pub = publishGateToRickGatesRef({
    gate,
    repoDir: repo,
    skipPush: true,
  });
  assert.equal(pub.ok, true, pub.reason + " " + (pub.detail || ""));
  assert.equal(pub.ref, gateRefName(gate.gate_id));
  assert.ok(pub.ref?.startsWith(RICK_GATES_REF_PREFIX));
  pass("publish local ref");

  const pull = fetchVerifyAndMaterializeGateRef({
    gateId: gate.gate_id,
    repoDir: repo,
    hermesHome: hermes,
    localOnly: true,
  });
  assert.equal(pull.ok, true, pull.reason);
  assert.equal(pull.gateSha256, gateSha256);
  assert.ok(pull.ingressPath && fs.existsSync(pull.ingressPath));
  assert.ok(pull.runtimePath && fs.existsSync(pull.runtimePath));
  const runtime = JSON.parse(fs.readFileSync(pull.runtimePath!, "utf8"));
  assert.equal(runtime.gate_id, gate.gate_id);
  assert.equal(runtime.bound_head, head);
  pass("fetch verify materialize");

  const bad: DiscordHumanGate = {
    ...gate,
    gate_id: "dhg_badbadbadbadbad1",
    bound_head: "d".repeat(40),
  };
  const pub2 = publishGateToRickGatesRef({
    gate: bad,
    repoDir: repo,
    skipPush: true,
  });
  assert.equal(pub2.ok, true);
  const cat = execFileSync("git", ["cat-file", "-p", gateRefName(bad.gate_id)], {
    cwd: repo,
    encoding: "utf8",
  });
  const bundle = JSON.parse(cat) as { gate_sha256: string };
  bundle.gate_sha256 = "0".repeat(64);
  const badPath = path.join(tmp, "bad.json");
  fs.writeFileSync(badPath, JSON.stringify(bundle, null, 2) + "\n");
  const blob = execFileSync("git", ["hash-object", "-w", badPath], {
    cwd: repo,
    encoding: "utf8",
  }).trim();
  execFileSync("git", ["update-ref", gateRefName(bad.gate_id), blob], {
    cwd: repo,
  });
  const pullBad = fetchVerifyAndMaterializeGateRef({
    gateId: bad.gate_id,
    repoDir: repo,
    hermesHome: hermes,
    localOnly: true,
  });
  assert.equal(pullBad.ok, false);
  assert.equal(pullBad.reason, "GATE_SHA256_MISMATCH");
  pass("reject sha256 mismatch");

  const sync = fs.readFileSync("scripts/sync-hermes.ps1", "utf8");
  assert.match(sync, /rick-gates-ref-poll\.ps1/);
  assert.match(sync, /rick-discord-auto-dispatch-planner-wsl\.sh/);
  assert.match(sync, /HERMES_GATES_REF_POLL_SCRIPTS_PACKAGED/);
  assert.match(sync, /RICK_GATES_REF_POLL_LOGS_DIR/);
  const pollPs1 = fs.readFileSync("scripts/rick-gates-ref-poll.ps1", "utf8");
  assert.match(pollPs1, /MINUTE/);
  assert.match(pollPs1, /MO 1/);
  assert.match(pollPs1, /NOTIFICATION_ONLY/);
  assert.match(pollPs1, /RICK_GATES_REF_POLL_V1/);
  assert.match(pollPs1, /HOURLY_UNATTENDED_POLLING=OFF/);
  assert.match(pollPs1, /WindowStyle Hidden/);
  assert.match(pollPs1, /rick-gates-ref-poll-runner\.sh/);
  assert.doesNotMatch(pollPs1, /bash\s+-lc\s+@"/);
  assert.match(pollPs1, /POLL_WSL_NONZERO/);
  assert.match(pollPs1, /rick-gates-ref-poll-launch\.cmd/);
  assert.match(pollPs1, /SCHTASKS_TR_TOO_LONG/);
  assert.match(pollPs1, /Install-RickGatesPollHermesScripts/);
  assert.match(pollPs1, /rick-gates-ref-poll-logs/);
  const plannerWsl = fs.readFileSync(
    "scripts/rick-discord-auto-dispatch-planner-wsl.sh",
    "utf8",
  );
  assert.match(plannerWsl, /WORKTREE_REFRESH_REFUSED/);
  pass("packaging + poll schedule markers");

  console.log("RICK_GATES_REF_TRANSPORT_SMOKE=PASS");
}

main();
