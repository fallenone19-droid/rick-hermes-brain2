#!/usr/bin/env npx tsx
/**
 * After Supervisor APPROVE on Slice B: create durable human merge gate.
 * Attempt Discord dispatch (fail-closed without bot token).
 * Does NOT merge.
 *
 * PR base comes from authoritative origin pr view — NEVER hard-coded "main".
 */
import fs from "node:fs";
import path from "node:path";
import {
  LiveDiscordHumanGateAdapter,
  FixtureLiveDiscordTransport,
  resolveVerifiedApprovalsChannelBinding,
  supervisorApproveToHumanGate,
  fetchAuthoritativePrMetadata,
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

  const prNumber = 384;
  const repoDir = process.cwd();
  const auth = fetchAuthoritativePrMetadata({ repoDir, prNumber });
  if (!auth.ok) {
    throw new Error(
      `ORIGIN_PR_VIEW_UNAVAILABLE:${auth.reason}:${auth.detail || ""}`,
    );
  }
  // Authoritative base must be main — caller hard-code removed
  if (auth.meta.baseRef !== "main") {
    throw new Error(`PR_BASE_REF_NOT_MAIN:${auth.meta.baseRef}`);
  }

  const binding = resolveVerifiedApprovalsChannelBinding();
  const hasBot = Boolean(process.env.DISCORD_BOT_TOKEN?.trim());
  const adapter = hasBot
    ? LiveDiscordHumanGateAdapter.fromEnv()
    : new LiveDiscordHumanGateAdapter(
        binding,
        new FixtureLiveDiscordTransport(),
      );

  // The manifest base must agree with the authoritative PR base — a manifest
  // frozen against a different base cannot bind this gate.
  const manifestBaseCommit = m.BASE_COMMIT || m.SOURCE_BASE_COMMIT;
  if (!manifestBaseCommit) {
    throw new Error("BASE_COMMIT_REQUIRED_IN_MANIFEST");
  }
  if (manifestBaseCommit.toLowerCase() !== auth.meta.baseSha.toLowerCase()) {
    throw new Error(
      `MANIFEST_BASE_COMMIT_NOT_AUTHORITATIVE:${manifestBaseCommit}:${auth.meta.baseSha}`,
    );
  }

  const dispatch = await supervisorApproveToHumanGate({
    adapter,
    run_id: "autonomous-roadmap-mvp-slice-b-pr384",
    stage_id: "autonomous-roadmap-execution-mvp-discord-human-gate",
    task_id: "slice-b-pr384-merge",
    roadmap_item: "AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE",
    pr_number: prNumber,
    branch: "cursor/autonomous-roadmap-mvp-slice-b-dde4",
    bound_head: m.FINAL_REMOTE_HEAD,
    bound_diff_sha256: m.COMPLETE_DIFF_SHA256,
    bound_base_sha: auth.meta.baseSha,
    bound_base_ref: auth.meta.baseRef,
    supervisor_review_id: m.OPENAI_REVIEW_ID,
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    repoDir,
    pinnedAuthoritativeBaseSha: auth.meta.baseSha,
    // No callerClaimedPrBaseRef — authoritative metadata is sole source
  });

  const mode = hasBot ? "LIVE_BOT" : "FIXTURE_TRANSPORT_CLOUD_NO_BOT_TOKEN";
  const payload = {
    mode,
    live_gate_dispatch_status: binding.live_gate_dispatch,
    human_gate_channel_id: binding.human_gate_channel_id,
    human_gate_channel_verified: binding.human_gate_channel_verified,
    authoritative_pr_base_ref: auth.meta.baseRef,
    authoritative_pr_base_source: auth.meta.source,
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
  console.log(`PR_BASE_REF=${auth.meta.baseRef}`);
  console.log(`PR_BASE_SOURCE=${auth.meta.source}`);
  console.log(`MESSAGE_ID=${dispatch.ok ? dispatch.messageId : "NONE"}`);
  console.log(`MERGE_AUTHORIZED=NO`);
  console.log(`HUMAN_GATE_FILE=${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
