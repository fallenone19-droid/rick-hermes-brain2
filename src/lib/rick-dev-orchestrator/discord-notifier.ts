/**
 * Discord delivery for orchestrator STOP alerts (Notifications Stage 2).
 * Default: FixtureDiscordNotifier. Live webhook only when URL env is set.
 * Bot-token-only (Hermes gateway) → NOT_CONFIGURED / GATEWAY_UNAVAILABLE — do not fake PASS.
 * Never log webhook URLs or tokens.
 */
import type { DiscordDeliveryMode } from "./notification-types";

export type DiscordSendResult = {
  ok: boolean;
  mode: DiscordDeliveryMode;
  detail: string;
};

export interface DiscordNotifier {
  send(message: string): Promise<DiscordSendResult>;
}

export class FixtureDiscordNotifier implements DiscordNotifier {
  readonly sent: string[] = [];

  async send(message: string): Promise<DiscordSendResult> {
    this.sent.push(message);
    return {
      ok: true,
      mode: "FIXTURE",
      detail: `Fixture captured ${message.length} chars`,
    };
  }
}

export class WebhookDiscordNotifier implements DiscordNotifier {
  constructor(private readonly url: string) {}

  async send(message: string): Promise<DiscordSendResult> {
    // Discord is retired: sends need RICK_DISCORD_ENABLED=1.
    if (process.env.RICK_DISCORD_ENABLED !== "1") {
      return { ok: false, mode: "WEBHOOK", detail: "Discord is retired (RICK_DISCORD_ENABLED is not 1)" };
    }
    try {
      const res = await fetch(this.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: message.slice(0, 1900) }),
      });
      if (!res.ok) {
        return {
          ok: false,
          mode: "WEBHOOK",
          detail: `Webhook HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        mode: "WEBHOOK",
        detail: "Webhook accepted",
      };
    } catch (e) {
      return {
        ok: false,
        mode: "WEBHOOK",
        detail: `Webhook error: ${e instanceof Error ? e.message : "unknown"}`,
      };
    }
  }
}

/** Bot token present but Hermes gateway is a separate process — cannot deliver here. */
export class GatewayUnavailableDiscordNotifier implements DiscordNotifier {
  async send(_message: string): Promise<DiscordSendResult> {
    void _message;
    return {
      ok: false,
      mode: "GATEWAY_UNAVAILABLE",
      detail:
        "DISCORD_BOT_TOKEN set but no webhook; Hermes gateway is separate — LIVE DELIVERY NOT_CONFIGURED",
    };
  }
}

export class NotConfiguredDiscordNotifier implements DiscordNotifier {
  async send(_message: string): Promise<DiscordSendResult> {
    void _message;
    return {
      ok: false,
      mode: "NOT_CONFIGURED",
      detail: "No DISCORD_WEBHOOK_URL / DISCORD_ORCH_WEBHOOK_URL configured",
    };
  }
}

function webhookUrlFromEnv(): string | null {
  const a = process.env.DISCORD_ORCH_WEBHOOK_URL?.trim();
  const b = process.env.DISCORD_WEBHOOK_URL?.trim();
  return a || b || null;
}

/**
 * Resolve notifier:
 * - webhook URL → WebhookDiscordNotifier
 * - bot token only → GATEWAY_UNAVAILABLE (do not fake live PASS)
 * - RICK_ORCH_DISCORD_MODE=fixture|not_configured → force
 * - default → FixtureDiscordNotifier (safe for smoke / local)
 */
export function createDiscordNotifier(
  override?: DiscordNotifier,
): DiscordNotifier {
  if (override) return override;

  const mode = (process.env.RICK_ORCH_DISCORD_MODE || "").toLowerCase();
  if (mode === "fixture") return new FixtureDiscordNotifier();
  if (mode === "not_configured") return new NotConfiguredDiscordNotifier();

  const webhook = webhookUrlFromEnv();
  if (webhook) return new WebhookDiscordNotifier(webhook);

  if (process.env.DISCORD_BOT_TOKEN?.trim()) {
    return new GatewayUnavailableDiscordNotifier();
  }

  return new FixtureDiscordNotifier();
}

/** Live Discord delivery verified only when a webhook URL is configured. */
export function discordLiveStatus(): {
  status: "FIXTURE" | "WEBHOOK_CONFIGURED" | "NOT_VERIFIED" | "GATEWAY_ONLY";
  detail: string;
} {
  if (webhookUrlFromEnv()) {
    return {
      status: "WEBHOOK_CONFIGURED",
      detail: "Webhook URL present (URL not logged)",
    };
  }
  if (process.env.DISCORD_BOT_TOKEN?.trim()) {
    return {
      status: "GATEWAY_ONLY",
      detail:
        "Bot token present without webhook — LIVE DELIVERY NOT VERIFIED (gateway separate)",
    };
  }
  if ((process.env.RICK_ORCH_DISCORD_MODE || "").toLowerCase() === "fixture") {
    return { status: "FIXTURE", detail: "Forced fixture mode" };
  }
  return {
    status: "NOT_VERIFIED",
    detail: "No webhook; default fixture notifier — live Discord NOT VERIFIED",
  };
}
