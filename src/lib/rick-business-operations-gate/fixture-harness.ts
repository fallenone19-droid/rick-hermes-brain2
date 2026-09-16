/**
 * Fixture-only harness for simulating BOG OPEN without mutating production state.
 * Production authorize()/hooks MUST NOT import treatAsOpen paths except via this module's
 * object-identity token check.
 */
import {
  authorizeCore,
  type AuthorizeCoreOptions,
} from "@/lib/rick-approval-gate-ordering/pipeline-core";
import type {
  AuthorizeRequest,
  AuthorizeResult,
} from "@/lib/rick-approval-gate-ordering/types";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "./gate-state";

/** Opaque frozen token — only this module exports the real instance. */
const BOG_FIXTURE_HARNESS_TOKEN = Object.freeze({
  brand: "rick.bog.fixtureHarness.v1" as const,
});

export type BogFixtureHarness = typeof BOG_FIXTURE_HARNESS_TOKEN;

export function getBogFixtureHarness(): BogFixtureHarness {
  return BOG_FIXTURE_HARNESS_TOKEN;
}

function assertHarness(harness: unknown): asserts harness is BogFixtureHarness {
  if (harness !== BOG_FIXTURE_HARNESS_TOKEN) {
    throw new Error("bog_fixture_harness_required");
  }
}

/**
 * Authorize as if gate were OPEN for this call only.
 * Does NOT mutate BUSINESS_OPERATIONS_GATE_STATE or legacy shim.
 */
export function authorizeWithSimulatedBogOpen(
  req: AuthorizeRequest,
  harness: BogFixtureHarness,
): AuthorizeResult {
  assertHarness(harness);
  const beforeState = BUSINESS_OPERATIONS_GATE_STATE;
  const beforeShim = BUSINESS_OPERATIONS_GATE;
  const opts: AuthorizeCoreOptions = {
    effectiveGateClosed: false,
    source: "fixture_harness",
  };
  const result = authorizeCore(req, opts);
  if (
    BUSINESS_OPERATIONS_GATE_STATE !== beforeState ||
    BUSINESS_OPERATIONS_GATE !== beforeShim
  ) {
    throw new Error("fixture_open_mutated_production_gate_state");
  }
  if (BUSINESS_OPERATIONS_GATE_STATE !== "CLOSED" || BUSINESS_OPERATIONS_GATE !== true) {
    throw new Error("production_gate_must_remain_closed_after_fixture");
  }
  return result;
}

/** Prove forged harness objects are rejected. */
export function tryAuthorizeWithForgedHarness(req: AuthorizeRequest): {
  rejected: boolean;
  reason: string;
} {
  try {
    authorizeWithSimulatedBogOpen(req, {
      brand: "rick.bog.fixtureHarness.v1",
    } as BogFixtureHarness);
    return { rejected: false, reason: "unexpected_accept" };
  } catch (e) {
    return {
      rejected: true,
      reason: e instanceof Error ? e.message : String(e),
    };
  }
}
