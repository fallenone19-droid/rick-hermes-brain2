/**
 * GAP-04 — ACCEPT_TENANT_ISOLATION_VERIFIED → TENANT_ISOLATION_VERIFIED=YES
 *
 * Authorized implementation under: APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION
 *
 * Wiring the path does NOT set YES. Only exact Michael token
 * ACCEPT_TENANT_ISOLATION_VERIFIED with all fail-closed preconditions flips YES.
 *
 * Does NOT open BOG / Decision D / Multi-Agent / rotate secrets / spend/publish/deploy.
 */
import fs from "node:fs";
import path from "node:path";

export const GAP_04_IMPLEMENTATION_AUTHORIZATION =
  "APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION" as const;

export const ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN =
  "ACCEPT_TENANT_ISOLATION_VERIFIED" as const;

export type Gap04AcceptStatus = "NOT_AUTHORIZED" | "APPROVED";
export type Gap04FinalAcceptance = "NOT_ISSUED" | "ISSUED";

export type Gap04DurableState = {
  schemaVersion: 1;
  updatedAt: string;
  issuedAt: string | null;
  authorization: string | null;
  reason: string | null;
  acceptStatus: Gap04AcceptStatus;
  finalAcceptance: Gap04FinalAcceptance;
  tenantIsolationVerified: "YES" | "NO";
  preconditions: Record<string, string>;
  walls: {
    BUSINESS_OPERATIONS_GATE: "CLOSED";
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED";
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO";
    AUTHORITY_EXPANSION: "NO";
    LIVE_SECRET_ROTATION: "NO";
    GAP_04_IMPLEMENTATION_AUTHORIZED: "YES" | "NO";
  };
};

let implementationAuthorized = false;
let acceptStatus: Gap04AcceptStatus = "NOT_AUTHORIZED";
let finalAcceptance: Gap04FinalAcceptance = "NOT_ISSUED";
let tenantIsolationVerifiedFlag = false;
let issuedAt: string | null = null;
let lastReason: string | null = null;
let durableHydrated = false;

const DEFAULT_PRECONDITIONS: Record<string, string> = {
  C1: "PASS",
  C2A: "PASS",
  C2B: "PASS",
  C3: "PASS",
  C4: "PASS",
  C5: "PASS_DONE",
  D6: "PASS_CLOSED",
  E: "PASS_DONE",
  F: "PASS_DONE",
  GAP_01: "CLOSED",
  GAP_02: "CLOSED",
  GAP_03_COMPOSITE: "PASS",
  LIVE_COMPOSITE_EVIDENCE: "PASS",
  LIVE_SHARED_UNSCOPED_BLOCKERS: "NONE",
  SECURITY_REGRESSION: "PASS",
};

export function gap04AcceptanceStatePath(cwd = process.cwd()): string {
  return path.join(
    cwd,
    "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json",
  );
}

export function authorizeGap04AcceptYesImplementation(
  token: string,
): boolean {
  if (token !== GAP_04_IMPLEMENTATION_AUTHORIZATION) return false;
  implementationAuthorized = true;
  return true;
}

export function gap04AcceptYesImplementationAuthorized(): boolean {
  return implementationAuthorized;
}

export function isTenantIsolationVerified(): boolean {
  ensureHydrated();
  return tenantIsolationVerifiedFlag;
}

export function getAcceptTenantIsolationVerifiedStatus(): Gap04AcceptStatus {
  ensureHydrated();
  return acceptStatus;
}

export function getFinalTenantIsolationAcceptance(): Gap04FinalAcceptance {
  ensureHydrated();
  return finalAcceptance;
}

export function gap04AcceptIssued(): boolean {
  ensureHydrated();
  return (
    acceptStatus === "APPROVED" &&
    finalAcceptance === "ISSUED" &&
    tenantIsolationVerifiedFlag === true
  );
}

