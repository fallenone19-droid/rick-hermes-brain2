/**
 * Live Discord human-gate adapter (Slice B).
 * Ordering: CREATE_DURABLE_GATE → BIND → DISPATCH → RECEIVE → MAP → REVALIDATE → …
 * Discord remains transport only. Fail closed when bot token / channel not ready.
 */
import { fetchWithTimeout } from "../external-call";
import {
  assertLiveDispatchAllowed,
} from "./channel-binding";
import {
  attachDiscordMessageId,
  createDurableHumanGate,
  loadHumanGate,
  type CreatePrMergeGateInput,
} from "./gate-store";
import {
  encodeGateCustomId,
  mapLiveDiscordInteraction,
  type LiveGateInteractionInput,
} from "./interaction-mapping";
import {
  resolveVerifiedApprovalsChannelBinding,
  VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
} from "./verified-channel";
import type {
  DiscordHumanGate,
  HumanGateChannelBinding,
} from "./types";
import { HUMAN_GATE_CHANNEL_NAME } from "./types";
import type {
  DiscordGateDispatchResult,
  DiscordHumanGateAdapter,
} from "./discord-adapter";
import {
  enqueueQuietHoursGate,
  mayPostGateNow,
  policyKindFromRequestedAction,
} from "@/lib/rick-human-gate-policy";

export type LiveDiscordTransport = {
  /** Transport authenticity label for dispatch results. */
  kind: "LIVE_BOT" | "FIXTURE";
  /** POST channel message; returns message id. Never logs token. */
  postGateMessage(opts: {
    channelId: string;
    content: string;
    components: unknown[];
  }): Promise<{ ok: true; messageId: string } | { ok: false; reason: string }>;
};

function botTokenFromEnv(): string | null {
  const t = process.env.DISCORD_BOT_TOKEN?.trim();
  return t || null;
}

/** Real Discord Bot API transport (no webhook — channel-targeted). */
export class BotApiDiscordTransport implements LiveDiscordTransport {
  readonly kind = "LIVE_BOT" as const;
  constructor(private readonly token: string) {}

  async postGateMessage(opts: {
    channelId: string;
    content: string;
    components: unknown[];
  }): Promise<{ ok: true; messageId: string } | { ok: false; reason: string }> {
    // Discord is retired: approvals happen in the Rick app. Sends need RICK_DISCORD_ENABLED=1.
    if (process.env.RICK_DISCORD_ENABLED !== "1") return { ok: false, reason: "DISCORD_RETIRED" };
    try {
      const res = await fetchWithTimeout(
        `https://discord.com/api/v10/channels/${opts.channelId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bot ${this.token}`,
            "Content-Type": "application/json",
            "User-Agent": "RickHermesBrain-HumanGate/slice-b",
          },
          body: JSON.stringify({
            content: opts.content.slice(0, 1900),
            components: opts.components,
          }),
        },
        20_000,
        "Discord",
      );
      if (!res.ok) {
        return { ok: false, reason: `DISCORD_HTTP_${res.status}` };
      }
      const body = (await res.json()) as { id?: string };
      if (!body.id) return { ok: false, reason: "DISCORD_MESSAGE_ID_MISSING" };
      return { ok: true, messageId: String(body.id) };
    } catch {
      return { ok: false, reason: "DISCORD_UNAVAILABLE" };
    }
  }
}

export function buildHumanGateMessageContent(gate: DiscordHumanGate): string {
  const shortHead = (gate.bound_head || "").slice(0, 12);
  return [
    "**RICK HUMAN MERGE GATE**",
    "",
    `Roadmap/task: ${gate.roadmap_item || gate.task_id || gate.stage_id || "n/a"}`,
    `Stage: ${gate.stage_id || "n/a"}`,
    `PR: ${gate.pr_number ?? "n/a"}`,
    `Action: ${gate.requested_action}`,
    `Branch: ${gate.branch || "n/a"}`,
    `HEAD: \`${shortHead}\``,
    `COMPLETE SHA256: \`${(gate.bound_diff_sha256 || "").slice(0, 16)}…\``,
    `Supervisor: ${gate.supervisor_verdict} (${gate.supervisor_review_id || "n/a"})`,
    `gate_id=\`${gate.gate_id}\``,
    `run_id=\`${gate.run_id}\``,
    "",
    "You are approving the exact bound merge above — not a free-form action.",
    "DETAILS never authorizes. DENY blocks. APPROVE only transitions this durable gate.",
    "Rick revalidates exact PR/HEAD/COMPLETE SHA before any merge.",
  ].join("\n");
}

