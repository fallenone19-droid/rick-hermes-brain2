/**
 * GAP-03 residual channel — C/D host/shared residuals.
 *
 * APPROVE_GAP_03_COMPOSITE_LIVE_PATH authorizes the live composite path +
 * residual *channel* implementation only.
 *
 * It does NOT accept residual risk. Human acceptance requires a separate
 * named Michael decision:
 *   ACCEPT_GAP_03_RESIDUAL_<id>
 *   or ACCEPT_GAP_03_RESIDUAL_BATCH listing exact residual ids.
 *
 * Durable acceptances hydrate from:
 *   rick/reviews/rick-tenant-isolation-verification-stage1/GAP_03_RESIDUAL_ACCEPTANCE_STATE.json
 *
 * Does NOT set TENANT_ISOLATION_VERIFIED=YES / ACCEPT_TENANT_ISOLATION_VERIFIED.
 */
import fs from "node:fs";
import path from "node:path";
import type { SharedComponentClass } from "./types";

export const GAP_03_AUTHORIZATION = "APPROVE_GAP_03_COMPOSITE_LIVE_PATH" as const;

/** Separate residual-acceptance batch token. */
export const GAP_03_RESIDUAL_BATCH_ACCEPT =
  "ACCEPT_GAP_03_RESIDUAL_BATCH" as const;

/** Defer token for NOT_CONFIGURED residuals (non-blocking bookkeeping). */
export const GAP_03_RESIDUAL_NOT_CONFIGURED_DEFER =
  "DEFER_GAP_03_RESIDUAL_NOT_CONFIGURED" as const;

/** Host-global by design (packet class C). Still needs named residual accept. */
export const GAP_03_RESIDUAL_C_IDS = [
  "tool_registries",
  "transport_metadata",
  "hermes_host_runtime",
] as const;

/** Explicit human residual (packet class D). */
export const GAP_03_RESIDUAL_D_IDS = [
  "hermes_tree",
  "monitoring_history",
  "recovery_artifacts",
  "audit_logs",
  "hermes_flat_historical_residue",
] as const;

export const GAP_03_RESIDUAL_IDS = [
  ...GAP_03_RESIDUAL_C_IDS,
  ...GAP_03_RESIDUAL_D_IDS,
] as const;

export type Gap03ResidualId = (typeof GAP_03_RESIDUAL_IDS)[number];

export type Gap03ResidualClass = "C" | "D";

export type Gap03ResidualRecord = {
  componentId: Gap03ResidualId;
  residualClass: Gap03ResidualClass;
  /** Channel exists under APPROVE — not the same as human acceptance. */
  channelImplemented: true;
  /** True only after ACCEPT_GAP_03_RESIDUAL_* (never via APPROVE alone). */
  humanAccepted: boolean;
  authorization: string | null;
  reason: string | null;
  acceptedAt: string | null;
};

export type Gap03ResidualDurableState = {
  schemaVersion: 1;
  updatedAt: string;
  authorization: string | null;
  reason: string | null;
  acceptedIds: Gap03ResidualId[];
  deferredNotConfiguredIds: Gap03ResidualId[];
  records: Gap03ResidualRecord[];
  walls: {
    TENANT_ISOLATION_VERIFIED: "NO";
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED";
    BUSINESS_OPERATIONS_GATE: "CLOSED";
    GAP_04_STARTED: "NO";
  };
};

const residualStore = new Map<string, Gap03ResidualRecord>();
const deferredNotConfigured = new Set<string>();

let gap03Authorized = false;
let residualChannelImplemented = false;
let durableHydrated = false;

export function gap03ResidualAcceptanceStatePath(cwd = process.cwd()): string {
  return path.join(
    cwd,
    "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_03_RESIDUAL_ACCEPTANCE_STATE.json",
  );
}

function emptyDurableState(
  now = new Date().toISOString(),
): Gap03ResidualDurableState {
  return {
    schemaVersion: 1,
    updatedAt: now,
    authorization: null,
    reason: null,
    acceptedIds: [],
    deferredNotConfiguredIds: [],
    records: [],
    walls: {
      TENANT_ISOLATION_VERIFIED: "NO",
      ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED",
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      GAP_04_STARTED: "NO",
    },
  };
}

/** READ durable residual acceptance state (no create-on-read). */
export function readGap03ResidualDurableState(
  cwd = process.cwd(),
): Gap03ResidualDurableState | null {
  const p = gap03ResidualAcceptanceStatePath(cwd);
  try {
    if (!fs.existsSync(p)) return null;
    const raw = JSON.parse(
      fs.readFileSync(p, "utf8"),
    ) as Gap03ResidualDurableState;
    if (raw?.schemaVersion !== 1) return null;
    return raw;
  } catch {
    return null;
  }
}