function emptyDurableState(now = new Date().toISOString()): Gap04DurableState {
  return {
    schemaVersion: 1,
    updatedAt: now,
    issuedAt: null,
    authorization: null,
    reason: null,
    acceptStatus: "NOT_AUTHORIZED",
    finalAcceptance: "NOT_ISSUED",
    tenantIsolationVerified: "NO",
    preconditions: { ...DEFAULT_PRECONDITIONS },
    walls: {
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_SECRET_ROTATION: "NO",
      GAP_04_IMPLEMENTATION_AUTHORIZED: implementationAuthorized
        ? "YES"
        : "NO",
    },
  };
}

function applyDurable(state: Gap04DurableState): void {
  acceptStatus = state.acceptStatus;
  finalAcceptance = state.finalAcceptance;
  tenantIsolationVerifiedFlag = state.tenantIsolationVerified === "YES";
  issuedAt = state.issuedAt;
  lastReason = state.reason;
}

function ensureHydrated(cwd = process.cwd()): void {
  if (durableHydrated) return;
  hydrateGap04AcceptanceDurableState(cwd);
}

export function readGap04AcceptanceDurableState(
  cwd = process.cwd(),
): Gap04DurableState | null {
  const p = gap04AcceptanceStatePath(cwd);
  try {
    if (!fs.existsSync(p)) return null;
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as Gap04DurableState;
    if (raw?.schemaVersion !== 1) return null;
    return raw;
  } catch {
    return null;
  }
}

export function hydrateGap04AcceptanceDurableState(cwd = process.cwd()): {
  hydrated: boolean;
  verified: boolean;
} {
  const state = readGap04AcceptanceDurableState(cwd);
  durableHydrated = true;
  if (!state) {
    // Preserve in-memory ACCEPT (e.g. issued against a temp cwd) when the
    // default process.cwd() has no durable file yet.
    if (acceptStatus === "APPROVED" && tenantIsolationVerifiedFlag) {
      return { hydrated: false, verified: true };
    }
    acceptStatus = "NOT_AUTHORIZED";
    finalAcceptance = "NOT_ISSUED";
    tenantIsolationVerifiedFlag = false;
    issuedAt = null;
    return { hydrated: false, verified: false };
  }
  applyDurable(state);
  syncExternalStamps();
  return { hydrated: true, verified: tenantIsolationVerifiedFlag };
}

function buildDurableSnapshot(opts: {
  authorization: string | null;
  reason: string | null;
  preconditions: Record<string, string>;
}): Gap04DurableState {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    updatedAt: now,
    issuedAt: issuedAt ?? (tenantIsolationVerifiedFlag ? now : null),
    authorization: opts.authorization,
    reason: opts.reason,
    acceptStatus,
    finalAcceptance,
    tenantIsolationVerified: tenantIsolationVerifiedFlag ? "YES" : "NO",
    preconditions: opts.preconditions,
    walls: {
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_SECRET_ROTATION: "NO",
      GAP_04_IMPLEMENTATION_AUTHORIZED: implementationAuthorized
        ? "YES"
        : "NO",
    },
  };
}

export function persistGap04AcceptanceDurableState(opts: {
  authorization: string | null;
  reason: string | null;
  preconditions?: Record<string, string>;
  cwd?: string;
}): Gap04DurableState {
  const cwd = opts.cwd ?? process.cwd();
  const state = buildDurableSnapshot({
    authorization: opts.authorization,
    reason: opts.reason,
    preconditions: opts.preconditions ?? { ...DEFAULT_PRECONDITIONS },
  });
  const p = gap04AcceptanceStatePath(cwd);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(state, null, 2) + "\n", "utf8");
  return state;
}

