#!/usr/bin/env npx tsx
/**
 * Append one finished-product cost line to the Hermes ledger.
 * roadmap_item=michael-rick-cost-efficiency-1bed47
 *
 * Usage:
 *   npx tsx scripts/rick-cost-efficiency-record.mts --sync-real --jobs-dir <worker-jobs folder>   (from real records)
 *   npx tsx scripts/rick-cost-efficiency-record.mts --product-id p1 --kind etsy-listing --title "Planner"
 *   HERMES_HOME=/tmp/hermes npx tsx scripts/rick-cost-efficiency-record.mts ...
 */
import { ROADMAP_ITEM } from "../src/lib/rick-cost-efficiency/contracts.ts";
import { appendFinishedProductCost } from "../src/lib/rick-cost-efficiency/ledger.ts";
import { syncLedgerFromRealRecords } from "../src/lib/rick-cost-efficiency/from-records.ts";

function argOne(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function argAll(name: string): string[] {
  const out: string[] = [];
  process.argv.forEach((a, i) => {
    if (a === name && process.argv[i + 1]) out.push(process.argv[i + 1]);
  });
  return out;
}

function flag(name: string): boolean {
  return process.argv.includes(name);
}

function main() {
  const hermes = process.env.HERMES_HOME?.trim() || "";
  if (!hermes) {
    console.error("FAIL: set HERMES_HOME to a writable folder");
    process.exit(1);
  }
  if (flag("--sync-real")) {
    // Fill the ledger from real worker job records and inspection usage (nothing typed in).
    const jobsDir = argOne("--jobs-dir") || process.env.RICK_WORKER_JOBS_DIR || "";
    if (!jobsDir) {
      console.error("FAIL: --sync-real needs --jobs-dir (or RICK_WORKER_JOBS_DIR)");
      process.exit(1);
    }
    console.log(JSON.stringify(syncLedgerFromRealRecords({ hermesHome: hermes, jobsDir })));
    return;
  }
  const productId = argOne("--product-id");
  const kind = argOne("--kind") || "unknown";
  const title = argOne("--title") || productId || "untitled";
  if (!productId) {
    console.error("FAIL: --product-id required");
    process.exit(1);
  }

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
    // Only what the person says is recorded. A flag that is not given stays null ("not recorded"), it is never guessed.
    modelSteps: argAll("--model-step").map((v) => {
      const [step, model, location] = v.split(":");
      return { step, model, location: (location === "local" ? "local" : "cloud") as "local" | "cloud", costTier: null, premiumRequested: null };
    }),
    pipelineId: argOne("--pipeline-id"),
    oneOffScript: flag("--one-off") ? true : flag("--reusable") ? false : null,
    usedFreeTools: argAll("--free-tool").length ? argAll("--free-tool") : null,
    promptCacheReuse: flag("--prompt-cache") ? true : flag("--no-prompt-cache") ? false : null,
    scheduledNightBatch: flag("--night-batch") ? true : flag("--day-run") ? false : null,
    source: "manual",
  });

  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`recorded_at=${line.recordedAt}`);
  console.log(`product_id=${line.productId}`);
  console.log(`model_steps=${line.modelSteps.map((s) => `${s.step}:${s.model}`).join(",") || "none recorded"}`);
  console.log("OK: cost-efficiency ledger append");
}

main();