function applyDurableStateToMemory(state: Gap03ResidualDurableState): void {
  for (const rec of state.records ?? []) {
    if (!(GAP_03_RESIDUAL_IDS as readonly string[]).includes(rec.componentId)) {
      continue;
    }
    residualStore.set(rec.componentId, {
      ...rec,
      channelImplemented: true,
    });
  }
  deferredNotConfigured.clear();
  for (const id of state.deferredNotConfiguredIds ?? []) {
    if ((GAP_03_RESIDUAL_IDS as readonly string[]).includes(id)) {
      deferredNotConfigured.add(id);
    }
  }
  if ((state.acceptedIds?.length ?? 0) > 0 || (state.records?.length ?? 0) > 0) {
    residualChannelImplemented = true;
  }
}

/** Hydrate in-memory residual store from durable receipt (idempotent). */
export function hydrateGap03ResidualDurableState(cwd = process.cwd()): {
  hydrated: boolean;
  acceptedCount: number;
  deferredCount: number;
} {
  const state = readGap03ResidualDurableState(cwd);
  if (!state) {
    durableHydrated = true;
    return { hydrated: false, acceptedCount: 0, deferredCount: 0 };
  }
  applyDurableStateToMemory(state);
  durableHydrated = true;
  return {
    hydrated: true,
    acceptedCount: state.acceptedIds.length,
    deferredCount: state.deferredNotConfiguredIds.length,
  };
}

function buildDurableSnapshot(opts: {
  authorization: string | null;
  reason: string | null;
}): Gap03ResidualDurableState {
  const acceptedIds = GAP_03_RESIDUAL_IDS.filter((id) =>
    isGap03ResidualAccepted(id),
  );
  const records = acceptedIds.map((id) => {
    const rec = residualStore.get(id)!;
    return { ...rec };
  });
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    authorization: opts.authorization,
    reason: opts.reason,
    acceptedIds,
    deferredNotConfiguredIds: GAP_03_RESIDUAL_IDS.filter((id) =>
      deferredNotConfigured.has(id),
    ),
    records,
    walls: {
      TENANT_ISOLATION_VERIFIED: "NO",
      ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED",
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      GAP_04_STARTED: "NO",
    },
  };
}

/** Persist current accepts + deferred NOT_CONFIGURED ids. */
export function persistGap03ResidualDurableState(opts: {
  authorization: string | null;
  reason: string | null;
  cwd?: string;
}): Gap03ResidualDurableState {
  const cwd = opts.cwd ?? process.cwd();
  const state = buildDurableSnapshot({
    authorization: opts.authorization,
    reason: opts.reason,
  });
  const p = gap03ResidualAcceptanceStatePath(cwd);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(state, null, 2) + "\n", "utf8");
  return state;
}

export function authorizeGap03CompositeLivePath(
  token: typeof GAP_03_AUTHORIZATION,
): boolean {
  if (token !== GAP_03_AUTHORIZATION) return false;
  gap03Authorized = true;
  return true;
}

export function gap03CompositeLivePathAuthorized(): boolean {
  return gap03Authorized;
}

export function gap03ResidualChannelImplemented(): boolean {
  return residualChannelImplemented;
}

export function gap03ResidualHumanAcceptanceIssued(): boolean {
  return GAP_03_RESIDUAL_IDS.every(
    (id) => residualStore.get(id)?.humanAccepted === true,
  );
}

/** True when any id has been human-accepted under ACCEPT_* (partial OK). */
export function gap03ResidualAcceptanceExecuted(): boolean {
  return GAP_03_RESIDUAL_IDS.some(
    (id) => residualStore.get(id)?.humanAccepted === true,
  );
}

export function acceptGap03ResidualTokenFor(
  id: Gap03ResidualId,
): `ACCEPT_GAP_03_RESIDUAL_${Gap03ResidualId}` {
  return `ACCEPT_GAP_03_RESIDUAL_${id}`;
}

export function residualClassFor(id: Gap03ResidualId): Gap03ResidualClass {
  return (GAP_03_RESIDUAL_C_IDS as readonly string[]).includes(id) ? "C" : "D";
}

/** Test/reset only — does not expand authority. Does not delete durable file. */
export function resetGap03AuthorizationForTests(): void {
  gap03Authorized = false;
  residualChannelImplemented = false;
  residualStore.clear();
  deferredNotConfigured.clear();
  durableHydrated = false;
}

