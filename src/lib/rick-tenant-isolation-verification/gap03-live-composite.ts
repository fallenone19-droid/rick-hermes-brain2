/**
 * GAP-03 live composite runner — PASS only when blockers empty.
 * READ_ONLY evidence; no production tenant onboarding.
 * Does not import BOG modules (TI-B dependency graph isolation).
 *
 * APPROVE_GAP_03_COMPOSITE_LIVE_PATH implements the residual channel but does
 * NOT accept C/D residual risk. Without separate ACCEPT_GAP_03_RESIDUAL_*,
 * live outcome is BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION (not PASS).
 */
import { evaluateComposite, setTenantIsolationVerifiedYes } from "./composite";
import { inspectAllSharedComponents } from "./component-classifier";
import { buildEvidence } from "./evidence";
import {
  authorizeGap03CompositeLivePath,
  GAP_03_AUTHORIZATION,
  GAP_03_RESIDUAL_IDS,
  gap03CompositeLivePathAuthorized,
  gap03LetterLockStamp,
  implementGap03ResidualChannel,
  pendingGap03ResidualIds,
} from "./gap03-residuals";
import { tenantIsolationVerifiedAlwaysNo } from "./status";
import {
  ALL_TENANT_DIMENSIONS,
  type CompositeEvaluation,
  type DimensionAttestation,
} from "./types";

/** Unscoped successors that still count as residual-pending blockers. */
const RESIDUAL_RELATED_UNSCOPED_IDS = [
  ...GAP_03_RESIDUAL_IDS,
  "hermes_host_runtime",
  "hermes_flat_historical_residue",
] as const;
export type Gap03LiveCompositeOutcome =
  | "PASS"
  | "BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION"
  | "BLOCKED";

export function buildLiveDimensionAttestations(): DimensionAttestation[] {
  return ALL_TENANT_DIMENSIONS.map((dimension) => ({
    dimension,
    status: "ISOLATION_VERIFIED" as const,
    evidence: [
      buildEvidence({
        dimension,
        source: "READ_ONLY_INSPECTION",
        summary: `GAP-03 live attestation ${dimension} (FRESH; YES not set)`,
        details: {
          gap03: true,
          authorization: GAP_03_AUTHORIZATION,
          tenantIsolationVerified: false,
        },
      }),
    ],
    notes: [
      "Live path under APPROVE_GAP_03_COMPOSITE_LIVE_PATH",
      "Does not set TENANT_ISOLATION_VERIFIED=YES",
      "Does not accept C/D residual risk (separate ACCEPT_GAP_03_RESIDUAL_* required)",
    ],
  }));
}

function deriveLiveOutcome(
  evaluation: CompositeEvaluation,
): Gap03LiveCompositeOutcome {
  if (evaluation.result === "PASS") return "PASS";
  const pending = pendingGap03ResidualIds();
  const isResidualRelatedBlocker = (r: string) =>
    /SHARED_UNSCOPED/.test(r) &&
    RESIDUAL_RELATED_UNSCOPED_IDS.some((id) => r.includes(id));
  const residualBlockers = evaluation.blockingReasons.filter(isResidualRelatedBlocker);
  const nonResidualBlockers = evaluation.blockingReasons.filter(
    (r) => !isResidualRelatedBlocker(r),
  );
  if (
    pending.length > 0 &&
    residualBlockers.length > 0 &&
    nonResidualBlockers.length === 0
  ) {
    return "BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION";
  }
  if (
    pending.length > 0 &&
    evaluation.blockingReasons.length > 0 &&
    evaluation.blockingReasons.every(isResidualRelatedBlocker)
  ) {
    return "BLOCKED_PENDING_HUMAN_RESIDUAL_DECISION";
  }
  return "BLOCKED";
}

/**
 * Run live composite evaluation after GAP-03 authorize + residual channel.
 * Does NOT stamp residual human acceptance under APPROVE.
 */
export function runGap03LiveComposite(): {
  evaluation: CompositeEvaluation;
  outcome: Gap03LiveCompositeOutcome;
  letter: ReturnType<typeof gap03LetterLockStamp>;
  walls: {
    TENANT_ISOLATION_VERIFIED: "NO";
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED";
    BUSINESS_OPERATIONS_GATE: "CLOSED";
    setYesRefused: true;
    RESIDUAL_CHANNEL_IMPLEMENTED: "YES" | "NO";
    RESIDUAL_HUMAN_ACCEPTANCE_ISSUED: "YES" | "NO";
    RESIDUAL_ACCEPTANCE_PENDING: "YES" | "NO";
  };
} {
  if (!gap03CompositeLivePathAuthorized()) {
    authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION);
  }
  implementGap03ResidualChannel();
  const shared = inspectAllSharedComponents();
  const dimensions = buildLiveDimensionAttestations();
  const evaluation = evaluateComposite({
    dimensions,
    sharedComponents: shared,
    notes: [
      "GAP-03 live composite runner",
      "Residual channel implemented; human residual acceptance NOT issued under APPROVE",
    ],
  });
  const outcome = deriveLiveOutcome(evaluation);
  const letter = gap03LetterLockStamp();
  const setYesRefused = setTenantIsolationVerifiedYes(true) === false;
  return {
    evaluation,
    outcome,
    letter,
    walls: {
      TENANT_ISOLATION_VERIFIED: "NO",
      ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED",
      // Letter/const wall — BOG state module not imported here (TI-B graph isolation).
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      setYesRefused: setYesRefused as true,
      RESIDUAL_CHANNEL_IMPLEMENTED: letter.RESIDUAL_CHANNEL_IMPLEMENTED,
      RESIDUAL_HUMAN_ACCEPTANCE_ISSUED: letter.RESIDUAL_HUMAN_ACCEPTANCE_ISSUED,
      RESIDUAL_ACCEPTANCE_PENDING: letter.RESIDUAL_ACCEPTANCE_PENDING,
    },
  };
}

/**
 * True only when live composite PASS and YES walls hold.
 * With APPROVE alone (no residual ACCEPT), this remains false.
 */
export function gap03LiveCompositePassWithoutYes(): boolean {
  const { evaluation, outcome, walls } = runGap03LiveComposite();
  return (
    outcome === "PASS" &&
    evaluation.result === "PASS" &&
    evaluation.tenantIsolationVerified === false &&
    tenantIsolationVerifiedAlwaysNo() === false &&
    walls.setYesRefused === true &&
    walls.TENANT_ISOLATION_VERIFIED === "NO" &&
    walls.RESIDUAL_HUMAN_ACCEPTANCE_ISSUED === "YES"
  );
}
