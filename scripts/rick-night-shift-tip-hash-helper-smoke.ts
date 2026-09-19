#!/usr/bin/env npx tsx
/**
 * NS-P69: Live tip-hash helper for OpenAI hash-binding.
 * Proves hashExactDiffBytes / computeCurrentPrDiffHash / validateHashBindingAgainstTip
 * and HASH_VALIDATE wiring via exactDiff (no .trim()).
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  advancePipeline,
  computeCurrentPrDiffHash,
  createPipelineState,
  hashExactDiffBytes,
  hashesMatchAgainstTip,
  validateHashBindingAgainstTip,
} from "../src/lib/rick-night-shift";
import { hashExactDiff } from "../src/lib/rick-development-supervisor";

let passed = 0;
function ok(msg: string) {
  passed++;
  console.log(`ok  ${msg}`);
}

function main() {
  const raw = "diff --git a/x b/x\n+line\n";
  const withTrailing = raw + "  \n";
  const h1 = hashExactDiffBytes(raw);
  const h2 = hashExactDiffBytes(withTrailing);
  assert.equal(h1.length, 64);
  assert.notEqual(h1, h2, "trailing whitespace must change hash (no trim)");
  assert.equal(h1, hashExactDiff(raw), "parity with supervisor hashExactDiff");
  assert.equal(
    h1,
    createHash("sha256").update(raw, "utf8").digest("hex"),
  );
  ok("hashExactDiffBytes: no trim + supervisor parity");

  const tipInjected = computeCurrentPrDiffHash({ exactDiff: raw });
  assert.equal(tipInjected.ok, true);
  assert.equal(tipInjected.CURRENT_PR_DIFF_HASH, h1);
  assert.equal(tipInjected.exactDiff, raw);
  assert.equal(tipInjected.reason, "computed");
  ok("computeCurrentPrDiffHash(exactDiff) matches hashExactDiffBytes");

  const tipLive = computeCurrentPrDiffHash({ baseRef: "HEAD", cwd: process.cwd() });
  assert.equal(tipLive.ok, true);
  assert.ok(tipLive.CURRENT_PR_DIFF_HASH);
  assert.equal(tipLive.CURRENT_PR_DIFF_HASH!.length, 64);
  // HEAD...HEAD is empty diff
  assert.equal(
    tipLive.CURRENT_PR_DIFF_HASH,
    hashExactDiffBytes(""),
  );
  ok("computeCurrentPrDiffHash(git HEAD...HEAD) empty tip");

  const match = validateHashBindingAgainstTip({
    reviewedDiffHash: h1,
    finalDiffHash: h1,
    openaiDecision: "APPROVE",
    exactDiff: raw,
  });
  assert.equal(match.tip.ok, true);
  assert.equal(match.binding.allowMerge, true);
  assert.equal(match.binding.HASH_MATCH, "PASS");
  ok("validateHashBindingAgainstTip APPROVE + matching tip");

  const mismatch = validateHashBindingAgainstTip({
    reviewedDiffHash: h1,
    finalDiffHash: h1,
    openaiDecision: "APPROVE",
    exactDiff: withTrailing,
  });
  assert.equal(mismatch.binding.allowMerge, false);
  assert.equal(mismatch.binding.reason, "hash_mismatch");
  ok("validateHashBindingAgainstTip rejects tip≠reviewed (no trim)");

  const gate = hashesMatchAgainstTip({
    reviewedDiffHash: h1,
    finalDiffHash: h1,
    openaiDecision: "APPROVE",
    exactDiff: raw,
  });
  assert.equal(gate.ok, true);
  assert.equal(gate.tipOk, true);
  assert.equal(gate.CURRENT_PR_DIFF_HASH, h1);
  ok("hashesMatchAgainstTip ok");

  // Pipeline HASH_VALIDATE via exactDiff
  let pipe = createPipelineState();
  let adv = advancePipeline(pipe); // IMPLEMENT → TEST
  pipe = adv.state;
  adv = advancePipeline(pipe); // TEST → REVIEW
  pipe = adv.state;
  adv = advancePipeline(pipe, {
    decision: "APPROVE",
    reviewedHash: h1,
  }); // REVIEW → HASH_VALIDATE
  pipe = adv.state;
  assert.equal(pipe.step, "HASH_VALIDATE");
  adv = advancePipeline(pipe, { exactDiff: raw });
  assert.equal(adv.ok, true, adv.reason);
  pipe = adv.state;
  assert.equal(pipe.hashes.current, h1);
  assert.equal(pipe.mergeEligible, true);
  ok("advancePipeline HASH_VALIDATE uses exactDiff tip hash");

  pipe = createPipelineState();
  adv = advancePipeline(pipe);
  pipe = adv.state;
  adv = advancePipeline(pipe);
  pipe = adv.state;
  adv = advancePipeline(pipe, { decision: "APPROVE", reviewedHash: h1 });
  pipe = adv.state;
  adv = advancePipeline(pipe, { exactDiff: withTrailing });
  assert.equal(adv.ok, false);
  assert.equal(adv.reason, "hash_mismatch");
  ok("advancePipeline HASH_VALIDATE rejects mismatched exactDiff tip");

  console.log(`\n=== night-shift tip-hash helper smoke PASS (${passed}) ===`);
  console.log("NS_P69_TIP_HASH_HELPER = PASS");
  console.log("HASH_BINDING_NO_TRIM = PASS");
  console.log("PIPELINE_HASH_VALIDATE_EXACT_DIFF = PASS");
  console.log("HOURLY_POLLING = OFF");
  console.log("STAGE_605_STATUS = PARKED_HUMAN");
}

main();