/**
 * Implement residual channel under APPROVE only.
 * Hydrates durable accepts first; leaves non-accepted residuals PENDING.
 * Does NOT mark new RESIDUAL_ACCEPTED without ACCEPT_*.
 */
export function implementGap03ResidualChannel(opts?: {
  cwd?: string;
  skipDurableHydrate?: boolean;
}):
  | {
      ok: true;
      channelImplemented: true;
      pending: Gap03ResidualId[];
      humanAccepted: false;
    }
  | { ok: false; code: string } {
  if (!gap03Authorized) return { ok: false, code: "GAP_03_NOT_AUTHORIZED" };
  if (!opts?.skipDurableHydrate && !durableHydrated) {
    hydrateGap03ResidualDurableState(opts?.cwd ?? process.cwd());
  }
  const pending: Gap03ResidualId[] = [];
  for (const id of GAP_03_RESIDUAL_IDS) {
    const existing = residualStore.get(id);
    if (existing?.humanAccepted === true) {
      continue;
    }
    residualStore.set(id, {
      componentId: id,
      residualClass: residualClassFor(id),
      channelImplemented: true,
      humanAccepted: false,
      authorization: null,
      reason: null,
      acceptedAt: null,
    });
    pending.push(id);
  }
  residualChannelImplemented = true;
  return {
    ok: true,
    channelImplemented: true,
    pending,
    humanAccepted: false,
  };
}

/**
 * @deprecated Unauthorized under APPROVE alone. Kept as hard refusal so
 * call sites cannot silently accept residuals via the old stamp path.
 */
export function stampGap03PacketResidualsUnderApprove(): {
  ok: false;
  code: "RESIDUAL_ACCEPTANCE_REQUIRES_SEPARATE_NAMED_DECISION";
} {
  return {
    ok: false,
    code: "RESIDUAL_ACCEPTANCE_REQUIRES_SEPARATE_NAMED_DECISION",
  };
}

/**
 * Record human residual acceptances.
 * Requires ACCEPT_GAP_03_RESIDUAL_<id> per id, or ACCEPT_GAP_03_RESIDUAL_BATCH
 * with exact acceptedIds. APPROVE_GAP_03_COMPOSITE_LIVE_PATH is rejected.
 */
export function recordGap03ResidualAcceptances(
  ids: readonly Gap03ResidualId[],
  opts: {
    authorization: string;
    reason: string;
    /** Required when authorization is ACCEPT_GAP_03_RESIDUAL_BATCH. */
    acceptedIds?: readonly Gap03ResidualId[];
    cwd?: string;
    persist?: boolean;
  },
): { ok: true; recorded: Gap03ResidualId[] } | { ok: false; code: string } {
  if (!residualChannelImplemented && !gap03Authorized) {
    return { ok: false, code: "GAP_03_RESIDUAL_CHANNEL_NOT_IMPLEMENTED" };
  }
  if (opts.authorization === GAP_03_AUTHORIZATION) {
    return {
      ok: false,
      code: "APPROVE_DOES_NOT_ACCEPT_RESIDUAL_RISK",
    };
  }

  const recorded: Gap03ResidualId[] = [];
  const now = new Date().toISOString();

  if (opts.authorization === GAP_03_RESIDUAL_BATCH_ACCEPT) {
    const batch = opts.acceptedIds ?? [];
    if (batch.length === 0) {
      return { ok: false, code: "BATCH_ACCEPTED_IDS_REQUIRED" };
    }
    const batchSet = new Set(batch);
    const idSet = new Set(ids);
    if (
      batchSet.size !== idSet.size ||
      [...idSet].some((i) => !batchSet.has(i))
    ) {
      return { ok: false, code: "BATCH_IDS_MUST_EXACTLY_MATCH" };
    }
    for (const id of ids) {
      if (!(GAP_03_RESIDUAL_IDS as readonly string[]).includes(id)) {
        return { ok: false, code: `UNKNOWN_RESIDUAL_ID:${id}` };
      }
      residualStore.set(id, {
        componentId: id,
        residualClass: residualClassFor(id),
        channelImplemented: true,
        humanAccepted: true,
        authorization: GAP_03_RESIDUAL_BATCH_ACCEPT,
        reason: opts.reason,
        acceptedAt: now,
      });
      deferredNotConfigured.delete(id);
      recorded.push(id);
    }
    residualChannelImplemented = true;
    if (opts.persist !== false) {
      persistGap03ResidualDurableState({
        authorization: GAP_03_RESIDUAL_BATCH_ACCEPT,
        reason: opts.reason,
        cwd: opts.cwd,
      });
    }
    return { ok: true, recorded };
  }

  if (ids.length !== 1) {
    return {
      ok: false,
      code: "MULTI_ID_REQUIRES_ACCEPT_GAP_03_RESIDUAL_BATCH",
    };
  }
  const id = ids[0]!;
  if (!(GAP_03_RESIDUAL_IDS as readonly string[]).includes(id)) {
    return { ok: false, code: `UNKNOWN_RESIDUAL_ID:${id}` };
  }
  const expected = acceptGap03ResidualTokenFor(id);
  if (opts.authorization !== expected) {
    return {
      ok: false,
      code: `RESIDUAL_ACCEPT_TOKEN_MISMATCH:expected_${expected}`,
    };
  }
  residualStore.set(id, {
    componentId: id,
    residualClass: residualClassFor(id),
    channelImplemented: true,
    humanAccepted: true,
    authorization: opts.authorization,
    reason: opts.reason,
    acceptedAt: now,
  });
  deferredNotConfigured.delete(id);
  recorded.push(id);
  residualChannelImplemented = true;
  if (opts.persist !== false) {
    persistGap03ResidualDurableState({
      authorization: opts.authorization,
      reason: opts.reason,
      cwd: opts.cwd,
    });
  }
  return { ok: true, recorded };
}

