/**
 * Run Etsy digital + printable draft pipeline (3 drafts → one gate batch).
 */
import { randomBytes } from "node:crypto";
import {
  DEFAULT_ETSY_DRAFT_SPECS,
  ETSY_DRAFT_COUNT,
  ETSY_GATE_PIPELINE_SCHEMA,
  ETSY_SAFETY,
  ROADMAP_ITEM,
  type DefaultEtsyDraftSpec,
  type EtsyDigitalDraft,
  type EtsyGatePipelineRun,
} from "./contracts";
import { buildEtsyDraftReviewBatch, newEtsyGateId } from "./batch-gate";
import { appendOwnedAudienceToDescriptionOutline } from "../rick-income-owned-audience/cta";
import { buildProductFilesForSpec } from "./product-files";
import {
  writeBatchApprovalGuide,
  writeDraftPackage,
  writePipelineRun,
} from "./persistence";

export type RunEtsyGatePipelineOpts = {
  outputRoot: string;
  taskId?: string | null;
  draftCount?: number;
  specs?: readonly DefaultEtsyDraftSpec[];
  now?: Date;
};

function newRunId(): string {
  return `egp_${randomBytes(10).toString("hex")}`;
}

function newDraftId(nicheKey: string): string {
  return `egd_${nicheKey}_${randomBytes(6).toString("hex")}`;
}

function defaultMockups(spec: DefaultEtsyDraftSpec): EtsyDigitalDraft["mockups"] {
  const digital = spec.format === "digital_download";
  return {
    shots: digital
      ? [
          "Laptop screen showing spreadsheet tabs",
          "Close-up of formula row",
          "Phone mock of README instructions",
          "Bundle file icon (ZIP) preview",
        ]
      : [
          "Printed page on desk with pen",
          "Close-up of checklist table",
          "Kitchen counter lifestyle (printable context)",
          "Thumbnail grid of pages",
        ],
    notes: [
      "Fixture mockup plan only — no Etsy upload",
      "Real photos preferred before live listing",
    ],
  };
}

export function buildSingleEtsyDraft(opts: {
  spec: DefaultEtsyDraftSpec;
  now?: Date;
}): { draft: EtsyDigitalDraft; files: { relPath: string; content: string }[] } {
  const draftId = newDraftId(opts.spec.nicheKey);
  const gateId = newEtsyGateId();
  const builtFiles = buildProductFilesForSpec(opts.spec);
  const descriptionOutline = appendOwnedAudienceToDescriptionOutline(
    opts.spec.listing.descriptionOutline,
    { productKind: "etsy_gate", productId: opts.spec.nicheKey },
  );
  const draft: EtsyDigitalDraft = {
    schemaVersion: 1,
    draftId,
    nicheKey: opts.spec.nicheKey,
    format: opts.spec.format,
    title: opts.spec.title,
    subtitle: opts.spec.subtitle ?? null,
    listing: {
      ...opts.spec.listing,
      format: opts.spec.format,
      descriptionOutline,
    },
    productFiles: builtFiles.map((b) => b.file),
    mockups: defaultMockups(opts.spec),
    safety: ETSY_SAFETY,
    gateId,
    humanReviewStatus: "PENDING",
    createdAt: (opts.now || new Date()).toISOString(),
  };
  return {
    draft,
    files: builtFiles.map((b) => ({ relPath: b.relPath, content: b.content })),
  };
}

export function runEtsyGatePipeline(opts: RunEtsyGatePipelineOpts): EtsyGatePipelineRun {
  const now = opts.now || new Date();
  const runId = newRunId();
  const draftCount = opts.draftCount ?? ETSY_DRAFT_COUNT;
  const specs = opts.specs ?? DEFAULT_ETSY_DRAFT_SPECS;
  if (draftCount !== ETSY_DRAFT_COUNT) {
    throw new Error("Etsy income gate worker requires exactly 3 drafts per batch.");
  }
  const slice = specs.slice(0, draftCount);
  if (slice.length < draftCount) {
    throw new Error("Not enough draft specs for 3 drafts.");
  }

  const drafts: EtsyDigitalDraft[] = [];
  for (const spec of slice) {
    const built = buildSingleEtsyDraft({ spec, now });
    drafts.push(built.draft);
    writeDraftPackage(opts.outputRoot, built.draft, built.files);
  }

  const { batch, stubs } = buildEtsyDraftReviewBatch({
    runId,
    drafts,
    now,
  });

  const run: EtsyGatePipelineRun = {
    schemaVersion: 1,
    kind: ETSY_GATE_PIPELINE_SCHEMA,
    runId,
    roadmapItem: ROADMAP_ITEM,
    taskId: opts.taskId ?? null,
    draftCount,
    drafts,
    batchId: batch.batch_id,
    batchMemberGateIds: batch.member_gate_ids,
    outputRootRel: opts.outputRoot,
    safety: ETSY_SAFETY,
    publishAttempted: false,
    createdAt: now.toISOString(),
  };

  writePipelineRun(opts.outputRoot, run, { batch, gateStubs: stubs });
  writeBatchApprovalGuide(opts.outputRoot, {
    batchId: batch.batch_id,
    stubs: stubs.map((s) => ({
      gate_id: s.gate_id,
      title: s.title,
      draft_id: s.draft_id,
    })),
  });
  return run;
}
