/**
 * Stage 6 readiness gates — PUBLISHING PREP != PUBLISHING.
 * READY_FOR_RETAILER_UPLOAD requires clean verification; never live upload.
 */
import type {
  ManuscriptInput,
  PublishingIssue,
  PublishingPackage,
  PublishingReadiness,
} from "./stage6-contracts";

export function evaluatePublishingReadiness(opts: {
  input: ManuscriptInput;
  issues: PublishingIssue[];
  verification: PublishingPackage["verificationSummary"];
  metadataComplete: boolean;
}): {
  readiness: PublishingReadiness;
  blocking: PublishingIssue[];
} {
  const open = opts.issues.filter((i) => i.status === "OPEN");
  const blocking = open.filter(
    (i) => i.blocking || i.severity === "HIGH" || i.severity === "CRITICAL",
  );
  const v = opts.verification;

  if (
    !v.manuscriptComplete ||
    !v.frontMatterOk ||
    !v.chapterOrderOk ||
    !v.tocOk ||
    !v.metadataComplete ||
    !v.hashesValid ||
    !opts.metadataComplete
  ) {
    return {
      readiness: blocking.length ? "NEEDS_REPAIR" : "NOT_READY",
      blocking,
    };
  }

  if (!v.continuityOk || !v.highStakesOk || blocking.length > 0) {
    return { readiness: "NEEDS_REPAIR", blocking };
  }

  // Prep may reach READY_FOR_RETAILER_UPLOAD only when fully clean —
  // still does NOT authorize live upload (safety flags remain DISABLED).
  if (v.styleSweepDone && v.typoSweepDone && open.length === 0) {
    return { readiness: "READY_FOR_RETAILER_UPLOAD", blocking: [] };
  }

  return { readiness: "READY_FOR_HUMAN_REVIEW", blocking: [] };
}

export function assertNoLivePublishing(action: string): void {
  const forbidden =
    /kdp_upload|kdp_publish|live_upload|retailer_upload|publish_live|create_listing|accept_terms|ad_spend/i;
  if (forbidden.test(action)) {
    throw new Error(
      `Stage 6 forbidden live action blocked: ${action}. PUBLISHING PREP != PUBLISHING. KDP/retailer writes DISABLED.`,
    );
  }
}
