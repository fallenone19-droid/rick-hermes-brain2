/**
 * Batch human-gate plan — three draft reviews, one Discord approve set.
 */
import { randomBytes } from "node:crypto";
import { buildHumanGateBatch } from "@/lib/rick-human-gate-policy/batch";
import type { ActivityBookDraft } from "./contracts";
import { ROADMAP_ITEM } from "./contracts";

export function newActivityGateId(): string {
  return `abg_${randomBytes(12).toString("hex")}`;
}

export type ActivityDraftGateStub = {
  gate_id: string;
  status: "PENDING";
  requested_action: "activity_book_draft_human_review";
  gate_type: "INCOME_KDP_ACTIVITY_DRAFT";
  roadmap_item: string;
  run_id: string;
  title: string;
  draft_id: string;
};

export function gateStubForDraft(
  draft: ActivityBookDraft,
  runId: string,
): ActivityDraftGateStub {
  return {
    gate_id: draft.gateId,
    status: "PENDING",
    requested_action: "activity_book_draft_human_review",
    gate_type: "INCOME_KDP_ACTIVITY_DRAFT",
    roadmap_item: ROADMAP_ITEM,
    run_id: runId,
    title: draft.title,
    draft_id: draft.draftId,
  };
}

export function buildActivityBookDraftReviewBatch(opts: {
  runId: string;
  drafts: ActivityBookDraft[];
  now?: Date;
}) {
  const stubs = opts.drafts.map((d) => gateStubForDraft(d, opts.runId));
  const batch = buildHumanGateBatch({
    policyKind: "UNKNOWN_FAIL_CLOSED",
    gates: stubs,
    status: "READY_TO_POST",
    now: opts.now,
  });
  return { batch, stubs };
}
