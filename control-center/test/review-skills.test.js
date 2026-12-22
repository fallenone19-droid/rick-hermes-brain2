/** The review-skills loader (lib/review-skills.js): triggers only on a security-review ask, and can be turned off. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { looksLikeReview, reviewSkillsBlock } from "../lib/review-skills.js";

describe("review-skills", () => {
  it("triggers on security-review wording", () => {
    assert.ok(looksLikeReview("check this folder for anything malicious"));
    assert.ok(looksLikeReview("is this code safe? look for a backdoor"));
    assert.ok(!looksLikeReview("build me a tip calculator"));
  });
  it("includes the scan-first instruction when triggered", () => {
    const block = reviewSkillsBlock("review this for malware");
    assert.match(block, /scan_code/);
    assert.match(block, /fix the SINK/i);
  });
  it("returns nothing for an unrelated message or when switched off", () => {
    assert.equal(reviewSkillsBlock("what time is it"), "");
    assert.equal(reviewSkillsBlock("review for malware", { env: { REVIEW_SKILLS: "0" } }), "");
  });
});
