/**
 * Batch human-gate plan — three Etsy draft reviews, one Discord approve set.
 * Michael may Approve the batch or Deny any item (per gate_id) before publish.
 */
import { randomBytes } from "node:crypto";
import { buildHumanGateBatch } from "@/lib/rick-human-gate-policy/batch";
import type { EtsyDigitalDraft } from "./contracts";
import { ROADMAP_ITEM } from "./contracts";

export function newEtsyGateId(): string {
  return `ieg_${randomBytes(12).toString("hex")}`;
}

export type EtsyDraftGateStub = {
  gate_id: string;
  status: "PENDING";
  requested_action: "etsy_draft_human_review";
  gate_type: "INCOME_ETSY_DIGITAL_DRAFT";
  roadmap_item: string;
  run_id: string;
  title: string;
  draft_id: string;
  product_format: string;
};

export function gateStubForDraft(
  draft: EtsyDigitalDraft,
  runId: string,
): EtsyDraftGateStub {
  return {
    gate_id: draft.gateId,
    status: "PENDING",
    requested_action: "etsy_draft_human_review",
    gate_type: "INCOME_ETSY_DIGITAL_DRAFT",
    roadmap_item: ROADMAP_ITEM,
    run_id: runId,
    title: draft.title,
    draft_id: draft.draftId,
    product_format: draft.format,
  };
}

export function buildEtsyDraftReviewBatch(opts: {
  runId: string;
  drafts: EtsyDigitalDraft[];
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
