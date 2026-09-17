/**
 * Test-only tenancy helpers — MUST NOT be imported by production C1 barrels.
 * Import path: `rick-tenant-isolation-enforcement/testing`
 */
import type { ContextConstructionInput, ContextValidationResult } from "../types";
import {
  getTenancyModeAuthority,
  setTenancyModeForTests,
  resetTenancyModeForTests,
  resolveTenancyMode,
} from "../tenancy-mode";
import {
  createMultiTenantFixtureContextForTests,
  replaceWithMultiTenantFixtureContextForTests,
  clearSeenContextIdsForTests,
  contextCreationGrantsActionAuthority,
  contextCreationOpensBog,
  contextCreationAuthorizesDecisionD,
} from "../trusted-context";

export {
  getTenancyModeAuthority,
  setTenancyModeForTests,
  resetTenancyModeForTests,
  clearSeenContextIdsForTests,
};

/**
 * Construct a MULTI_TENANT_ENFORCEMENT fixture context without enabling
 * process-global MT mode and without exposing a production force flag.
 */
export function createFixtureMultiTenantContext(
  input: ContextConstructionInput,
): ContextValidationResult {
  return createMultiTenantFixtureContextForTests({
    ...input,
    allowOnlyFixtures: true,
  });
}

export function replaceFixtureMultiTenantContext(
  prior: Parameters<typeof replaceWithMultiTenantFixtureContextForTests>[0],
  nextInput: ContextConstructionInput,
): ContextValidationResult {
  return replaceWithMultiTenantFixtureContextForTests(prior, {
    ...nextInput,
    allowOnlyFixtures: true,
  });
}

/** Test helper never grants action authority / BOG / Decision D. */
export function testHelperGrantsActionAuthority(): false {
  return contextCreationGrantsActionAuthority();
}

export function testHelperOpensBog(): false {
  return contextCreationOpensBog();
}

export function testHelperAuthorizesDecisionD(): false {
  return contextCreationAuthorizesDecisionD();
}

export function testHelperEnablesProcessMultiTenantMode(): boolean {
  // Calling createFixtureMultiTenantContext must leave process mode unchanged.
  const before = resolveTenancyMode();
  return before === "MULTI_TENANT_ENFORCEMENT";
}
