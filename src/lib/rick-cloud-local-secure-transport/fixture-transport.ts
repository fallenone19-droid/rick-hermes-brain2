/**
 * Fixture transport adapters — in-memory / temp ledger only.
 * Every attestation labeled FIXTURE / FIXTURE_ONLY / NOT_LIVE.
 * Never opens sockets to live peers.
 */
import { createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  FixtureLabel,
  IntegrityKind,
  TransportMessageEnvelope,
} from "./types";
import { fixtureEnvelope, validateEnvelope } from "./envelope";
import {
  createFixtureReplayLedger,
  processFixtureDelivery,
  type FixtureReplayLedger,
} from "./replay-idempotency";
import {
  advanceFixtureSession,
  createFixtureSession,
  type FixtureSession,
} from "./session-fixture";
import { classifyCommand } from "./command-classifier";

export const FIXTURE_LABELS: FixtureLabel[] = [
  "FIXTURE",
  "FIXTURE_ONLY",
  "NOT_LIVE",
];

/** Ephemeral fixture HMAC material — never accepted by live-status logic. */
export const FIXTURE_HMAC_SECRET = "FIXTURE_ONLY_HMAC_NOT_LIVE_NOT_PRODUCTION";

export type InMemoryFixtureTransport = {
  kind: "IN_MEMORY_FIXTURE";
  labels: FixtureLabel[];
  session: FixtureSession;
  ledger: FixtureReplayLedger;
  inbox: TransportMessageEnvelope[];
  send: (
    envelope: TransportMessageEnvelope,
  ) => ReturnType<typeof processFixtureDelivery> & {
    validation: ReturnType<typeof validateEnvelope>;
    command?: ReturnType<typeof classifyCommand>;
  };
  cleanup: () => void;
};

export function createInMemoryFixtureTransport(): InMemoryFixtureTransport {
  const ledger = createFixtureReplayLedger("cl-b-transport");
  const session = createFixtureSession();
  const authSession = advanceFixtureSession(session, "AUTHENTICATED");
  const inbox: TransportMessageEnvelope[] = [];

  const transport: InMemoryFixtureTransport = {
    kind: "IN_MEMORY_FIXTURE",
    labels: [...FIXTURE_LABELS],
    session: authSession,
    ledger,
    inbox,
    send(envelope) {
      const validation = validateEnvelope(envelope, {
        expectedStageId: envelope.stageId,
        expectedRunId: envelope.runId,
        expectedTaskId: envelope.taskId,
      });
      const command = classifyCommand(envelope.purpose);
      if (!validation.ok) {
        return {
          outcome: "REJECT_EXPIRED" as const,
          notes: [...FIXTURE_LABELS, ...validation.reasons],
          validation,
          command,
        };
      }
      if (!command.allowed) {
        return {
          outcome: "RECONCILE_REQUIRED" as const,
          notes: [
            ...FIXTURE_LABELS,
            `command_rejected:${command.reason}`,
          ],
          validation,
          command,
        };
      }
      const delivery = processFixtureDelivery(ledger, envelope, {
        sessionActive: transport.session.state === "AUTHENTICATED",
      });
      if (delivery.outcome === "ACCEPTED") {
        inbox.push(envelope);
      }
      return { ...delivery, validation, command };
    },
    cleanup: () => ledger.cleanup(),
  };
  return transport;
}

export type FileBackedFixtureLedger = {
  root: string;
  labels: FixtureLabel[];
  writeReceipt: (name: string, body: unknown) => string;
  cleanup: () => void;
};

export function createFileBackedFixtureLedger(
  prefix = "cl-b-receipts",
): FileBackedFixtureLedger {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  return {
    root,
    labels: [...FIXTURE_LABELS],
    writeReceipt(name, body) {
      const p = path.join(root, name);
      fs.writeFileSync(
        p,
        JSON.stringify(
          { ...((body as object) || {}), labels: FIXTURE_LABELS },
          null,
          2,
        ),
      );
      return p;
    },
    cleanup: () => {
      try {
        fs.rmSync(root, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

/** Fixture HMAC over payload hash — proves classifier behavior only. */
export function fixtureHmacIntegrity(
  payloadHash: string,
  secret = FIXTURE_HMAC_SECRET,
): { integrity: IntegrityKind; mac: string; labels: FixtureLabel[] } {
  const mac = createHmac("sha256", secret).update(payloadHash).digest("hex");
  return {
    integrity: "HMAC",
    mac,
    labels: [...FIXTURE_LABELS],
  };
}

export function verifyFixtureHmac(
  payloadHash: string,
  mac: string,
  secret = FIXTURE_HMAC_SECRET,
): boolean {
  const expected = createHmac("sha256", secret)
    .update(payloadHash)
    .digest("hex");
  return expected === mac;
}

/**
 * Create a fixture identity file inside an isolated temp scope only.
 * Never writes to the live `.hermes/memory/rick-node-identity.json`.
 */
export function createFixtureIdentityInIsolatedScope(): {
  root: string;
  identityPath: string;
  identity: {
    nodeId: string;
    role: string;
    label: string;
    createdAt: string;
    hostFingerprint: string;
  };
  labels: FixtureLabel[];
  cleanup: () => void;
} {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cl-b-fixture-id-"));
  const identityPath = path.join(
    root,
    ".hermes",
    "memory",
    "rick-node-identity.json",
  );
  fs.mkdirSync(path.dirname(identityPath), { recursive: true });
  const identity = {
    nodeId: `fixture_${randomBytes(6).toString("hex")}`,
    role: "cloud",
    label: "Fixture Identity",
    createdAt: new Date().toISOString(),
    hostFingerprint: `fixture_fp_${randomBytes(4).toString("hex")}`,
  };
  fs.writeFileSync(identityPath, JSON.stringify(identity, null, 2));
  return {
    root,
    identityPath,
    identity,
    labels: [...FIXTURE_LABELS],
    cleanup: () => {
      try {
        fs.rmSync(root, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

export function defaultFixturePing(): TransportMessageEnvelope {
  return fixtureEnvelope({ purpose: "STATUS_PING" });
}
