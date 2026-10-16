/**
 * Write draft packages to disk under a run root.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { appendOwnedAudienceCta, assertNoFixtureSignupUrl } from "../rick-income-owned-audience/cta";
import type { ActivityBookDraft, ActivityBookPipelineRun } from "./contracts";

export function writeDraftPackage(
  outputRoot: string,
  draft: ActivityBookDraft,
  files: {
    interiorPdf: Buffer;
    coverPdf: Buffer;
    pageSvgs: { relPath: string; content: string }[];
  },
): void {
  const dir = path.join(outputRoot, "drafts", draft.draftId);
  mkdirSync(path.join(dir, "pages"), { recursive: true });
  for (const p of files.pageSvgs) {
    const parent = path.dirname(path.join(dir, p.relPath));
    mkdirSync(parent, { recursive: true });
    writeFileSync(path.join(dir, p.relPath), p.content, "utf8");
  }
  writeFileSync(path.join(dir, draft.interiorPdfRelPath), files.interiorPdf);
  writeFileSync(path.join(dir, draft.coverPdfRelPath), files.coverPdf);
  writeFileSync(
    path.join(dir, "trademark-check.json"),
    JSON.stringify(draft.trademark, null, 2),
    "utf8",
  );
  writeFileSync(
    path.join(dir, "quality-check.json"),
    JSON.stringify(draft.quality, null, 2),
    "utf8",
  );
  writeFileSync(
    path.join(dir, "kdp-ai-disclosure.json"),
    JSON.stringify(draft.aiDisclosure, null, 2),
    "utf8",
  );
  writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(draft, null, 2), "utf8");
  const kdpSnippet = appendOwnedAudienceCta(
    [
      draft.title,
      draft.subtitle ? draft.subtitle : "",
      "",
      "KDP listing description stub — expand before publish.",
    ]
      .filter(Boolean)
      .join("\n"),
    { productKind: "activity_book", productId: draft.draftId },
  );
  assertNoFixtureSignupUrl(`activity_book:${draft.draftId}`, kdpSnippet);
  writeFileSync(path.join(dir, "kdp-listing-snippet.txt"), kdpSnippet + "\n", "utf8");
}

export function writePipelineRun(
  outputRoot: string,
  run: ActivityBookPipelineRun,
  batchJson: unknown,
): void {
  mkdirSync(outputRoot, { recursive: true });
  writeFileSync(path.join(outputRoot, "run.json"), JSON.stringify(run, null, 2), "utf8");
  writeFileSync(
    path.join(outputRoot, "human-gate-batch.json"),
    JSON.stringify(batchJson, null, 2),
    "utf8",
  );
}
