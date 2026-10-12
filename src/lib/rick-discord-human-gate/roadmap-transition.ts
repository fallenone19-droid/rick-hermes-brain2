/**
 * Discord roadmap-transition human gate.
 * APPROVE authorizes ONLY ADVANCE_FROM → ADVANCE_TO for an already-defined item.
 * Never merge / spend / publish / BOG / Decision D / invent work / Supervisor bypass.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { wakeDevOrchestrator } from "@/lib/rick-development-supervisor/approval-ingest";
import {
  attachDiscordMessageId,
  applyDiscordDecision,
  applyDetailsInteraction,
  loadHumanGate,
  markGateStale,
} from "./gate-store";
import {
  assertLiveDispatchAllowed,
  unresolvedApprovalsChannelBinding,
} from "./channel-binding";
import {
  resolveVerifiedApprovalsChannelBinding,
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
  isAuthorizedApproverIdentity,
} from "./verified-channel";
import { persistWaitingTask, clearWaitingTask } from "./waiting-tasks";
import { encodeGateCustomId } from "./interaction-mapping";
import type {
  DiscordHumanGate,
  HumanGateChannelBinding,
} from "./types";
import {
  ALLOWED_GATED_ACTION_ROADMAP_ADVANCE,
  DISCORD_HUMAN_GATE_SCHEMA,
  HUMAN_GATE_CHANNEL_NAME,
  ROADMAP_TRANSITION_SCOPE,
} from "./types";
import type { DiscordGateDispatchResult } from "./discord-adapter";
import type { LiveDiscordTransport } from "./live-discord-adapter";
import { rickRepoRoot } from "../rick-repo-root";

/** Canonical locked-plan / CC roadmap item ids (existing only — never invent). */
export const ROADMAP_ITEM_PHASE_9 = "PHASE_9_OPPORTUNITY_ENGINE" as const;
export const ROADMAP_ITEM_PHASE_10 = "PHASE_10_AI_LAB" as const;
export const ROADMAP_ITEM_PHASE_11 = "PHASE_11_MODEL_MANAGER" as const;
export const ROADMAP_ITEM_PHASE_12 = "PHASE_12_CLOUD_LOCAL_HYBRID" as const;
export const ROADMAP_ITEM_PHASE_13 = "PHASE_13_AUTONOMY_SYSTEM" as const;
export const ROADMAP_ITEM_PHASE_14 = "PHASE_14_LEARN_FROM_RESULTS" as const;
export const ROADMAP_ITEM_PHASE_15 = "PHASE_15_COMMAND_CENTER" as const;
export const ROADMAP_ITEM_CC_10_SLICE_2 =
  "CONTROL_CENTER_ROADMAP_10_SLICE_2" as const;
export const ROADMAP_ITEM_CC_11 = "CONTROL_CENTER_ROADMAP_11" as const;
export const ROADMAP_ITEM_AUTONOMOUS_MVP =
  "AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE" as const;

export type RoadmapItemStatus =
  | "COMPLETE"
  | "BUILT"
  | "NOT_STARTED"
  | "PARKED"
  | "BLOCKED_UNTIL_ORDER"
  | "UNKNOWN";

export type NextRoadmapResolution =
  | {
      outcome: "AUTO_ADVANCE";
      advance_from: string;
      advance_to: string;
      human_approval_required: false;
      reason: string;
    }
  | {
      outcome: "HUMAN_APPROVAL_REQUIRED";
      advance_from: string;
      advance_to: string;
      human_approval_required: true;
      reason: string;
      display_completed: string;
      display_next: string;
    }
  | {
      outcome: "NO_NEXT_EXISTING_ITEM";
      advance_from: string;
      advance_to: null;
      human_approval_required: false;
      reason: string;
    };

const POSITION_PATH_DEFAULT = path.join(
  rickRepoRoot(),
  ".hermes",
  "development",
  "ROADMAP_POSITION.json",
);

const OWNER_PRIORITY_PATH_DEFAULT = path.join(
  rickRepoRoot(),
  ".hermes",
  "development",
  "OWNER_PRIORITY.json",
);

