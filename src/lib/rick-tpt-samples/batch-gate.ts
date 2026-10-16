import { randomBytes } from "node:crypto";
import { buildHumanGateBatch } from "@/lib/rick-human-gate-policy/batch";
import type { TptSampleDraft } from "./contracts";
import { ROADMAP_ITEM } from "./contracts";

export function newTptSamplesGateId(): string {
  return `tpg_${randomBytes(12).toString("hex")}`;
}

export type TptSamplesGateStub = {
  gate_id: string;
  status: "PENDING";
  requested_action: "tpt_samples_draft_human_review";
  gate_type: "INCOME_TPT_SAMPLES_DRAFT";
  roadmap_item: string;
  run_id: string;
  title: string;
  draft_id: string;
  product_kind: string;
};

export function gateStubForDraft(
  draft: TptSampleDraft,
  runId: string,
): TptSamplesGateStub {
  return {
    gate_id: draft.gateId,
    status: "PENDING",
    requested_action: "tpt_samples_draft_human_review",
    gate_type: "INCOME_TPT_SAMPLES_DRAFT",
    roadmap_item: ROADMAP_ITEM,
    run_id: runId,
    title: draft.title,
    draft_id: draft.draftId,
    product_kind: draft.productKind,
  };
}

export function buildTptSamplesDraftReviewBatch(opts: {
  runId: string;
  drafts: TptSampleDraft[];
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
