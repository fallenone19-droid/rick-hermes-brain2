#!/usr/bin/env npx tsx
/**
 * After Supervisor APPROVE on Slice B: create durable human merge gate.
 * Attempt Discord dispatch (fail-closed without bot token).
 * Does NOT merge.
 */
import fs from "node:fs";
import path from "node:path";
import {
  LiveDiscordHumanGateAdapter,
  FixtureLiveDiscordTransport,
  resolveVerifiedApprovalsChannelBinding,
  supervisorApproveToHumanGate,
  persistWaitingTask,
} from "../src/lib/rick-discord-human-gate";

const MANIFEST = "/opt/cursor/artifacts/PR384_SLICE_B_COMPLETE/manifest.txt";
const OUT = "/opt/cursor/artifacts/PR384_SLICE_B_HUMAN_GATE.json";

function readManifest(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(MANIFEST, "utf8").split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1);
  }
  return out;
}

async function main() {
  const m = readManifest();
  if (m.SUPERVISOR_VERDICT !== "APPROVE") {
    throw new Error("GATE_REQUIRES_SUPERVISOR_APPROVE");
  }
  const dir = "/opt/cursor/artifacts/PR384_SLICE_B_GATES";
  fs.mkdirSync(dir, { recursive: true });
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;
  process.env.RICK_WAITING_TASKS_PATH = path.join(dir, "WAITING_TASKS.json");

  const binding = resolveVerifiedApprovalsChannelBinding();
  const hasBot = Boolean(process.env.DISCORD_BOT_TOKEN?.trim());
  const adapter = hasBot
    ? LiveDiscordHumanGateAdapter.fromEnv()
    : new LiveDiscordHumanGateAdapter(
        binding,
        new FixtureLiveDiscordTransport(),
      );

  const dispatch = await supervisorApproveToHumanGate({
    adapter,
    run_id: "autonomous-roadmap-mvp-slice-b-pr384",
    stage_id: "autonomous-roadmap-execution-mvp-discord-human-gate",
    task_id: "slice-b-pr384-merge",
    roadmap_item: "AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE",
    pr_number: 384,
    branch: "cursor/autonomous-roadmap-mvp-slice-b-dde4",
    bound_head: m.FINAL_REMOTE_HEAD,
    bound_diff_sha256: m.COMPLETE_DIFF_SHA256,
    supervisor_review_id: m.OPENAI_REVIEW_ID,
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    prBaseRef: "main",
    repoDir: process.cwd(),
  });

  const mode = hasBot ? "LIVE_BOT" : "FIXTURE_TRANSPORT_CLOUD_NO_BOT_TOKEN";
  const payload = {
    mode,
    live_gate_dispatch_status: binding.live_gate_dispatch,
    human_gate_channel_id: binding.human_gate_channel_id,
    human_gate_channel_verified: binding.human_gate_channel_verified,
    dispatch_ok: dispatch.ok,
    dispatch_mode: "ok" in dispatch && dispatch.ok ? dispatch.mode : (dispatch as { mode: string }).mode,
    reason: dispatch.ok ? null : (dispatch as { reason: string }).reason,
    fabricated: dispatch.ok ? false : (dispatch as { fabricated: false }).fabricated,
    gate: dispatch.gate,
    merge_authorized: false,
    walls: dispatch.gate.walls,
  };
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
  console.log(`GATE_ID=${dispatch.gate.gate_id}`);
  console.log(`DISPATCH_OK=${dispatch.ok ? "YES" : "NO"}`);
  console.log(`MODE=${mode}`);
  console.log(`MESSAGE_ID=${dispatch.ok ? dispatch.messageId : "NONE"}`);
  console.log(`MERGE_AUTHORIZED=NO`);
  console.log(`HUMAN_GATE_FILE=${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
