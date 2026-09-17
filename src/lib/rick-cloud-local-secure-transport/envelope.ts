/**
 * Message envelope + fail-closed validators.
 * Envelope validation PASS ≠ live transport PASS.
 */
import { createHash } from "node:crypto";
import type {
  EndpointKind,
  IntegrityKind,
  TransportMessageEnvelope,
  ValidationResultKind,
} from "./types";
import {
  FIXTURE_PROTOCOL_VERSION,
  SUPPORTED_FIXTURE_PROTOCOL_VERSIONS,
} from "./types";
import { isSupportedProtocolVersion } from "./protocol-version";

export const REQUIRED_ENVELOPE_FIELDS = [
  "messageId",
  "fromNodeId",
  "toNodeId",
  "fromEndpointKind",
  "toEndpointKind",
  "purpose",
  "protocolVersion",
  "issuedAt",
  "expiresAt",
  "nonce",
  "idempotencyKey",
  "payloadHash",
  "integrity",
  "sequence",
  "sessionId",
  "stageId",
  "runId",
  "taskId",
] as const;

export type EnvelopeValidationContext = {
  expectedToNodeId?: string;
  expectedFromNodeId?: string;
  expectedStageId?: string;
  expectedRunId?: string;
  expectedTaskId?: string;
  nowMs?: number;
  allowUnverifiedDesignIntegrity?: boolean;
};

export type EnvelopeValidationResult = {
  ok: boolean;
  kind: ValidationResultKind;
  reasons: string[];
  envelope?: TransportMessageEnvelope;
};

export function canonicalPayloadHash(payload: unknown): string {
  const canonical = JSON.stringify(payload ?? null);
  return createHash("sha256").update(canonical).digest("hex");
}

export function buildEnvelope(
  partial: Omit<TransportMessageEnvelope, "payloadHash"> & {
    payloadHash?: string;
    payload?: unknown;
  },
): TransportMessageEnvelope {
  const payloadHash =
    partial.payloadHash ?? canonicalPayloadHash(partial.payload);
  return {
    ...partial,
    payloadHash,
    integrity: partial.integrity ?? "UNVERIFIED_DESIGN",
  };
}

export function validateEnvelope(
  raw: Partial<TransportMessageEnvelope> | null | undefined,
  ctx: EnvelopeValidationContext = {},
): EnvelopeValidationResult {
  const reasons: string[] = [];
  if (!raw || typeof raw !== "object") {
    return {
      ok: false,
      kind: "VALIDATION_FAIL_CLOSED",
      reasons: ["envelope_missing"],
    };
  }

  for (const field of REQUIRED_ENVELOPE_FIELDS) {
    const v = raw[field];
    if (v === undefined || v === null || v === "") {
      reasons.push(`missing_${field}`);
    }
  }

  if (raw.protocolVersion && !isSupportedProtocolVersion(raw.protocolVersion)) {
    reasons.push("protocol_mismatch");
  }

  const nowMs = ctx.nowMs ?? Date.now();
  if (raw.expiresAt) {
    const exp = Date.parse(raw.expiresAt);
    if (!Number.isFinite(exp) || exp <= nowMs) {
      reasons.push("expired");
    }
  }
  if (raw.issuedAt) {
    const issued = Date.parse(raw.issuedAt);
    if (!Number.isFinite(issued)) reasons.push("invalid_issuedAt");
  }

  if (
    ctx.expectedFromNodeId &&
    raw.fromNodeId &&
    raw.fromNodeId !== ctx.expectedFromNodeId
  ) {
    reasons.push("wrong_sender");
  }
  if (
    ctx.expectedToNodeId &&
    raw.toNodeId &&
    raw.toNodeId !== ctx.expectedToNodeId
  ) {
    reasons.push("wrong_recipient");
  }
  if (
    ctx.expectedStageId &&
    raw.stageId &&
    raw.stageId !== ctx.expectedStageId
  ) {
    reasons.push("wrong_stageId");
  }
  if (ctx.expectedRunId && raw.runId && raw.runId !== ctx.expectedRunId) {
    reasons.push("wrong_runId");
  }
  if (ctx.expectedTaskId && raw.taskId && raw.taskId !== ctx.expectedTaskId) {
    reasons.push("wrong_taskId");
  }

  if (
    raw.payload !== undefined &&
    raw.payloadHash &&
    canonicalPayloadHash(raw.payload) !== raw.payloadHash
  ) {
    reasons.push("payload_hash_mismatch");
  }

  const allowUnverified = ctx.allowUnverifiedDesignIntegrity !== false;
  if (
    raw.integrity &&
    raw.integrity !== "UNVERIFIED_DESIGN" &&
    !allowUnverified
  ) {
    // Live reports must preserve UNVERIFIED_DESIGN; fixture may model HMAC etc.
    reasons.push("integrity_not_live_verified");
  }

  if (reasons.length) {
    return { ok: false, kind: "VALIDATION_FAIL_CLOSED", reasons };
  }

  return {
    ok: true,
    kind: "VALIDATION_PASS",
    reasons: [],
    envelope: raw as TransportMessageEnvelope,
  };
}

export function fixtureEnvelope(overrides?: Partial<TransportMessageEnvelope>): TransportMessageEnvelope {
  const now = Date.now();
  const payload = overrides?.payload ?? { ping: true };
  return buildEnvelope({
    messageId: overrides?.messageId ?? `msg_fixture_${now}`,
    fromNodeId: overrides?.fromNodeId ?? "fixture_cloud_node",
    toNodeId: overrides?.toNodeId ?? "fixture_local_node",
    fromEndpointKind:
      (overrides?.fromEndpointKind as EndpointKind) ?? "FIXTURE_ENDPOINT",
    toEndpointKind:
      (overrides?.toEndpointKind as EndpointKind) ?? "FIXTURE_ENDPOINT",
    purpose: overrides?.purpose ?? "STATUS_PING",
    protocolVersion: overrides?.protocolVersion ?? FIXTURE_PROTOCOL_VERSION,
    issuedAt: overrides?.issuedAt ?? new Date(now).toISOString(),
    expiresAt:
      overrides?.expiresAt ?? new Date(now + 60_000).toISOString(),
    nonce: overrides?.nonce ?? `nonce_${now}`,
    idempotencyKey: overrides?.idempotencyKey ?? `idem_${now}`,
    integrity: (overrides?.integrity as IntegrityKind) ?? "UNVERIFIED_DESIGN",
    sequence: overrides?.sequence ?? 1,
    sessionId: overrides?.sessionId ?? "sess_fixture_1",
    stageId: overrides?.stageId ?? "rick-cloud-local-secure-transport-stage1",
    runId: overrides?.runId ?? "fixture-run",
    taskId: overrides?.taskId ?? "fixture-task",
    payload,
    ...overrides,
    payloadHash: undefined,
  });
}

export { FIXTURE_PROTOCOL_VERSION, SUPPORTED_FIXTURE_PROTOCOL_VERSIONS };