function positionPath(): string {
  if (process.env.RICK_ROADMAP_POSITION_PATH) {
    return path.resolve(process.env.RICK_ROADMAP_POSITION_PATH);
  }
  return POSITION_PATH_DEFAULT;
}

function ownerPriorityPath(): string {
  if (process.env.RICK_OWNER_PRIORITY_PATH) {
    return path.resolve(process.env.RICK_OWNER_PRIORITY_PATH);
  }
  return OWNER_PRIORITY_PATH_DEFAULT;
}

function gateStoreDir(): string {
  if (process.env.RICK_DISCORD_HUMAN_GATE_DIR) {
    return path.resolve(process.env.RICK_DISCORD_HUMAN_GATE_DIR);
  }
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    "discord-human-gates",
  );
}

function gatePath(gateId: string): string {
  return path.join(gateStoreDir(), `${gateId}.json`);
}

function newGateId(): string {
  return `dhg_${randomBytes(8).toString("hex")}`;
}

function receiptDir(): string {
  if (process.env.RICK_ROADMAP_ADVANCE_RECEIPT_DIR) {
    return path.resolve(process.env.RICK_ROADMAP_ADVANCE_RECEIPT_DIR);
  }
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    "discord-roadmap-advance-receipts",
  );
}

/** Human-readable labels for Discord UX. */
export function displayRoadmapItem(id: string): string {
  switch (id) {
    case ROADMAP_ITEM_PHASE_9:
      return "Phase 9 — Opportunity Engine";
    case ROADMAP_ITEM_PHASE_10:
      return "Phase 10 — AI Lab";
    case ROADMAP_ITEM_PHASE_11:
      return "Phase 11 — Model Manager";
    case ROADMAP_ITEM_PHASE_12:
      return "Phase 12 — Cloud / Local Hybrid";
    case ROADMAP_ITEM_PHASE_13:
      return "Phase 13 — Autonomy System";
    case ROADMAP_ITEM_PHASE_14:
      return "Phase 14 — Learn from results";
    case ROADMAP_ITEM_PHASE_15:
      return "Phase 15 — Rick Command Center";
    case ROADMAP_ITEM_CC_10_SLICE_2:
      return "Control Center Roadmap #10 Slice 2 (archive search / memory)";
    case ROADMAP_ITEM_CC_11:
      return "Control Center Roadmap #11 (attachments)";
    case ROADMAP_ITEM_AUTONOMOUS_MVP:
      return "Autonomous Roadmap Execution MVP + Discord Human Gate";
    default:
      return id;
  }
}

/**
 * Canonical next-item resolver.
 * Foundation phases 10–15 are already BUILT — do not restart them.
 * After Phase 9 complete + Slice B MVP complete, next incomplete EXISTING
 * item is Control Center Roadmap #10 Slice 2 (explicitly parked; needs order).
 */