export function buildHumanGateComponents(gateId: string): unknown[] {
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

/**
 * Live adapter: durable gate first, then Discord transport when READY.
 * If transport unavailable after gate create → park (fabricated:false).
 */
export class LiveDiscordHumanGateAdapter implements DiscordHumanGateAdapter {
  readonly notified: Array<{ gateId: string; messageId: string }> = [];

  constructor(
    private readonly channelBinding: HumanGateChannelBinding = resolveVerifiedApprovalsChannelBinding(),
    private readonly transport: LiveDiscordTransport | null = null,
  ) {}

  static fromEnv(): LiveDiscordHumanGateAdapter {
    const binding = resolveVerifiedApprovalsChannelBinding();
    const token = botTokenFromEnv();
    const transport = token ? new BotApiDiscordTransport(token) : null;
    return new LiveDiscordHumanGateAdapter(binding, transport);
  }

  async createAndNotify(
    input: CreatePrMergeGateInput,
  ): Promise<DiscordGateDispatchResult> {
    const gate = await createDurableHumanGate({
      ...input,
      channelBinding: this.channelBinding,
    });

    const postCheck = mayPostGateNow();
    if (!postCheck.allow) {
      await enqueueQuietHoursGate({
        gate_id: gate.gate_id,
        policy_kind: policyKindFromRequestedAction(
          gate.requested_action,
          gate.gate_type,
        ),
      });
      return {
        ok: false,
        mode: "QUIET_HOURS_QUEUED",
        reason: "QUIET_HOURS_QUEUE",
        gate,
        fabricated: false,
      };
    }

    const allowed = assertLiveDispatchAllowed(this.channelBinding);
    if (!allowed.ok) {
      return {
        ok: false,
        mode:
          this.channelBinding.live_gate_dispatch === "FAIL_CLOSED"
            ? "FAIL_CLOSED"
            : "PARKED",
        reason: allowed.reason,
        gate,
        fabricated: false,
      };
    }

    if (!this.transport) {
      return {
        ok: false,
        mode: "UNAVAILABLE",
        reason: "DISCORD_BOT_TOKEN_ABSENT",
        gate,
        fabricated: false,
      };
    }

    const channelId =
      this.channelBinding.human_gate_channel_id ||
      VERIFIED_RICKS_APPROVALS_CHANNEL_ID;
    const posted = await this.transport.postGateMessage({
      channelId,
      content: buildHumanGateMessageContent(gate),
      components: buildHumanGateComponents(gate.gate_id),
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
    this.notified.push({ gateId: gate.gate_id, messageId: posted.messageId });
    return {
      ok: true,
      mode: this.transport.kind === "LIVE_BOT" ? "LIVE" : "FIXTURE",
      gate: updated,
      messageId: posted.messageId,
    };
  }

  async handleInteraction(opts: {
    gateId: string;
    interaction: import("./types").DiscordGateInteraction;
    actor: string;
    channelId?: string;
    messageId?: string;
    claimed?: LiveGateInteractionInput["claimed"];
  }): Promise<{
    ok: boolean;
    authorized: boolean;
    gate?: DiscordHumanGate;
    reason?: string;
  }> {
    const gate = await loadHumanGate(opts.gateId);
    if (!gate) return { ok: false, authorized: false, reason: "GATE_NOT_FOUND" };

    const input: LiveGateInteractionInput = {
      gate_id: opts.gateId,
      interaction: opts.interaction,
      channel_id:
        opts.channelId ||
        gate.human_gate_channel_id ||
        VERIFIED_RICKS_APPROVALS_CHANNEL_ID,
      message_id: opts.messageId || gate.discord_message_id || "",
      approver_identity: opts.actor,
      claimed: opts.claimed,
    };

    const result = await mapLiveDiscordInteraction(input);
    return {
      ok: result.ok,
      authorized: false,
      gate: result.gate,
      reason: result.reason,
    };
  }
}

/** Fixture transport that records posts without calling Discord. */
export class FixtureLiveDiscordTransport implements LiveDiscordTransport {
  readonly kind = "FIXTURE" as const;
  readonly posts: Array<{ channelId: string; content: string }> = [];
  failNext = false;
  unavailable = false;

  async postGateMessage(opts: {
    channelId: string;
    content: string;
    components: unknown[];
  }): Promise<{ ok: true; messageId: string } | { ok: false; reason: string }> {
    if (this.unavailable) return { ok: false, reason: "DISCORD_UNAVAILABLE" };
    if (this.failNext) {
      this.failNext = false;
      return { ok: false, reason: "DISCORD_HTTP_500" };
    }
    this.posts.push({ channelId: opts.channelId, content: opts.content });
    const messageId = `live_fix_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    return { ok: true, messageId };
  }
}

export function describeLiveDispatchReadiness(
  binding: HumanGateChannelBinding,
  hasTransport: boolean,
): string {
  return [
    `HUMAN_GATE_CHANNEL_NAME=${HUMAN_GATE_CHANNEL_NAME}`,
    `HUMAN_GATE_CHANNEL_ID=${binding.human_gate_channel_id ?? "UNRESOLVED"}`,
    `HUMAN_GATE_CHANNEL_VERIFIED=${binding.human_gate_channel_verified ? "YES" : "NO"}`,
    `LIVE_GATE_DISPATCH_STATUS=${binding.live_gate_dispatch}`,
    `TRANSPORT=${hasTransport ? "PRESENT" : "ABSENT"}`,
  ].join("\n");
}