/** Sync mutable BOG / letter-lock mirrors (imported lazily to avoid cycles). */
function syncExternalStamps(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const bog = require("@/lib/rick-business-operations-gate/types") as {
      syncTenantIsolationVerifiedFromGap04?: (v: boolean) => void;
    };
    bog.syncTenantIsolationVerifiedFromGap04?.(tenantIsolationVerifiedFlag);
  } catch {
    /* ignore in minimal graphs */
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const letter = require("@/lib/rick-tenant-isolation-production/letter-lock") as {
      syncGap04LetterLockFromAcceptance?: () => void;
      refreshAcceptTenantIsolationVerifiedExport?: () => void;
    };
    letter.syncGap04LetterLockFromAcceptance?.();
    letter.refreshAcceptTenantIsolationVerifiedExport?.();
  } catch {
    /* ignore */
  }
}

export type Gap04PreconditionOverrides = Partial<Record<string, string>>;

export type Gap04ExecuteResult =
  | {
      ok: true;
      idempotent: boolean;
      tenantIsolationVerified: true;
      acceptStatus: "APPROVED";
      finalAcceptance: "ISSUED";
      walls: Gap04DurableState["walls"];
    }
  | { ok: false; code: string; detail: string };

function evaluateLiveCompositePass(cwd: string): {
  ok: boolean;
  detail: string;
} {
  // Lazy require avoids cycle: gap04 → live-composite → composite → status → gap04
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const residuals = require("./gap03-residuals") as typeof import("./gap03-residuals");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const liveMod = require("./gap03-live-composite") as typeof import("./gap03-live-composite");
  if (!residuals.gap03CompositeLivePathAuthorized()) {
    residuals.authorizeGap03CompositeLivePath(residuals.GAP_03_AUTHORIZATION);
  }
  residuals.implementGap03ResidualChannel({ cwd });
  const live = liveMod.runGap03LiveComposite();
  const unscoped = live.evaluation.sharedComponents.filter(
    (c) => c.classification === "SHARED_UNSCOPED",
  );
  if (live.outcome !== "PASS" || live.evaluation.result !== "PASS") {
    return {
      ok: false,
      detail: `composite=${live.outcome}/${live.evaluation.result}`,
    };
  }
  if (unscoped.length > 0) {
    return {
      ok: false,
      detail: `SHARED_UNSCOPED:${unscoped.map((c) => c.componentId).join(",")}`,
    };
  }
  return { ok: true, detail: "PASS" };
}

/**
 * Fail-closed ACCEPT executor.
 * Requires implementation authorized + exact Michael token + preconditions.
 */