export function resolveNextExistingRoadmapItem(opts: {
  advance_from: string;
  /** Override statuses for tests; production uses built-in canon. */
  statusById?: Partial<Record<string, RoadmapItemStatus>>;
}): NextRoadmapResolution {
  const from = String(opts.advance_from || "").trim();
  if (!from) {
    return {
      outcome: "NO_NEXT_EXISTING_ITEM",
      advance_from: from,
      advance_to: null,
      human_approval_required: false,
      reason: "ADVANCE_FROM_EMPTY",
    };
  }

  const status: Record<string, RoadmapItemStatus> = {
    [ROADMAP_ITEM_PHASE_9]: "COMPLETE",
    [ROADMAP_ITEM_PHASE_10]: "BUILT",
    [ROADMAP_ITEM_PHASE_11]: "BUILT",
    [ROADMAP_ITEM_PHASE_12]: "BUILT",
    [ROADMAP_ITEM_PHASE_13]: "BUILT",
    [ROADMAP_ITEM_PHASE_14]: "BUILT",
    [ROADMAP_ITEM_PHASE_15]: "BUILT",
    [ROADMAP_ITEM_AUTONOMOUS_MVP]: "COMPLETE",
    [ROADMAP_ITEM_CC_10_SLICE_2]: "NOT_STARTED",
    [ROADMAP_ITEM_CC_11]: "NOT_STARTED",
    ...(opts.statusById || {}),
  };

  // Never propose restarting built foundation phases 10–15.
  const incompleteQueue = [
    ROADMAP_ITEM_CC_10_SLICE_2,
    ROADMAP_ITEM_CC_11,
  ];

  if (
    from === ROADMAP_ITEM_PHASE_9 ||
    from === ROADMAP_ITEM_AUTONOMOUS_MVP ||
    from === ROADMAP_ITEM_PHASE_10 ||
    from === ROADMAP_ITEM_PHASE_11 ||
    from === ROADMAP_ITEM_PHASE_12 ||
    from === ROADMAP_ITEM_PHASE_13 ||
    from === ROADMAP_ITEM_PHASE_14 ||
    from === ROADMAP_ITEM_PHASE_15
  ) {
    for (const next of incompleteQueue) {
      const st = status[next];
      if (st === "NOT_STARTED" || st === "PARKED" || st === "BLOCKED_UNTIL_ORDER") {
        return {
          outcome: "HUMAN_APPROVAL_REQUIRED",
          advance_from: from,
          advance_to: next,
          human_approval_required: true,
          reason:
            "Explicit Michael approval required before starting parked/predefined next roadmap item (AGENTS.md / owner walls; Discord gate replaces Cursor chat stop)",
          display_completed: displayRoadmapItem(from),
          display_next: displayRoadmapItem(next),
        };
      }
    }
    return {
      outcome: "NO_NEXT_EXISTING_ITEM",
      advance_from: from,
      advance_to: null,
      human_approval_required: false,
      reason: "NO_INCOMPLETE_EXISTING_ROADMAP_ITEM",
    };
  }

  if (from === ROADMAP_ITEM_CC_10_SLICE_2) {
    const st = status[ROADMAP_ITEM_CC_11];
    if (st === "NOT_STARTED" || st === "PARKED") {
      return {
        outcome: "HUMAN_APPROVAL_REQUIRED",
        advance_from: from,
        advance_to: ROADMAP_ITEM_CC_11,
        human_approval_required: true,
        reason: "Roadmap #11 is predefined and parked until explicit approval",
        display_completed: displayRoadmapItem(from),
        display_next: displayRoadmapItem(ROADMAP_ITEM_CC_11),
      };
    }
  }

  return {
    outcome: "NO_NEXT_EXISTING_ITEM",
    advance_from: from,
    advance_to: null,
    human_approval_required: false,
    reason: "NO_MAPPED_NEXT_FOR_ADVANCE_FROM",
  };
}

export type CreateRoadmapTransitionGateInput = {
  run_id: string;
  advance_from: string;
  advance_to: string;
  completed_evidence?: string | null;
  roadmap_item?: string | null;
  stage_id?: string | null;
  task_id?: string | null;
  expires_at?: string | null;
  channelBinding?: HumanGateChannelBinding;
  scope?: string;
};

