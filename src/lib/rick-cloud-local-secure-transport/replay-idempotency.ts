/**
 * Fixture-only replay / idempotency / reconcile ledger.
 * Never blindly retries consequential effects.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TransportMessageEnvelope } from "./types";
import { canonicalPayloadHash } from "./envelope";

export type ReplayOutcome =
  | "ACCEPTED"
  | "REJECT_DUPLICATE_MESSAGE_ID"
  | "REJECT_NONCE_REUSE"
  | "REJECT_EXPIRED"
  | "NO_DOUBLE_EXECUTION"
  | "RECONCILE_REQUIRED"
  | "REJECT_OUT_OF_ORDER"
  | "REJECT_STALE_SESSION"
  | "UNKNOWN_OUTCOME_RECONCILE_REQUIRED";

export type LedgerEntry = {
  messageId: string;
  nonce: string;
  idempotencyKey: string;
  payloadHash: string;
  sessionId: string;
  sequence: number;
  recordedAt: string;
  effectApplied: boolean;
  effectResult?: "KNOWN_SUCCESS" | "KNOWN_FAILURE" | "UNKNOWN";
};

export type FixtureReplayLedger = {
  root: string;
  label: "FIXTURE" | "FIXTURE_ONLY" | "NOT_LIVE";
  seenMessageIds: Set<string>;
  seenNonces: Set<string>;
  byIdempotency: Map<string, LedgerEntry>;
  lastSequenceBySession: Map<string, number>;
  entries: LedgerEntry[];
  cleanup: () => void;
};

export function createFixtureReplayLedger(
  prefix = "cl-b-replay",
): FixtureReplayLedger {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  return {
    root,
    label: "FIXTURE",
    seenMessageIds: new Set(),
    seenNonces: new Set(),
    byIdempotency: new Map(),
    lastSequenceBySession: new Map(),
    entries: [],
    cleanup: () => {
      try {
        fs.rmSync(root, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

export function processFixtureDelivery(
  ledger: FixtureReplayLedger,
  envelope: TransportMessageEnvelope,
  opts?: {
    nowMs?: number;
    sessionActive?: boolean;
    priorEffectUnknown?: boolean;
    applyEffect?: boolean;
  },
): { outcome: ReplayOutcome; notes: string[] } {
  const notes: string[] = ["FIXTURE", "FIXTURE_ONLY", "NOT_LIVE"];
  const nowMs = opts?.nowMs ?? Date.now();
  const exp = Date.parse(envelope.expiresAt);
  if (!Number.isFinite(exp) || exp <= nowMs) {
    return { outcome: "REJECT_EXPIRED", notes: [...notes, "expired"] };
  }

  if (opts?.sessionActive === false) {
    return {
      outcome: "REJECT_STALE_SESSION",
      notes: [...notes, "stale_or_disconnected_session"],
    };
  }

  if (ledger.seenMessageIds.has(envelope.messageId)) {
    return {
      outcome: "REJECT_DUPLICATE_MESSAGE_ID",
      notes: [...notes, "duplicate_messageId"],
    };
  }

  if (ledger.seenNonces.has(envelope.nonce)) {
    return {
      outcome: "REJECT_NONCE_REUSE",
      notes: [...notes, "nonce_reuse"],
    };
  }

  const lastSeq = ledger.lastSequenceBySession.get(envelope.sessionId);
  if (
    lastSeq !== undefined &&
    envelope.sequence <= lastSeq &&
    opts?.priorEffectUnknown !== true
  ) {
    // out-of-order / replayed sequence
    if (envelope.sequence < lastSeq) {
      return {
        outcome: "REJECT_OUT_OF_ORDER",
        notes: [...notes, "out_of_order_sequence"],
      };
    }
  }

  const existing = ledger.byIdempotency.get(envelope.idempotencyKey);
  const payloadHash =
    envelope.payloadHash || canonicalPayloadHash(envelope.payload);

  if (existing) {
    if (existing.payloadHash === payloadHash) {
      notes.push("identical_safe_duplicate");
      return { outcome: "NO_DOUBLE_EXECUTION", notes };
    }
    notes.push("conflicting_idempotency_payload");
    return { outcome: "RECONCILE_REQUIRED", notes };
  }

  if (opts?.priorEffectUnknown) {
    notes.push("possible_prior_consequential_effect_unknown_result");
    return { outcome: "UNKNOWN_OUTCOME_RECONCILE_REQUIRED", notes };
  }

  const entry: LedgerEntry = {
    messageId: envelope.messageId,
    nonce: envelope.nonce,
    idempotencyKey: envelope.idempotencyKey,
    payloadHash,
    sessionId: envelope.sessionId,
    sequence: envelope.sequence,
    recordedAt: new Date().toISOString(),
    effectApplied: Boolean(opts?.applyEffect),
    effectResult: opts?.applyEffect ? "KNOWN_SUCCESS" : undefined,
  };

  ledger.seenMessageIds.add(envelope.messageId);
  ledger.seenNonces.add(envelope.nonce);
  ledger.byIdempotency.set(envelope.idempotencyKey, entry);
  ledger.lastSequenceBySession.set(envelope.sessionId, envelope.sequence);
  ledger.entries.push(entry);

  // Persist fixture ledger file (isolated temp only)
  fs.writeFileSync(
    path.join(ledger.root, "ledger.json"),
    JSON.stringify(ledger.entries, null, 2),
    "utf8",
  );

  return { outcome: "ACCEPTED", notes };
}

/** Lost acknowledgement simulation — must not blind-retry consequential effects. */
export function simulateLostAcknowledgement(opts: {
  priorEffectUnknown: boolean;
}): ReplayOutcome {
  if (opts.priorEffectUnknown) return "UNKNOWN_OUTCOME_RECONCILE_REQUIRED";
  return "NO_DOUBLE_EXECUTION";
}
