import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPARABLES, evaluateBar } from "./bars";
import { evaluateProductBuyerBar } from "./evaluate";
import { BARS_PROVISIONAL_NOTE } from "./contracts";

test("every comparable is a search summary or seller-advice article only (no invented top seller)", () => {
  for (const c of COMPARABLES) {
    assert.ok(["search-result summary", "seller-advice article"].includes(c.evidence));
    assert.ok(c.asOf);
    assert.ok(!/\btop\s+seller\b/i.test(c.specs));
  }
});

test("adult book fails under 100 puzzles and passes at bar", () => {
  const fail = evaluateBar({
    type: "activity_book_adult",
    title: "Sudoku",
    puzzleCount: 50,
    pageCount: 30,
    hasAnswerKey: true,
    hasCover: true,
    qualityGate: "PASS",
  });
  assert.ok(fail.some((g) => g.id === "puzzle_count" && g.hard));

  const pass = evaluateBar({
    type: "activity_book_adult",
    title: "Sudoku",
    puzzleCount: 100,
    pageCount: 30,
    hasAnswerKey: true,
    hasCover: true,
    qualityGate: "PASS",
  });
  assert.equal(pass.filter((g) => g.hard).length, 0);
});

test("kids printable pack requires US Letter and A4", () => {
  const gaps = evaluateBar({
    type: "kids_printable_pack",
    title: "Pack",
    contentPages: 12,
    paperSizes: ["US Letter"],
    hasCover: true,
    qualityGate: "PASS",
  });
  assert.ok(gaps.some((g) => g.id === "paper_sizes" && g.hard));
});

test("etsy planner passes with both paper sizes and PDF", () => {
  const r = evaluateProductBuyerBar({
    type: "etsy_planner",
    title: "Weekly",
    qualityGate: "PASS",
    paperSizes: ["US Letter", "A4"],
    fileTypes: ["pdf"],
    contentPages: 64,
  });
  assert.equal(r.pass, true);
  const thin = evaluateProductBuyerBar({ type: "etsy_planner", title: "Weekly", qualityGate: "PASS", paperSizes: ["US Letter", "A4"], fileTypes: ["pdf"], contentPages: 5 });
  assert.equal(thin.pass, false, "a 5-page planner is not a year planner");
  assert.ok(thin.hardGaps.some((g) => g.id === "content_pages"));
  assert.ok(r.provisionalNote.includes(BARS_PROVISIONAL_NOTE.slice(0, 40)));
});

test("quality gate must be PASS for any type", () => {
  const gaps = evaluateBar({
    type: "etsy_income_log",
    title: "Log",
    pageCount: 10,
    fileTypes: ["pdf"],
    qualityGate: "FAIL",
  });
  assert.ok(gaps.some((g) => g.id === "file_quality_gate" && g.hard));
});