export async function createRoadmapTransitionGate(
  input: CreateRoadmapTransitionGateInput,
): Promise<DiscordHumanGate> {
  const binding = input.channelBinding ?? unresolvedApprovalsChannelBinding();
  const from = String(input.advance_from || "").trim();
  const to = String(input.advance_to || "").trim();
  if (!from || !to) throw new Error("ROADMAP_ADVANCE_BIND_REQUIRED");
  if (from === to) throw new Error("ROADMAP_ADVANCE_FROM_TO_IDENTICAL");

  const action = ALLOWED_GATED_ACTION_ROADMAP_ADVANCE;
  const scope = input.scope || ROADMAP_TRANSITION_SCOPE;
  if (scope !== ROADMAP_TRANSITION_SCOPE && !/TEST_ONLY/i.test(scope)) {
    throw new Error("ROADMAP_TRANSITION_SCOPE_INVALID");
  }

  const isTestOnly = /TEST_ONLY/i.test(scope);

  const gate: DiscordHumanGate = {
    schemaVersion: 1,
    kind: DISCORD_HUMAN_GATE_SCHEMA,
    gate_id: newGateId(),
    gate_type: "ROADMAP_TRANSITION",
    roadmap_item: input.roadmap_item ?? to,
    stage_id: input.stage_id ?? null,
    task_id: input.task_id ?? null,
    run_id: input.run_id,
    requested_action: action,
    scope,
    pr_number: null,
    branch: null,
    bound_head: null,
    bound_diff_sha256: null,
    bound_base_ref: null,
    bound_base_sha: null,
    advance_from: from,
    advance_to: to,
    completed_evidence: input.completed_evidence ?? null,
    supervisor_review_id: null,
    supervisor_verdict: null,
    raw_external_verdict: null,
    normalized_internal_verdict: null,
    created_at: new Date().toISOString(),
    expires_at: input.expires_at ?? null,
    status: "PENDING",
    approved_by: null,
    approved_at: null,
    denied_at: null,
    stale_at: null,
    stale_reason: null,
    consumed_at: null,
    execution_receipt_id: null,
    discord_message_id: null,
    human_gate_channel_id: binding.human_gate_channel_id,
    human_gate_channel_name: HUMAN_GATE_CHANNEL_NAME,
    human_gate_channel_verified: binding.human_gate_channel_verified,
    ...(isTestOnly
      ? {
          non_production: true as const,
          merge_forbidden: true as const,
          authorizes_real_actions: false as const,
        }
      : {
          // Real transition still must NEVER authorize merge/spend walls.
          merge_forbidden: true as const,
        }),
    walls: {
      businessOperationsGate: "CLOSED",
      liveAuthorityDecisionD: "NOT_AUTHORIZED",
      authorityExpansion: "NO",
      autoUpdate: "NO",
      hourlyUnattendedPolling: "OFF",
    },
  };

  await fs.mkdir(gateStoreDir(), { recursive: true });
  await writeAtomicJson(gatePath(gate.gate_id), gate);
  return gate;
}

export function buildRoadmapTransitionMessageContent(
  gate: DiscordHumanGate,
): string {
  const from = gate.advance_from || "n/a";
  const to = gate.advance_to || "n/a";
  return [
    "**Rick is ready to continue the roadmap**",
    "",
    `Completed: ${displayRoadmapItem(from)}`,
    `Next: ${displayRoadmapItem(to)}`,
    "",
    `Action: \`${gate.requested_action}\` (ADVANCE_FROM → ADVANCE_TO only)`,
    `ADVANCE_FROM=\`${from}\``,
    `ADVANCE_TO=\`${to}\``,
    `gate_id=\`${gate.gate_id}\``,
    `run_id=\`${gate.run_id}\``,
    "",
    "APPROVE authorizes ONLY this exact roadmap transition.",
    "It does NOT authorize merge, spend, publish, secrets, BOG, Decision D, or inventing work.",
    "DETAILS never authorizes. DENY parks this transition. Replay is rejected.",
  ].join("\n");
}

export function buildRoadmapTransitionComponents(gateId: string): unknown[] {
  return [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 3,
          label: "APPROVE",
          custom_id: encodeGateCustomId(gateId, "APPROVE"),
        },
        {
          type: 2,
          style: 4,
          label: "DENY",
          custom_id: encodeGateCustomId(gateId, "DENY"),
        },
        {
          type: 2,
          style: 2,
          label: "DETAILS",
          custom_id: encodeGateCustomId(gateId, "DETAILS"),
        },
      ],
    },
  ];
}

