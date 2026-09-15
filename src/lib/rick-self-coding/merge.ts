/**
 * Protected merge gate — delegates to existing merge-policy.
 * Self-coding Stage 2 is autoMergeEligible=false; this must not weaken that.
 */
import { AUTO_MERGE_POLICY_VERSION } from "@/lib/rick-dev-orchestrator/merge-policy";
import { SELF_CODING_SAFETY, type MergeProtectionGate } from "./types";

export function protectedMergeGate(): MergeProtectionGate {
  return {
    autoMergeEligible: false,
    decision: "BLOCKED",
    policyModule: "src/lib/rick-dev-orchestrator/merge-policy.ts",
    weakened: false,
    detail: `Stage 2 autoMergeEligible=false; merge-policy ${AUTO_MERGE_POLICY_VERSION} unchanged; no reviewer bypass`,
  };
}

void SELF_CODING_SAFETY;
