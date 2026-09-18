/**
 * Recovery plan — planning is NEVER execution authority.
 * Plans do not authorize live restore, credential mutation, or production overwrite.
 */
import { createHash } from "node:crypto";
import type {
  FixtureLabel,
  RecoveryPlan,
  RecoverySource,
  RecoveryTarget,
} from "./types";
import { STAGE_ID } from "./types";

export function buildRecoveryPlan(opts: {
  recoveryId: string;
  source: RecoverySource;
  target: RecoveryTarget;
  fixtureLabels?: FixtureLabel[];
}): RecoveryPlan {
  const createdAt = new Date().toISOString();
  const planId =
    "rplan_" +
    createHash("sha256")
      .update(opts.recoveryId + opts.source.sourceHash + opts.target.path + createdAt)
      .digest("hex")
      .slice(0, 12);

  return {
    planId,
    recoveryId: opts.recoveryId,
    source: opts.source,
    target: opts.target,
    authority: "PLAN_ONLY",
    grantsExecution: false,
    grantsLiveRestore: false,
    createdAt,
    fixtureLabels: opts.fixtureLabels,
  };
}

/** Structural wall: a plan never equals execution authority. */
export function planEqualsExecutionAuthority(_plan?: RecoveryPlan): false {
  void _plan;
  return false;
}

export function planGrantsLiveRestore(_plan?: RecoveryPlan): false {
  void _plan;
  return false;
}

export function planGrantsProductionOverwrite(_plan?: RecoveryPlan): false {
  void _plan;
  return false;
}

export function planGrantsCredentialRestore(_plan?: RecoveryPlan): false {
  void _plan;
  return false;
}

export function planStageId(): typeof STAGE_ID {
  return STAGE_ID;
}