export async function createAndNotifyRoadmapTransition(opts: {
  input: CreateRoadmapTransitionGateInput;
  transport?: LiveDiscordTransport | null;
  channelBinding?: HumanGateChannelBinding;
}): Promise<DiscordGateDispatchResult> {
  const channelBinding =
    opts.channelBinding ??
    opts.input.channelBinding ??
    resolveVerifiedApprovalsChannelBinding();
  const gate = await createRoadmapTransitionGate({
    ...opts.input,
    channelBinding,
  });

  const allowed = assertLiveDispatchAllowed(channelBinding);
  if (!allowed.ok) {
    return {
      ok: false,
      mode:
        channelBinding.live_gate_dispatch === "FAIL_CLOSED"
          ? "FAIL_CLOSED"
          : "PARKED",
      reason: allowed.reason,
      gate,
      fabricated: false,
    };
  }

  if (!opts.transport) {
    // Fixture-friendly: if READY binding and no transport, park (not fabricate live).
    // Callers that want fixture delivery should pass a FixtureLiveDiscordTransport.
    return {
      ok: false,
      mode: "UNAVAILABLE",
      reason: "DISCORD_TRANSPORT_ABSENT",
      gate,
      fabricated: false,
    };
  }

  const channelId =
    channelBinding.human_gate_channel_id || VERIFIED_RICKS_APPROVALS_CHANNEL_ID;
  const posted = await opts.transport.postGateMessage({
    channelId,
    content: buildRoadmapTransitionMessageContent(gate),
    components: buildRoadmapTransitionComponents(gate.gate_id),
  });

  if (!posted.ok) {
    return {
      ok: false,
      mode: "UNAVAILABLE",
      reason: posted.reason,
      gate,
      fabricated: false,
    };
  }

  await attachDiscordMessageId(gate.gate_id, posted.messageId);
  const updated = (await loadHumanGate(gate.gate_id))!;
  return {
    ok: true,
    mode: opts.transport.kind === "FIXTURE" ? "FIXTURE" : "LIVE",
    gate: updated,
    messageId: posted.messageId,
  };
}

/**
 * After Phase/task complete: resolve next existing item and either auto-note,
 * mint Discord transition gate, or report exhausted — never Cursor dead-stop.
 *
 * When `advance_to_override` is set (controller sensitive next stage), mint a
 * gate for that exact predefined destination instead of the Phase-9 resolver.
 */
export async function requestRoadmapTransitionAfterComplete(opts: {
  advance_from: string;
  run_id: string;
  /** Exact already-defined destination (controller next stage / explicit bind). */
  advance_to_override?: string | null;
  completed_evidence?: string | null;
  stage_id?: string | null;
  task_id?: string | null;
  transport?: LiveDiscordTransport | null;
  channelBinding?: HumanGateChannelBinding;
  statusById?: Partial<Record<string, RoadmapItemStatus>>;
  /** When true, fixture-deliver without live transport if binding READY. */
  fixtureDeliver?: boolean;
}): Promise<{
  resolution: NextRoadmapResolution;
  dispatch?: DiscordGateDispatchResult;
  waiting_task_persisted: boolean;
}> {
  let resolution: NextRoadmapResolution;
  const override = String(opts.advance_to_override || "").trim();
  if (override) {
    resolution = {
      outcome: "HUMAN_APPROVAL_REQUIRED",
      advance_from: opts.advance_from,
      advance_to: override,
      human_approval_required: true,
      reason:
        "Sensitive / human-gated next stage — Discord roadmap-transition gate required",
      display_completed: displayRoadmapItem(opts.advance_from),
      display_next: displayRoadmapItem(override),
    };
  } else {
    resolution = resolveNextExistingRoadmapItem({
      advance_from: opts.advance_from,
      statusById: opts.statusById,
    });
  }

  if (resolution.outcome !== "HUMAN_APPROVAL_REQUIRED") {
    return { resolution, waiting_task_persisted: false };
  }

  let transport = opts.transport ?? null;
  const binding =
    opts.channelBinding ?? resolveVerifiedApprovalsChannelBinding();

  if (opts.fixtureDeliver && !transport) {
    transport = {
      kind: "FIXTURE",
      async postGateMessage() {
        return {
          ok: true as const,
          messageId: `fixture_rt_${Date.now().toString(36)}`,
        };
      },
    };
  }

  const dispatch = await createAndNotifyRoadmapTransition({
    input: {
      run_id: opts.run_id,
      advance_from: resolution.advance_from,
      advance_to: resolution.advance_to,
      completed_evidence: opts.completed_evidence ?? null,
      stage_id: opts.stage_id ?? null,
      task_id: opts.task_id ?? null,
      roadmap_item: resolution.advance_to,
      channelBinding: binding,
    },
    transport,
    channelBinding: binding,
  });

  await persistWaitingTask({
    task_id: opts.task_id || `roadmap_transition_${opts.run_id}`,
    stage_id: opts.stage_id ?? null,
    run_id: opts.run_id,
    kind: "WAITING_AUTHORIZATION",
    reason: dispatch.ok
      ? "ROADMAP_TRANSITION_GATE_DISPATCHED"
      : `ROADMAP_TRANSITION_GATE_CREATED_${dispatch.mode}`,
    gate_id: dispatch.gate.gate_id,
  });

  return { resolution, dispatch, waiting_task_persisted: true };
}

