import assert from "node:assert/strict";
import { test } from "node:test";
import { buyerBarCheck } from "./pipeline-check";
import { makePdf } from "./test-pdf";

test("the pipeline bar check reads the files: a real book passes, the same book with label-only pages or too few puzzles fails", () => {
  const good = [{ path: "interior.pdf", data: makePdf(130, { answerPage: true }) }, { path: "cover.pdf", data: makePdf(1, { ops: 30 }) }];
  assert.equal(buyerBarCheck(good, "activity_book_kids", { manifestPuzzleCount: 60 }).pass, true);
  const few = buyerBarCheck(good, "activity_book_kids", { manifestPuzzleCount: 12 });
  assert.equal(few.pass, false);
  assert.match(few.detail, /puzzle_count/);
  const labels = buyerBarCheck([{ path: "interior.pdf", data: makePdf(130, { label: true }) }, good[1]], "activity_book_kids", { manifestPuzzleCount: 60 });
  assert.equal(labels.pass, false);
  assert.match(labels.detail, /file_quality_gate/);
});

test("the adult book bar is higher than the kids bar (100 vs 60)", () => {
  const files = [{ path: "interior.pdf", data: makePdf(130, { answerPage: true }) }, { path: "cover.pdf", data: makePdf(1, { ops: 30 }) }];
  assert.equal(buyerBarCheck(files, "activity_book_adult", { manifestPuzzleCount: 60 }).pass, false);
  assert.equal(buyerBarCheck(files, "activity_book_adult", { manifestPuzzleCount: 100 }).pass, true);
});

test("no files at all fails with a plain reason, never a pass", () => {
  const r = buyerBarCheck([], "kids_printable_pack");
  assert.equal(r.pass, false);
});