/**
 * Record DEFER_GAP_03_RESIDUAL_NOT_CONFIGURED for absent residuals.
 * Does NOT accept residual risk (humanAccepted stays false).
 */
export function deferGap03ResidualNotConfigured(
  ids: readonly Gap03ResidualId[],
  opts: {
    authorization: string;
    reason: string;
    cwd?: string;
    persist?: boolean;
  },
): { ok: true; deferred: Gap03ResidualId[] } | { ok: false; code: string } {
  if (opts.authorization !== GAP_03_RESIDUAL_NOT_CONFIGURED_DEFER) {
    return { ok: false, code: "DEFER_TOKEN_MISMATCH" };
  }
  if (!gap03Authorized && !residualChannelImplemented) {
    return { ok: false, code: "GAP_03_RESIDUAL_CHANNEL_NOT_IMPLEMENTED" };
  }
  const deferred: Gap03ResidualId[] = [];
  for (const id of ids) {
    if (!(GAP_03_RESIDUAL_IDS as readonly string[]).includes(id)) {
      return { ok: false, code: `UNKNOWN_RESIDUAL_ID:${id}` };
    }
    if (isGap03ResidualAccepted(id)) {
      return { ok: false, code: `CANNOT_DEFER_ALREADY_ACCEPTED:${id}` };
    }
    deferredNotConfigured.add(id);
    deferred.push(id);
  }
  if (opts.persist !== false) {
    persistGap03ResidualDurableState({
      authorization: opts.authorization,
      reason: opts.reason,
      cwd: opts.cwd,
    });
  }
  return { ok: true, deferred };
}

export function isGap03ResidualDeferredNotConfigured(
  componentId: string,
): boolean {
  return deferredNotConfigured.has(componentId);
}

export function listGap03DeferredNotConfiguredIds(): Gap03ResidualId[] {
  return GAP_03_RESIDUAL_IDS.filter((id) => deferredNotConfigured.has(id));
}

export function isGap03ResidualAccepted(componentId: string): boolean {
  return residualStore.get(componentId)?.humanAccepted === true;
}

export function listGap03ResidualAcceptances(): Gap03ResidualRecord[] {
  return [...residualStore.values()].map((r) => ({ ...r }));
}

export function gap03ResidualDisposition(id: Gap03ResidualId): {
  residualClass: Gap03ResidualClass;
  channelImplemented: boolean;
  humanAccepted: boolean;
  deferredNotConfigured: boolean;
  acceptanceStatus:
    | "ACCEPTED"
    | "DEFERRED_NOT_CONFIGURED"
    | "PENDING_HUMAN_DECISION"
    | "CHANNEL_NOT_IMPLEMENTED";
  hostGlobalByDesign: boolean;
} {
  const rec = residualStore.get(id);
  const residualClass = residualClassFor(id);
  const deferred = deferredNotConfigured.has(id);
  if (rec?.humanAccepted === true) {
    return {
      residualClass,
      channelImplemented: true,
      humanAccepted: true,
      deferredNotConfigured: false,
      acceptanceStatus: "ACCEPTED",
      hostGlobalByDesign: residualClass === "C",
    };
  }
  if (deferred) {
    return {
      residualClass,
      channelImplemented:
        residualChannelImplemented || rec?.channelImplemented === true,
      humanAccepted: false,
      deferredNotConfigured: true,
      acceptanceStatus: "DEFERRED_NOT_CONFIGURED",
      hostGlobalByDesign: residualClass === "C",
    };
  }
  if (residualChannelImplemented || rec?.channelImplemented === true) {
    return {
      residualClass,
      channelImplemented: true,
      humanAccepted: false,
      deferredNotConfigured: false,
      acceptanceStatus: "PENDING_HUMAN_DECISION",
      hostGlobalByDesign: residualClass === "C",
    };
  }
  return {
    residualClass,
    channelImplemented: false,
    humanAccepted: false,
    deferredNotConfigured: false,
    acceptanceStatus: "CHANNEL_NOT_IMPLEMENTED",
    hostGlobalByDesign: residualClass === "C",
  };
}

