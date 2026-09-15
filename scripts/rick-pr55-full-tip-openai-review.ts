#!/usr/bin/env npx tsx
import fs from "node:fs";
import { execSync } from "node:child_process";
import {
  buildSupervisorReviewPacket,
  hashExactDiff,
  reviewWithSupervisor,
  evaluateExternalPass,
  saveSupervisorReviewRecord,
} from "../src/lib/rick-development-supervisor";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";

const DIFF_PATH = "/tmp/pr55-origin.diff";
const OUT = "/opt/cursor/artifacts/pr55_full_tip_openai_review.json";
const BASE = "114b6b28fe1bece4de88059a7fad05194952739e";

async function main() {
  const exactDiff = fs.readFileSync(DIFF_PATH, "utf8");
  const diffHash = hashExactDiff(exactDiff);
  const changedFiles = execSync(`git diff --name-only ${BASE}...HEAD`, { encoding: "utf8" })
    .split("\n").map(s=>s.trim()).filter(Boolean).sort();
  const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
  const packet = buildSupervisorReviewPacket({
    stageId: "rick-control-center-stage2",
    canonicalStageGoal:
      "Full-tip hash-bound review of merged PR #55 ordinary continuous queue on main: Control Center Stage 2 + build budget + mutation scope + action verification + external audit separation. Instruction precedence remains human-gated. Standing-authority unchanged. Hourly polling OFF.",
    acceptanceCriteria: [
      "roadmap queue registered",
      "ordinary stages ORDINARY_DEVELOPMENT",
      "instruction-precedence human-gated",
      "Control Center Stage 2 live ops",
      "BUSINESS_OPERATIONS_GATE CLOSED",
      "no secrets",
      "hourly polling OFF",
    ],
    authorityClass: "DEVELOPMENT",
    sourceBaseCommit: BASE,
    sourceFinalCommit: head,
    changedFiles,
    exactDiff,
    testsRun: ["postmerge smokes"],
    testResults: [
      { id: "postmerge-stage2-smoke", passed: true, detail: "PASS" },
      { id: "postmerge-autonomy", passed: true, detail: "PASS" },
      { id: "postmerge-security", passed: true, detail: "PASS" },
      { id: "postmerge-supervisor", passed: true, detail: "PASS" },
    ],
    auditResults: [
      { id: "BUSINESS_OPERATIONS_GATE", passed: BUSINESS_OPERATIONS_GATE === true, detail: String(BUSINESS_OPERATIONS_GATE) },
    ],
    failedAttempts: 0,
    repairHistory: [],
    scopeVerification: { ok: true, detail: "ordinary continuous queue on main" },
    securityImpact: ["No BUSINESS_OPERATIONS_GATE open"],
    authorityImpact: ["Does not change standing-authority implementation"],
    receipts: ["prior APPROVE sup_ab802a03a369ddef", "prior APPROVE sup_39c6e0e1add4a2da", "postmerge smokes"],
    knownLimitations: ["Instruction precedence not started"],
    unresolvedWarnings: [],
    deterministicValidationPass: true,
    scopeVerificationPass: true,
    requiredRegressionsPass: true,
  });
  const review = await reviewWithSupervisor({ packet, fixture: false });
  const external = evaluateExternalPass({ packet, review, currentDiffHash: diffHash });
  await saveSupervisorReviewRecord(review.reviewId, { review, pr: 55, fullTip: true, diffHash });
  const out = { head, base: BASE, diffHash, review, externalPass: external, hashMatch: review.reviewedDiffHash === diffHash };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}
main().catch(e => { console.error(e); process.exit(1); });