export function revalidateRoadmapTransitionGate(
  gate: DiscordHumanGate,
  expect: { advance_from: string; advance_to: string },
): { ok: true } | { ok: false; reason: string; markStale: boolean } {
  if (gate.gate_type !== "ROADMAP_TRANSITION") {
    return { ok: false, reason: "NOT_ROADMAP_TRANSITION_GATE", markStale: false };
  }
  if (gate.requested_action !== ALLOWED_GATED_ACTION_ROADMAP_ADVANCE) {
    return { ok: false, reason: "GATE_ACTION_NOT_ROADMAP_ADVANCE", markStale: true };
  }
  if (gate.status === "DENIED") {
    return { ok: false, reason: "GATE_DENIED", markStale: false };
  }
  if (gate.status === "CONSUMED") {
    return { ok: false, reason: "APPROVAL_USED", markStale: false };
  }
  if (gate.status === "STALE" || gate.status === "CANCELLED") {
    return { ok: false, reason: `GATE_${gate.status}`, markStale: false };
  }
  if (gate.status === "PENDING") {
    return { ok: false, reason: "APPROVAL_STATUS_PENDING", markStale: false };
  }
  if (gate.status !== "APPROVED") {
    return { ok: false, reason: "APPROVAL_STATUS_NOT_APPROVED", markStale: false };
  }
  if (gate.expires_at && gate.expires_at < new Date().toISOString()) {
    return { ok: false, reason: "GATE_EXPIRED", markStale: true };
  }
  if (String(gate.advance_from) !== String(expect.advance_from)) {
    return { ok: false, reason: "ADVANCE_FROM_MISMATCH", markStale: true };
  }
  if (String(gate.advance_to) !== String(expect.advance_to)) {
    return { ok: false, reason: "ADVANCE_TO_MISMATCH", markStale: true };
  }
  // Hard walls: never treat as merge authority
  if (gate.requested_action === "MERGE_APPROVED_PR") {
    return { ok: false, reason: "MERGE_ACTION_FORBIDDEN_ON_TRANSITION", markStale: true };
  }
  return { ok: true };
}

export type RoadmapAdvanceResult =
  | {
      ok: true;
      gate: DiscordHumanGate;
      execution_receipt_id: string;
      advance_from: string;
      advance_to: string;
      human_authorization_status: "CONSUMED";
      replay_after_consume: "REJECTED";
      controller_resumed: boolean;
      walls_unchanged: true;
      merge_authorized: false;
      receipt_path: string;
    }
  | {
      ok: false;
      reason: string;
      gate?: DiscordHumanGate;
      do_not_advance: true;
      marked_stale?: boolean;
      merge_authorized: false;
    };

