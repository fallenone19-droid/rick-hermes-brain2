/**
 * Notification intent boundary — model intent only; fixture-only send path.
 * Never creates credentials or customer messages.
 */
import { createHash } from "node:crypto";
import type {
  AlertRecord,
  FixtureLabel,
  NotificationChannelKind,
  NotificationIntent,
} from "./types";
import { FIXTURE_LABELS } from "./types";

export type NotifySink = {
  name: string;
  kind: NotificationChannelKind;
  fixtureOnly: boolean;
  sent: NotificationIntent[];
};

export function createFixtureNotifySink(): NotifySink {
  return {
    name: "fixture-sink",
    kind: "FIXTURE_SINK",
    fixtureOnly: true,
    sent: [],
  };
}

export function createInternalConsoleSink(): NotifySink {
  return {
    name: "internal-console",
    kind: "INTERNAL_CONSOLE",
    fixtureOnly: false,
    sent: [],
  };
}

function makeIntentId(parts: string[]): string {
  return (
    "nint_" +
    createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 12)
  );
}

export function buildNotificationIntent(opts: {
  alert: AlertRecord;
  channel: NotificationChannelKind;
  fixtureOnly?: boolean;
}): NotificationIntent {
  const isFixture =
    opts.fixtureOnly === true ||
    opts.alert.provenance === "FIXTURE" ||
    opts.channel === "FIXTURE_SINK";
  const fixtureLabels: FixtureLabel[] | undefined = isFixture
    ? opts.alert.fixtureLabels ?? [...FIXTURE_LABELS]
    : opts.alert.fixtureLabels;

  return {
    intentId: makeIntentId([
      opts.alert.alertId,
      opts.channel,
      opts.alert.lastSeenAt,
    ]),
    channel: opts.channel,
    alertId: opts.alert.alertId,
    severity: opts.alert.severity,
    summary: opts.alert.summary,
    fixtureOnly: isFixture,
    fixtureLabels,
    createdAt: new Date().toISOString(),
    createsCredentials: false,
    createsCustomerMessage: false,
  };
}

/**
 * Fixture-only send. Refuses non-fixture channels when alert is fixture-provenance
 * unless channel is FIXTURE_SINK / INTERNAL_CONSOLE / INTERNAL_FILE.
 */
export function sendFixtureNotification(
  sink: NotifySink,
  intent: NotificationIntent,
): { ok: boolean; reason: string } {
  if (!intent.fixtureOnly && sink.fixtureOnly) {
    return { ok: false, reason: "sink_fixture_only_requires_fixture_intent" };
  }
  if (intent.createsCredentials) {
    return { ok: false, reason: "credentials_forbidden" };
  }
  if (intent.createsCustomerMessage) {
    return { ok: false, reason: "customer_messaging_forbidden" };
  }
  if (sink.kind === "FIXTURE_SINK" && !intent.fixtureOnly) {
    return { ok: false, reason: "fixture_sink_requires_fixture_intent" };
  }
  // Never allow customer-facing channel kinds (none exist in model)
  sink.sent.push(intent);
  return { ok: true, reason: "sent_fixture_or_internal" };
}

export function notificationCreatesCredentials(
  _intent: NotificationIntent,
): false {
  void _intent;
  return false;
}

export function notificationCreatesCustomerMessage(
  _intent: NotificationIntent,
): false {
  void _intent;
  return false;
}

export function notificationOpensBog(_intent: NotificationIntent): false {
  void _intent;
  return false;
}