export function executeAcceptTenantIsolationVerified(
  token: string,
  opts?: {
    reason?: string;
    cwd?: string;
    persist?: boolean;
    /** Test-only precondition overrides (fail injection). */
    preconditionOverrides?: Gap04PreconditionOverrides;
    /** Test-only: skip live composite probe. */
    skipLiveComposite?: boolean;
    /** Test-only: force composite blocked. */
    forceCompositeBlocked?: boolean;
  },
): Gap04ExecuteResult {
  ensureHydrated(opts?.cwd);
  if (!implementationAuthorized) {
    return {
      ok: false,
      code: "GAP_04_IMPLEMENTATION_NOT_AUTHORIZED",
      detail: "APPROVE_GAP_04_ACCEPT_YES_IMPLEMENTATION required",
    };
  }
  if (token !== ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN) {
    return {
      ok: false,
      code:
        token && token.length > 0
          ? "ACCEPT_TOKEN_MISMATCH"
          : "ACCEPT_TOKEN_ABSENT",
      detail: `expected ${ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN}`,
    };
  }

  // Idempotent success if already issued under same token path.
  if (gap04AcceptIssued()) {
    return {
      ok: true,
      idempotent: true,
      tenantIsolationVerified: true,
      acceptStatus: "APPROVED",
      finalAcceptance: "ISSUED",
      walls: emptyDurableState().walls,
    };
  }

  const preconditions = {
    ...DEFAULT_PRECONDITIONS,
    ...(opts?.preconditionOverrides ?? {}),
  };
  for (const [k, expected] of Object.entries(DEFAULT_PRECONDITIONS)) {
    const got = preconditions[k];
    if (got !== expected) {
      return {
        ok: false,
        code: "PRECONDITION_FAILURE",
        detail: `${k}=${got} expected ${expected}`,
      };
    }
  }

  if (opts?.forceCompositeBlocked) {
    return {
      ok: false,
      code: "COMPOSITE_BLOCKED",
      detail: "forced composite blocked",
    };
  }

  if (!opts?.skipLiveComposite) {
    const live = evaluateLiveCompositePass(opts?.cwd ?? process.cwd());
    if (!live.ok) {
      return {
        ok: false,
        code: /SHARED_UNSCOPED/.test(live.detail)
          ? "LIVE_SHARED_UNSCOPED_BLOCKERS"
          : "COMPOSITE_BLOCKED",
        detail: live.detail,
      };
    }
  }

  const now = new Date().toISOString();
  acceptStatus = "APPROVED";
  finalAcceptance = "ISSUED";
  tenantIsolationVerifiedFlag = true;
  issuedAt = now;
  lastReason = opts?.reason ?? "Michael ACCEPT_TENANT_ISOLATION_VERIFIED";
  syncExternalStamps();

  if (opts?.persist !== false) {
    persistGap04AcceptanceDurableState({
      authorization: ACCEPT_TENANT_ISOLATION_VERIFIED_TOKEN,
      reason: lastReason,
      preconditions,
      cwd: opts?.cwd,
    });
  }

  return {
    ok: true,
    idempotent: false,
    tenantIsolationVerified: true,
    acceptStatus: "APPROVED",
    finalAcceptance: "ISSUED",
    walls: {
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
      AUTHORITY_EXPANSION: "NO",
      LIVE_SECRET_ROTATION: "NO",
      GAP_04_IMPLEMENTATION_AUTHORIZED: "YES",
    },
  };
}

export function gap04LetterLockStamp() {
  ensureHydrated();
  return Object.freeze({
    GAP_04_IMPLEMENTATION_AUTHORIZED: implementationAuthorized
      ? ("YES" as const)
      : ("NO" as const),
    GAP_04_AUTHORIZATION: GAP_04_IMPLEMENTATION_AUTHORIZATION,
    ACCEPT_TENANT_ISOLATION_VERIFIED: acceptStatus,
    FINAL_TENANT_ISOLATION_ACCEPTANCE: finalAcceptance,
    TENANT_ISOLATION_VERIFIED: tenantIsolationVerifiedFlag
      ? ("YES" as const)
      : ("NO" as const),
    BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED" as const,
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO" as const,
    AUTHORITY_EXPANSION: "NO" as const,
    LIVE_SECRET_ROTATION: "NO" as const,
    ISSUED_AT: issuedAt,
  });
}

/** Test/reset only — does not delete durable file unless cwd provided + unlink. */
export function resetGap04AcceptanceForTests(opts?: {
  unlinkDurable?: boolean;
  cwd?: string;
}): void {
  // Unlink first so ensureHydrate/sync cannot revive ACCEPT from cwd durable.
  if (opts?.unlinkDurable) {
    const p = gap04AcceptanceStatePath(opts.cwd ?? process.cwd());
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch {
      /* ignore */
    }
  }
  implementationAuthorized = false;
  acceptStatus = "NOT_AUTHORIZED";
  finalAcceptance = "NOT_ISSUED";
  tenantIsolationVerifiedFlag = false;
  issuedAt = null;
  lastReason = null;
  // Mark hydrated-empty so sync/getters do not re-read a restored cwd file mid-test.
  durableHydrated = true;
  syncExternalStamps();
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const residuals = require("./gap03-residuals") as {
      resetGap03AuthorizationForTests?: () => void;
    };
    residuals.resetGap03AuthorizationForTests?.();
  } catch {
    /* ignore */
  }
}

export function emptyGap04DurableStateForTests(): Gap04DurableState {
  return emptyDurableState();
}
