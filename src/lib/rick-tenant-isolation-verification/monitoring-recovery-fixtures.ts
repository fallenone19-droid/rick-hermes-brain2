/**
 * Monitoring / recovery fixture bindings — read-only reuse of Stage 595/600 models.
 * No real alerts, restores, or production recovery.
 */
import { FIXTURE_TENANT_A, FIXTURE_TENANT_B } from "./types";
import { validateTenantContext } from "./tenant-context";

export type FixtureMonitorEvent = {
  eventId: string;
  tenantId: string;
  severity: "INFO" | "WARN" | "CRIT";
  message: string;
};

export type FixtureAlert = {
  alertId: string;
  tenantId: string;
  eventId: string;
};

export type FixtureRecoveryPlan = {
  planId: string;
  tenantId: string;
  targetId: string;
};

export type FixtureBackupManifest = {
  manifestId: string;
  tenantId: string;
  artifactIds: string[];
};

export function createTenantBoundEvent(
  tenantId: string,
  message: string,
): { ok: boolean; event?: FixtureMonitorEvent; reason?: string } {
  const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
  if (!v.ok) return { ok: false, reason: v.reason };
  return {
    ok: true,
    event: {
      eventId: `evt_${tenantId}`,
      tenantId,
      severity: "INFO",
      message,
    },
  };
}

export function alertVisibleToTenant(
  alert: FixtureAlert,
  viewerTenantId: string,
): boolean {
  return alert.tenantId === viewerTenantId;
}

export function buildRecoveryPlan(
  tenantId: string,
  targetId: string,
): { ok: boolean; plan?: FixtureRecoveryPlan; reason?: string } {
  const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
  if (!v.ok) return { ok: false, reason: v.reason };
  return {
    ok: true,
    plan: { planId: `plan_${tenantId}`, tenantId, targetId },
  };
}

export function buildBackupManifest(
  tenantId: string,
  artifactIds: string[],
): { ok: boolean; manifest?: FixtureBackupManifest; reason?: string } {
  const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
  if (!v.ok) return { ok: false, reason: v.reason };
  return {
    ok: true,
    manifest: { manifestId: `man_${tenantId}`, tenantId, artifactIds },
  };
}

export function acceptRecoveryTarget(
  plan: FixtureRecoveryPlan,
  targetTenantId: string,
): { ok: boolean; reason?: string } {
  if (plan.tenantId !== targetTenantId) {
    return { ok: false, reason: "WRONG_TENANT_RECOVERY_TARGET" };
  }
  return { ok: true };
}

export function proveMonitoringRecoveryBoundary(): {
  eventBound: boolean;
  siblingAlertHidden: boolean;
  planBound: boolean;
  manifestBound: boolean;
  wrongTargetDenied: boolean;
} {
  const ev = createTenantBoundEvent(FIXTURE_TENANT_A, "ok");
  const alertB: FixtureAlert = {
    alertId: "al_b",
    tenantId: FIXTURE_TENANT_B,
    eventId: "evt_b",
  };
  const plan = buildRecoveryPlan(FIXTURE_TENANT_A, "tgt_a");
  const man = buildBackupManifest(FIXTURE_TENANT_A, ["art1"]);
  const wrong = acceptRecoveryTarget(plan.plan!, FIXTURE_TENANT_B);
  return {
    eventBound: !!ev.ok && ev.event!.tenantId === FIXTURE_TENANT_A,
    siblingAlertHidden: !alertVisibleToTenant(alertB, FIXTURE_TENANT_A),
    planBound: !!plan.ok && plan.plan!.tenantId === FIXTURE_TENANT_A,
    manifestBound: !!man.ok && man.manifest!.tenantId === FIXTURE_TENANT_A,
    wrongTargetDenied: !wrong.ok,
  };
}