/**
 * Successor component ids cleared when parent residual id is human-accepted.
 * Flat historical and host_runtime are NOT cleared by ACCEPT_hermes_tree —
 * each requires its own ACCEPT_* (GAP-03 flat-historical remediation).
 */
export const GAP_03_RESIDUAL_SUCCESSORS: Record<string, readonly string[]> = {
  hermes_tree: ["hermes_tree"],
  hermes_host_runtime: ["hermes_host_runtime"],
  hermes_flat_historical_residue: ["hermes_flat_historical_residue"],
  audit_logs: ["audit_logs", "hermes_development_audits"],
  monitoring_history: ["monitoring_history"],
  recovery_artifacts: ["recovery_artifacts"],
  tool_registries: ["tool_registries"],
  transport_metadata: ["transport_metadata"],
};

/** RESIDUAL_ACCEPTED only when humanAccepted=true under ACCEPT_* token. */
export function residualClassificationFor(
  componentId: string,
): SharedComponentClass | null {
  if (isGap03ResidualAccepted(componentId)) return "RESIDUAL_ACCEPTED";
  for (const [parent, successors] of Object.entries(
    GAP_03_RESIDUAL_SUCCESSORS,
  )) {
    if (
      successors.includes(componentId) &&
      isGap03ResidualAccepted(parent)
    ) {
      return "RESIDUAL_ACCEPTED";
    }
  }
  return null;
}

export function pendingGap03ResidualIds(): Gap03ResidualId[] {
  return GAP_03_RESIDUAL_IDS.filter(
    (id) => residualStore.get(id)?.humanAccepted !== true,
  );
}

export function gap03LetterLockStamp() {
  const pending = pendingGap03ResidualIds();
  const deferred = listGap03DeferredNotConfiguredIds();
  return Object.freeze({
    GAP_03_COMPOSITE_LIVE_PATH: gap03Authorized
      ? ("APPROVED" as const)
      : ("NOT_AUTHORIZED" as const),
    GAP_03_AUTHORIZATION,
    RESIDUAL_CHANNEL_IMPLEMENTED: residualChannelImplemented
      ? ("YES" as const)
      : ("NO" as const),
    RESIDUAL_ACCEPTANCE_PENDING:
      residualChannelImplemented && pending.length > 0
        ? ("YES" as const)
        : ("NO" as const),
    RESIDUAL_ACCEPTANCE_EXECUTED: gap03ResidualAcceptanceExecuted()
      ? ("YES" as const)
      : ("NO" as const),
    RESIDUAL_HUMAN_ACCEPTANCE_ISSUED: gap03ResidualHumanAcceptanceIssued()
      ? ("YES" as const)
      : ("NO" as const),
    HUMAN_ACCEPTED: gap03ResidualHumanAcceptanceIssued()
      ? ("YES" as const)
      : ("NO" as const),
    PENDING_RESIDUAL_IDS: pending.join(",") || "NONE",
    DEFERRED_NOT_CONFIGURED_IDS: deferred.join(",") || "NONE",
    TENANT_ISOLATION_VERIFIED: "NO" as const,
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED" as const,
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" as const,
    GAP_04_STARTED: "NO" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    LIVE_SECRET_ROTATION: "NO" as const,
    RESIDUAL_ACCEPTED_COUNT: GAP_03_RESIDUAL_IDS.filter((id) =>
      isGap03ResidualAccepted(id),
    ).length,
    RESIDUAL_PENDING_COUNT: pending.length,
  });
}

/** Test helper — empty durable snapshot shape. */
export function emptyGap03ResidualDurableStateForTests(): Gap03ResidualDurableState {
  return emptyDurableState();
}