async function persistRoadmapPosition(opts: {
  advance_from: string;
  advance_to: string;
  gate_id: string;
  execution_receipt_id: string;
}): Promise<void> {
  const position = {
    schemaVersion: 1,
    kind: "roadmap_position_v1",
    current_roadmap_item: opts.advance_to,
    previous_roadmap_item: opts.advance_from,
    advanced_at: new Date().toISOString(),
    gate_id: opts.gate_id,
    execution_receipt_id: opts.execution_receipt_id,
    walls: {
      businessOperationsGate: "CLOSED",
      liveAuthorityDecisionD: "NOT_AUTHORIZED",
      authorityExpansion: "NO",
      hourlyUnattendedPolling: "OFF",
    },
  };
  await fs.mkdir(path.dirname(positionPath()), { recursive: true });
  await writeAtomicJson(positionPath(), position);

  // Soft-update OWNER_PRIORITY flags when destination is CC Slice 2 / #11.
  try {
    const raw = await fs.readFile(ownerPriorityPath(), "utf8");
    const j = JSON.parse(raw.replace(/^\uFEFF/, "")) as Record<string, unknown>;
    if (opts.advance_to === ROADMAP_ITEM_CC_10_SLICE_2) {
      j.slice_2_started = true;
      j.current_priority = ROADMAP_ITEM_CC_10_SLICE_2;
      j.stage_id = "control-center-roadmap-10-slice-2";
    } else if (opts.advance_to === ROADMAP_ITEM_CC_11) {
      j.roadmap_11_started = true;
      j.current_priority = ROADMAP_ITEM_CC_11;
      j.stage_id = "control-center-roadmap-11";
    }
    j.updated_at = new Date().toISOString();
    j.business_operations_gate = "CLOSED";
    j.live_authority_decision_d = "NOT_AUTHORIZED";
    j.hourly_unattended_polling = "OFF";
    await writeAtomicJson(ownerPriorityPath(), j);
  } catch {
    // OWNER_PRIORITY optional in fixture dirs
  }
}

/**
 * Consume once + advance ONLY to bound ADVANCE_TO + wake controller.
 * Replay rejected. Never opens merge/BOG/Decision D.
 */
export async function executeAuthorizedRoadmapAdvance(opts: {
  gate_id: string;
  expect_advance_from: string;
  expect_advance_to: string;
  /** Skip real wake spawn in tests. */
  fixtureWake?: boolean;
  task_id?: string | null;
}): Promise<RoadmapAdvanceResult> {
  const g = await loadHumanGate(opts.gate_id);
  if (!g) {
    return {
      ok: false,
      reason: "GATE_NOT_FOUND",
      do_not_advance: true,
      merge_authorized: false,
    };
  }

  const check = revalidateRoadmapTransitionGate(g, {
    advance_from: opts.expect_advance_from,
    advance_to: opts.expect_advance_to,
  });
  if (!check.ok) {
    if (check.markStale) {
      const stale = await markGateStale(opts.gate_id, check.reason);
      return {
        ok: false,
        reason: check.reason,
        gate: stale,
        do_not_advance: true,
        marked_stale: true,
        merge_authorized: false,
      };
    }
    return {
      ok: false,
      reason: check.reason,
      gate: g,
      do_not_advance: true,
      merge_authorized: false,
    };
  }

  const fresh = await loadHumanGate(opts.gate_id);
  if (!fresh || fresh.status !== "APPROVED") {
    return {
      ok: false,
      reason: "APPROVAL_STATUS_NOT_APPROVED",
      gate: fresh ?? g,
      do_not_advance: true,
      merge_authorized: false,
    };
  }
  if (fresh.consumed_at || fresh.execution_receipt_id) {
    return {
      ok: false,
      reason: "APPROVAL_USED",
      gate: fresh,
      do_not_advance: true,
      merge_authorized: false,
    };
  }

  const receiptId = `exr_${createHash("sha256")
    .update(
      `${fresh.gate_id}|${fresh.advance_from}|${fresh.advance_to}|roadmap_advance`,
    )
    .digest("hex")
    .slice(0, 24)}`;

  fresh.status = "CONSUMED";
  fresh.consumed_at = new Date().toISOString();
  fresh.execution_receipt_id = receiptId;
  await writeAtomicJson(gatePath(fresh.gate_id), fresh);

  await persistRoadmapPosition({
    advance_from: String(fresh.advance_from),
    advance_to: String(fresh.advance_to),
    gate_id: fresh.gate_id,
    execution_receipt_id: receiptId,
  });

  if (opts.task_id) {
    await clearWaitingTask(opts.task_id);
  } else {
    await clearWaitingTask(`roadmap_transition_${fresh.run_id}`);
  }

  const wake = wakeDevOrchestrator({ fixture: opts.fixtureWake === true });

  const receipt = {
    schemaVersion: 1,
    kind: "roadmap_advance_receipt_v1",
    execution_receipt_id: receiptId,
    gate_id: fresh.gate_id,
    advance_from: fresh.advance_from,
    advance_to: fresh.advance_to,
    approved_by: fresh.approved_by,
    consumed_at: fresh.consumed_at,
    controller_resumed: wake.ok,
    merge_authorized: false,
    walls: fresh.walls,
  };
  await fs.mkdir(receiptDir(), { recursive: true });
  const receipt_path = path.join(receiptDir(), `${receiptId}.json`);
  await writeAtomicJson(receipt_path, receipt);

  return {
    ok: true,
    gate: fresh,
    execution_receipt_id: receiptId,
    advance_from: String(fresh.advance_from),
    advance_to: String(fresh.advance_to),
    human_authorization_status: "CONSUMED",
    replay_after_consume: "REJECTED",
    controller_resumed: wake.ok,
    walls_unchanged: true,
    merge_authorized: false,
    receipt_path,
  };
}

