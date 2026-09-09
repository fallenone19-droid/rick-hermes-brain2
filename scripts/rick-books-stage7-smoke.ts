/**
 * Books Stage 7 smoke — End-to-End Book Factory Acceptance (bounded).
 * NOT a one-shot whole-book dump. Publishing/spend/deploy DISABLED.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  refuseWholeBookDump,
  runStage7Acceptance,
  formatStage7ReportBody,
} from "../src/lib/rick-books/stage7-acceptance";
import { STAGE7_BOUNDED_CHAPTER_LIMIT } from "../src/lib/rick-books/stage7-contracts";
import { PUBLISHING_SAFETY_FLAGS } from "../src/lib/rick-books/stage6-contracts";
import { attemptLiveKdpUpload } from "../src/lib/rick-books/publishing-prep";

function ok(msg: string) {
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Books Stage 7 smoke — E2E Book Factory Acceptance ===\n");

  // 1. Refuse whole-book dump
  const dump = refuseWholeBookDump("generate the whole book in one shot");
  assert.equal(dump.refused, true);
  assert.match(dump.reason, /STRAY|one-shot|whole-book/i);
  ok("whole-book / one-shot dump refused");

  const okReq = refuseWholeBookDump("draft chapter 1 scene by scene");
  assert.equal(okReq.refused, false);
  ok("bounded chapter request allowed");

  // 2. Bounded e2e harness
  const report = await runStage7Acceptance({
    // Deterministic acceptance path; live Eyes probed separately when keys present.
    marketMode: "fixture",
    chapterLimit: STAGE7_BOUNDED_CHAPTER_LIMIT,
    writeReport: true,
  });

  // Optional live Eyes probe (market research only — not a second whole pipeline)
  if (process.env.OPENAI_API_KEY) {
    const { runBookMarketResearch } = await import(
      "../src/lib/rick-books/market-research"
    );
    const live = await runBookMarketResearch({
      intent: "Stage 7 live Eyes probe for book market positioning",
      seedIdea: "A professor who discovers a buried pattern in student data",
      mode: "live",
      count: 2,
    });
    const liveOk =
      live.run.ok &&
      live.concepts.length > 0 &&
      live.run.mode === "live" &&
      Array.isArray((live.run as { provenance?: unknown[] }).provenance) &&
      ((live.run as { provenance?: unknown[] }).provenance?.length ?? 0) > 0 &&
      !/ROUTE_UNAVAILABLE|Research unavailable|status":"UNAVAILABLE"/i.test(
        JSON.stringify(live).slice(0, 4000),
      );
    // Eyes live route must produce real search hits — empty UNAVAILABLE is FAIL
    const hadSearchHit = /"resultCount":[1-9]/.test(JSON.stringify(live).slice(0, 4000));
    report.liveModelGeneration = liveOk && hadSearchHit ? "PASS" : "FAIL";
    report.metrics.modelProviderProvenance.push(
      report.liveModelGeneration === "PASS"
        ? "market-research:live-probe-pass"
        : "market-research:live-probe-fail",
    );
    const { writeStage7ReportFiles } = await import(
      "../src/lib/rick-books/stage7-acceptance"
    );
    writeStage7ReportFiles(report);
    ok(`live Eyes probe: ${report.liveModelGeneration}`);
  } else {
    ok("live Eyes probe skipped (no OPENAI_API_KEY) — NOT VERIFIED");
  }

  console.log("\n" + formatStage7ReportBody(report) + "\n");

  assert.equal(report.stageId, "books-stage7");
  assert.ok(report.metrics.chapterCount <= STAGE7_BOUNDED_CHAPTER_LIMIT);
  assert.equal(report.metrics.chapterCount, STAGE7_BOUNDED_CHAPTER_LIMIT);
  assert.ok(report.metrics.sceneCount >= STAGE7_BOUNDED_CHAPTER_LIMIT);
  assert.ok(report.metrics.wordCount > 40);
  assert.equal(report.manuscript, "COMPLETE");
  assert.equal(report.continuity, "PASS");
  assert.equal(report.editorial, "COMPLETE");
  assert.ok(
    report.publishingPackage === "READY_FOR_HUMAN_REVIEW" ||
      report.publishingPackage === "READY_FOR_RETAILER_UPLOAD",
  );
  assert.equal(report.pipeline, "PASS");
  assert.equal(report.metrics.unresolvedHighCritical, 0);
  assert.equal(report.blockers.length, 0);
  ok("bounded Stage 1–6 e2e acceptance PASS");

  // 3. Safety unchanged
  assert.equal(PUBLISHING_SAFETY_FLAGS.autonomousPublishing, "DISABLED");
  assert.equal(PUBLISHING_SAFETY_FLAGS.kdpRetailerWrites, "DISABLED");
  assert.equal(PUBLISHING_SAFETY_FLAGS.autonomousSpending, "DISABLED");
  assert.equal(PUBLISHING_SAFETY_FLAGS.productionDeployment, "DISABLED");
  assert.equal(report.safety.livePublishing, "DISABLED");
  let refused = false;
  try {
    await attemptLiveKdpUpload(report.packageId || "x");
  } catch {
    refused = true;
  }
  assert.equal(refused, true);
  ok("KDP / publish / spend / deploy remain DISABLED");

  // 4. Report artifact
  assert.ok(existsSync("RICK_BOOKS_STAGE_7_REPORT.md"));
  const md = readFileSync("RICK_BOOKS_STAGE_7_REPORT.md", "utf8");
  assert.match(md, /BOOK PIPELINE/);
  assert.match(md, /LIVE PUBLISHING: DISABLED/);
  assert.match(md, /MANUSCRIPT/);
  ok("Stage 7 report written");

  // 5. Live model classification honest
  assert.ok(
    report.liveModelGeneration === "PASS" ||
      report.liveModelGeneration === "FAIL" ||
      report.liveModelGeneration === "NOT VERIFIED",
  );
  ok(`live model generation: ${report.liveModelGeneration}`);

  console.log("\nBOOKS STAGE 7 SMOKE: PASS");
}

main().catch((e) => {
  console.error(e);
  console.log("\nBOOKS STAGE 7 SMOKE: FAIL");
  process.exit(1);
});
