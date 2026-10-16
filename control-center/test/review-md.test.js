import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  parseReviewMd,
  pickFirstOpenTask,
  formatClaudeReviewPickup,
  readReviewMd,
} from "../lib/review-md.js";

const SAMPLE = `# REVIEW

## Open

- [ ] Review websites.md against the skill checklist
- [ ] Fold worker notes into etsy-digital.md

## Done

- [x] First task (2026-10-14)
`;

test("parseReviewMd finds open and done checkbox lines", () => {
  const p = parseReviewMd(SAMPLE);
  assert.equal(p.open.length, 2);
  assert.equal(p.done.length, 1);
  assert.match(p.open[0].text, /websites/);
});

test("pickFirstOpenTask returns the first open item", () => {
  const t = pickFirstOpenTask(parseReviewMd(SAMPLE));
  assert.equal(t.line, 5);
  assert.match(t.text, /websites/);
});

test("formatClaudeReviewPickup loads from RICK_REVIEW_MD_PATH", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-md-"));
  const file = path.join(dir, "REVIEW.md");
  fs.writeFileSync(file, SAMPLE, "utf8");
  const prev = process.env.RICK_REVIEW_MD_PATH;
  process.env.RICK_REVIEW_MD_PATH = file;
  try {
    const block = formatClaudeReviewPickup();
    assert.match(block, /REVIEW_MD_PICKUP: LOADED/);
    assert.match(block, /NEXT_TASK/);
    assert.match(block, /BEGIN EXTERNAL DATA/);
    assert.match(block, /websites\.md/);
    const info = readReviewMd();
    assert.equal(info.parsed.open.length, 2);
  } finally {
    if (prev === undefined) delete process.env.RICK_REVIEW_MD_PATH;
    else process.env.RICK_REVIEW_MD_PATH = prev;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
