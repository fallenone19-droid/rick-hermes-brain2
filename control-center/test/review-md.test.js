import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  REVIEW_MD_REL,
  formatClaudeReviewPickup,
  openClaudeTasks,
  parseHandled,
  parseReviewSections,
  readReviewMd,
  sectionStamp,
} from "../lib/review-md.js";

// The REAL shape of Michael's file (trimmed): newest first, `# >>> HH:MM local MM-DD ...` headings, some for the checker only.
const REVIEW = `# >>> 16:26 local 10-16 FOR CLAUDE CODE: checker on the full audit — GO on the fix wave
Checker: 689 landed.
Do this:
1. Confirm the pause.

# >>> 16:11 local 10-16 (checker): note for Michael only
Not for Claude Code.

# >>> 16:02 local 10-16 FOR CLAUDE CODE: checker on the audit — GO, in this order (Michael)
Do this, in order:
1. Pause switch first.

# >>> 15:44 local 10-16 FOR CLAUDE CODE: THE QUALITY & LEARNING PLAN (Michael approved) — TOP PRIORITY
Do this: read the plan.
`;
const REPORT = `# REPORT: something

Handled: 19:25 local 10-15 FOR CLAUDE CODE: Michael-time tracker approved; 15:44 local 10-16 FOR CLAUDE CODE: THE QUALITY & LEARNING PLAN (Michael approved) — TOP PRIORITY; 16:02 local 10-16 FOR CLAUDE CODE: checker on the audit — GO, in this order (Michael)

## Done
`;

test("sections are found by their '# >>>' headings, and only FOR CLAUDE CODE ones count", () => {
  const s = parseReviewSections(REVIEW);
  assert.equal(s.length, 4);
  assert.deepEqual(s.map((x) => x.forClaudeCode), [true, false, true, true]);
  assert.equal(s[0].stamp, "16:26 local 10-16");
  assert.match(s[0].body, /Confirm the pause/);
});

test("the Handled line decides what is done: handled stamps are skipped, the checker-only note is skipped, newest first", () => {
  const handled = parseHandled(REPORT);
  assert.deepEqual([...handled].sort(), ["15:44 local 10-16", "16:02 local 10-16", "19:25 local 10-15"]);
  const open = openClaudeTasks(REVIEW, REPORT);
  assert.deepEqual(open.map((s) => s.stamp), ["16:26 local 10-16"]);
});

test("with nothing on the Handled line every FOR CLAUDE CODE section is open, newest first", () => {
  assert.deepEqual(openClaudeTasks(REVIEW, "# REPORT\n").map((s) => s.stamp), ["16:26 local 10-16", "16:02 local 10-16", "15:44 local 10-16"]);
});

test("a heading with '(who)' and one without give the same stamp", () => {
  assert.equal(sectionStamp("16:11 local 10-16 (checker): x"), "16:11 local 10-16");
  assert.equal(sectionStamp("16:11 local 10-16 FOR CLAUDE CODE: x"), "16:11 local 10-16");
});

test("the pickup reads the real Claude Handoff folder layout and names the next task", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-md-"));
  const handoff = path.join(dir, "02 Current State", "Claude Handoff");
  fs.mkdirSync(handoff, { recursive: true });
  fs.writeFileSync(path.join(handoff, "REVIEW.md"), REVIEW, "utf8");
  fs.writeFileSync(path.join(handoff, "REPORT.md"), REPORT, "utf8");
  const prev = process.env.RICK_VAULT_PATH;
  process.env.RICK_VAULT_PATH = dir;
  try {
    assert.equal(REVIEW_MD_REL, path.join("02 Current State", "Claude Handoff", "REVIEW.md"));
    const info = readReviewMd();
    assert.equal(info.present, true);
    assert.equal(info.parsed.open.length, 1);
    assert.equal(info.parsed.handledCount, 3);
    const block = formatClaudeReviewPickup();
    assert.match(block, /REVIEW_MD_PICKUP: LOADED/);
    assert.match(block, /NEXT_TASK: 16:26 local 10-16 FOR CLAUDE CODE/);
    assert.match(block, /Confirm the pause/);
    assert.match(block, /Handled: line/);
    // once Claude Code adds it to the Handled line, nothing is open
    fs.writeFileSync(path.join(handoff, "REPORT.md"), REPORT.replace("; 15:44", "; 16:26 local 10-16 FOR CLAUDE CODE: x; 15:44"), "utf8");
    assert.match(formatClaudeReviewPickup(), /NEXT_TASK: NONE/);
  } finally {
    if (prev === undefined) delete process.env.RICK_VAULT_PATH;
    else process.env.RICK_VAULT_PATH = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the old made-up format (checkbox lines under ## Open) finds nothing, so it cannot be mistaken for the real queue", () => {
  assert.equal(openClaudeTasks("## Open\n\n- [ ] Review websites.md\n", "").length, 0);
});

// Against the file Michael actually uses, when this PC has it. This is the test the first version lacked.
const realReview = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/Claude Handoff/REVIEW.md";
test("on Michael's real REVIEW.md the parser finds the FOR CLAUDE CODE sections", { skip: !fs.existsSync(realReview) }, () => {
  const sections = parseReviewSections(fs.readFileSync(realReview, "utf8"));
  assert.ok(sections.length >= 5, `found ${sections.length} sections`);
  assert.ok(sections.some((s) => s.forClaudeCode));
});
