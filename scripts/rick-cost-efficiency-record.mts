#!/usr/bin/env npx tsx
/**
 * Append one finished-product cost line to the Hermes ledger.
 * roadmap_item=michael-rick-cost-efficiency-1bed47
 *
 * Usage:
 *   npx tsx scripts/rick-cost-efficiency-record.mts --product-id p1 --kind etsy-listing --title "Planner"
 *   HERMES_HOME=/tmp/hermes npx tsx scripts/rick-cost-efficiency-record.mts ...
 */
import { ROADMAP_ITEM } from "../src/lib/rick-cost-efficiency/contracts.ts";
import { appendFinishedProductCost } from "../src/lib/rick-cost-efficiency/ledger.ts";
import { recommendStepModel } from "../src/lib/rick-cost-efficiency/model-step.ts";
import {
  classifyNightBatch,
  classifyPipelineReuse,
  suggestFreeTools,
} from "../src/lib/rick-cost-efficiency/practices.ts";

function argOne(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function main() {
  const hermes = process.env.HERMES_HOME?.trim() || "";
  if (!hermes) {
    console.error("FAIL: set HERMES_HOME to a writable folder");
    process.exit(1);
  }
  const productId = argOne("--product-id");
  const kind = argOne("--kind") || "unknown";
  const title = argOne("--title") || productId || "untitled";
  if (!productId) {
    console.error("FAIL: --product-id required");
    process.exit(1);
  }

  const task = title;
  const night = classifyNightBatch(task);
  const pipe = classifyPipelineReuse({
    pipelineId: argOne("--pipeline-id"),
    task,
  });
  const step = recommendStepModel({ step: "finish", intentKind: "status" });

  const line = appendFinishedProductCost(hermes, {
    productId,
    productKind: kind,
    title,
    units: Number(argOne("--units") || "1"),
    estimatedUsd: argOne("--estimated-usd")
      ? Number(argOne("--estimated-usd"))
      : null,
    breakdown: {
      apiUsd: argOne("--api-usd") ? Number(argOne("--api-usd")) : null,
      platformFeesUsd: argOne("--platform-usd")
        ? Number(argOne("--platform-usd"))
        : null,
      humanMinutes: argOne("--human-minutes")
        ? Number(argOne("--human-minutes"))
        : null,
      notes: argOne("--notes") || "",
    },
    modelSteps: [
      {
        step: "finish",
        model: step.model,
        location: step.location,
        costTier: step.costTier,
        premiumRequested: false,
      },
    ],
    pipelineId: argOne("--pipeline-id"),
    oneOffScript: !pipe.reusable,
    usedFreeTools: suggestFreeTools(task),
    promptCacheReuse: process.argv.includes("--prompt-cache"),
    scheduledNightBatch: night.eligible,
  });

  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`recorded_at=${line.recordedAt}`);
  console.log(`product_id=${line.productId}`);
  console.log(`model=${step.model} location=${step.location}`);
  console.log("OK: cost-efficiency ledger append");
}

main();
