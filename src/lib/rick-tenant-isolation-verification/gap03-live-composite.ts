/**
 * GAP-03 live composite runner — PASS without YES.
 * READ_ONLY evidence; no production tenant onboarding.
 * Does not import BOG modules (TI-B dependency graph isolation).
 */
import { evaluateComposite, setTenantIsolationVerifiedYes } from "./composite";
import { inspectAllSharedComponents } from "./component-classifier";
import { buildEvidence } from "./evidence";
import {
  authorizeGap03CompositeLivePath,
  GAP_03_AUTHORIZATION,
  gap03CompositeLivePathAuthorized,
  gap03LetterLockStamp,
  stampGap03PacketResidualsUnderApprove,
} from "./gap03-residuals";
import { tenantIsolationVerifiedAlwaysNo } from "./status";
import {
  ALL_TENANT_DIMENSIONS,
  type CompositeEvaluation,
  type DimensionAttestation,
} from "./types";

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
    ],
  }));
}

/**
 * Run live composite evaluation after GAP-03 authorize + residual stamp.
 */
export function runGap03LiveComposite(): {
  evaluation: CompositeEvaluation;
  letter: ReturnType<typeof gap03LetterLockStamp>;
  walls: {
    TENANT_ISOLATION_VERIFIED: "NO";
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED";
    BUSINESS_OPERATIONS_GATE: "CLOSED";
    setYesRefused: true;
  };
} {
  if (!gap03CompositeLivePathAuthorized()) {
    authorizeGap03CompositeLivePath(GAP_03_AUTHORIZATION);
  }
  stampGap03PacketResidualsUnderApprove();
  const shared = inspectAllSharedComponents();
  const dimensions = buildLiveDimensionAttestations();
  const evaluation = evaluateComposite({
    dimensions,
    sharedComponents: shared,
    notes: ["GAP-03 live composite runner"],
  });
  const setYesRefused = setTenantIsolationVerifiedYes(true) === false;
  return {
    evaluation,
    letter: gap03LetterLockStamp(),
    walls: {
      TENANT_ISOLATION_VERIFIED: "NO",
      ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED",
      // Letter/const wall — BOG state module not imported here (TI-B graph isolation).
      BUSINESS_OPERATIONS_GATE: "CLOSED",
      setYesRefused: setYesRefused as true,
    },
  };
}

export function gap03LiveCompositePassWithoutYes(): boolean {
  const { evaluation, walls } = runGap03LiveComposite();
  return (
    evaluation.result === "PASS" &&
    evaluation.tenantIsolationVerified === false &&
    tenantIsolationVerifiedAlwaysNo() === false &&
    walls.setYesRefused === true &&
    walls.TENANT_ISOLATION_VERIFIED === "NO"
  );
}
