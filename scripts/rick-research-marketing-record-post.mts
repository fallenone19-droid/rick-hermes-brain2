#!/usr/bin/env npx tsx
/**
 * Record one post/listing metric line for the marketing scorecard.
 * roadmap_item=michael-rick-research-marketing-excellence-b9cbcf
 */
import path from "node:path";
import { ROADMAP_ITEM, type MarketingPlatform } from "../src/lib/rick-research-marketing-excellence/contracts.ts";
import { appendPostMetric } from "../src/lib/rick-research-marketing-excellence/post-metrics.ts";

function argOne(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function hermesHome(): string {
  if (process.env.HERMES_HOME) return process.env.HERMES_HOME;
  const local = process.env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(local, "hermes");
}

async function main() {
  const postId = argOne("--post-id");
  const platform = (argOne("--platform") || "youtube") as MarketingPlatform;
  const title = argOne("--title") || postId;
  const views = argOne("--views");
  const lesson = argOne("--lesson") || "";
  if (!postId) {
    console.error("FAIL: --post-id required");
    process.exit(1);
  }
  const home = hermesHome();
  appendPostMetric(home, {
    recordedAt: new Date().toISOString(),
    postId,
    platform,
    nicheId: argOne("--niche-id") || "general",
    title: title!,
    views: views != null ? Number(views) : null,
    clicks: null,
    sales: null,
    conversionRate: null,
    notes: argOne("--notes") || "",
    lesson,
  });
  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log("OK: post metric appended");
}

main().catch((e) => {
  console.error("FAIL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
