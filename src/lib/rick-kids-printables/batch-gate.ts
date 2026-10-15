/**
 * Batch human-gate plan — three draft reviews, one Discord approve set.
 */
import { randomBytes } from "node:crypto";
import { buildHumanGateBatch } from "@/lib/rick-human-gate-policy/batch";
import type { KidsPrintableDraft } from "./contracts";

export function newKidsPrintablesGateId(): string {
  return `kpg_${randomBytes(12).toString("hex")}`;
}

export type KidsPrintablesGateStub = {
  gate_id: string;
  status: "PENDING";
  requested_action: "kids_printables_draft_human_review";
  gate_type: "INCOME_KIDS_PRINTABLES_DRAFT";
  roadmap_item: string;
  run_id: string;
  title: string;
  draft_id: string;
};

export function gateStubForDraft(
  draft: KidsPrintableDraft,
  runId: string,
): KidsPrintablesGateStub {
  return {
    gate_id: draft.gateId,
    status: "PENDING",
    requested_action: "kids_printables_draft_human_review",
    gate_type: "INCOME_KIDS_PRINTABLES_DRAFT",
    roadmap_item: "michael-income-kids-printables-f12412",
    run_id: runId,
    title: draft.title,
    draft_id: draft.draftId,
  };
}

export function buildKidsPrintablesDraftReviewBatch(opts: {
  runId: string;
  drafts: KidsPrintableDraft[];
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
