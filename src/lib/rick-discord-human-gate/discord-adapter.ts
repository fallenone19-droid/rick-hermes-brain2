/**
 * Discord human-gate adapter — Slice A: no live dispatch required.
 * Accepts verified channel ID only. Fixtures for interaction handling.
 * Discord message is NOT durable authority.
 */
import {
  assertLiveDispatchAllowed,
  unresolvedApprovalsChannelBinding,
} from "./channel-binding";
import {
  applyDetailsInteraction,
  applyDiscordDecision,
  attachDiscordMessageId,
  loadHumanGate,
  type CreatePrMergeGateInput,
  createDurableHumanGate,
} from "./gate-store";
import type {
  DiscordGateInteraction,
  DiscordHumanGate,
  HumanGateChannelBinding,
} from "./types";
import { HUMAN_GATE_CHANNEL_NAME } from "./types";

export type DiscordGateDispatchResult =
  | {
      ok: true;
      mode: "FIXTURE" | "LIVE";
      gate: DiscordHumanGate;
      messageId: string;
    }
  | {
      ok: false;
      mode:
        | "PARKED"
        | "FAIL_CLOSED"
        | "UNAVAILABLE"
        /** Durable gate created; Discord post deferred (quiet hours queue). */
        | "QUIET_HOURS_QUEUED";
      reason: string;
      gate: DiscordHumanGate;
      fabricated: false;
    };

export interface DiscordHumanGateAdapter {
  /** Create durable gate then attempt notify (fail-closed if channel unverified). */
  createAndNotify(
    input: CreatePrMergeGateInput,
  ): Promise<DiscordGateDispatchResult>;
  /** Map Discord interaction to durable gate (DETAILS never authorizes). */
  handleInteraction(opts: {
    gateId: string;
    interaction: DiscordGateInteraction;
    actor: string;
  }): Promise<{
    ok: boolean;
    authorized: boolean;
    gate?: DiscordHumanGate;
    reason?: string;
  }>;
}

/**
 * Fixture adapter: durable gates real; Discord delivery simulated only when
 * channel binding is READY. Unresolved channel → park, never fabricate live success.
 */
export class FixtureDiscordHumanGateAdapter implements DiscordHumanGateAdapter {
  readonly notified: Array<{ gateId: string; messageId: string }> = [];
  readonly interactions: Array<{
    gateId: string;
    interaction: DiscordGateInteraction;
  }> = [];
  simulateUnavailable = false;

  constructor(
    private readonly channelBinding: HumanGateChannelBinding = unresolvedApprovalsChannelBinding(),
  ) {}

  async createAndNotify(
    input: CreatePrMergeGateInput,
  ): Promise<DiscordGateDispatchResult> {
    const gate = await createDurableHumanGate({
      ...input,
      channelBinding: this.channelBinding,
    });

    if (this.simulateUnavailable) {
      return {
        ok: false,
        mode: "UNAVAILABLE",
        reason: "DISCORD_UNAVAILABLE",
        gate,
        fabricated: false,
      };
    }

    // Fixture adapter does not enforce quiet hours (live + auto-dispatch do).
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

    // Fixture "delivery" only — not live Discord API
    const messageId = `fixture_msg_${gate.gate_id}`;
    await attachDiscordMessageId(gate.gate_id, messageId);
    const updated = (await loadHumanGate(gate.gate_id))!;
    this.notified.push({ gateId: gate.gate_id, messageId });
    return {
      ok: true,
      mode: "FIXTURE",
      gate: updated,
      messageId,
    };
  }

  async handleInteraction(opts: {
    gateId: string;
    interaction: DiscordGateInteraction;
    actor: string;
  }): Promise<{
    ok: boolean;
    authorized: boolean;
    gate?: DiscordHumanGate;
    reason?: string;
  }> {
    this.interactions.push({
      gateId: opts.gateId,
      interaction: opts.interaction,
    });
    const gate = await loadHumanGate(opts.gateId);
    if (!gate) return { ok: false, authorized: false, reason: "GATE_NOT_FOUND" };

    if (opts.interaction === "DETAILS") {
      const d = await applyDetailsInteraction(opts.gateId);
      return { ok: true, authorized: false, gate: d.gate, reason: "DETAILS_NO_AUTHORITY" };
    }

    if (opts.interaction === "DENY") {
      try {
        const g = await applyDiscordDecision(opts.gateId, "DENY", opts.actor);
        return { ok: true, authorized: false, gate: g };
      } catch (e) {
        return {
          ok: false,
          authorized: false,
          gate,
          reason: e instanceof Error ? e.message : "DENY_FAILED",
        };
      }
    }

    // ALLOW / APPROVE
    try {
      const g = await applyDiscordDecision(opts.gateId, "APPROVE", opts.actor);
      return { ok: true, authorized: false, gate: g, reason: "APPROVED_NOT_EXECUTED" };
      // authorized:false until controller separately allows execution + consume
    } catch (e) {
      return {
        ok: false,
        authorized: false,
        gate,
        reason: e instanceof Error ? e.message : "APPROVE_FAILED",
      };
    }
  }
}

export function describeChannelPolicy(binding: HumanGateChannelBinding): string {
  return [
    `HUMAN_GATE_CHANNEL_NAME=${HUMAN_GATE_CHANNEL_NAME}`,
    `HUMAN_GATE_CHANNEL_ID=${binding.human_gate_channel_id ?? "UNRESOLVED"}`,
    `HUMAN_GATE_CHANNEL_VERIFIED=${binding.human_gate_channel_verified ? "YES" : "NO"}`,
    `LIVE_GATE_DISPATCH=${binding.live_gate_dispatch}`,
  ].join("\n");
}