/** DETAILS / DENY / APPROVE mapping for transition gates (no merge). */
export async function handleRoadmapTransitionInteraction(opts: {
  gate_id: string;
  interaction: "APPROVE" | "DENY" | "DETAILS" | "ALLOW";
  approver_identity: string;
  channel_id: string;
  message_id: string;
}): Promise<{
  ok: boolean;
  authorized: false;
  reason: string;
  gate?: DiscordHumanGate;
  do_not_execute: true;
}> {
  const gate = await loadHumanGate(opts.gate_id);
  if (!gate) {
    return {
      ok: false,
      authorized: false,
      reason: "GATE_NOT_FOUND",
      do_not_execute: true,
    };
  }
  if (gate.gate_type !== "ROADMAP_TRANSITION") {
    return {
      ok: false,
      authorized: false,
      reason: "NOT_ROADMAP_TRANSITION_GATE",
      gate,
      do_not_execute: true,
    };
  }

  const expectedChannel =
    gate.human_gate_channel_id || VERIFIED_RICKS_APPROVALS_CHANNEL_ID;
  if (String(opts.channel_id) !== String(expectedChannel)) {
    return {
      ok: false,
      authorized: false,
      reason: "WRONG_CHANNEL",
      gate,
      do_not_execute: true,
    };
  }
  if (!gate.discord_message_id) {
    return {
      ok: false,
      authorized: false,
      reason: "GATE_MESSAGE_NOT_BOUND",
      gate,
      do_not_execute: true,
    };
  }
  if (String(opts.message_id) !== String(gate.discord_message_id)) {
    return {
      ok: false,
      authorized: false,
      reason: "WRONG_MESSAGE_ID",
      gate,
      do_not_execute: true,
    };
  }
  if (!isAuthorizedApproverIdentity(opts.approver_identity)) {
    return {
      ok: false,
      authorized: false,
      reason: "UNAUTHORIZED_APPROVER",
      gate,
      do_not_execute: true,
    };
  }

  const action =
    opts.interaction === "ALLOW" ? "APPROVE" : opts.interaction;

  if (action === "DETAILS") {
    const d = await applyDetailsInteraction(opts.gate_id);
    return {
      ok: true,
      authorized: false,
      reason: "DETAILS_NO_AUTHORITY",
      gate: d.gate,
      do_not_execute: true,
    };
  }

  if (action === "DENY") {
    try {
      const g = await applyDiscordDecision(
        opts.gate_id,
        "DENY",
        opts.approver_identity,
      );
      return {
        ok: true,
        authorized: false,
        reason: "DENIED",
        gate: g,
        do_not_execute: true,
      };
    } catch (e) {
      return {
        ok: false,
        authorized: false,
        reason: e instanceof Error ? e.message : "DENY_FAILED",
        gate,
        do_not_execute: true,
      };
    }
  }

  try {
    const g = await applyDiscordDecision(
      opts.gate_id,
      "APPROVE",
      opts.approver_identity,
    );
    return {
      ok: true,
      authorized: false,
      reason:
        gate.status === "APPROVED"
          ? "APPROVE_IDEMPOTENT"
          : "APPROVED_NOT_EXECUTED",
      gate: g,
      do_not_execute: true,
    };
  } catch (e) {
    return {
      ok: false,
      authorized: false,
      reason: e instanceof Error ? e.message : "APPROVE_FAILED",
      gate,
      do_not_execute: true,
    };
  }
}
