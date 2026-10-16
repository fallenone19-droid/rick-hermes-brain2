#!/usr/bin/env npx tsx
/**
 * Initialize a 10-slot competitor teardown JSON for a niche.
 * roadmap_item=michael-rick-research-marketing-excellence-b9cbcf
 */
import path from "node:path";
import { ROADMAP_ITEM, type MarketingPlatform } from "../src/lib/rick-research-marketing-excellence/contracts.ts";
import {
  buildTeardownScaffold,
  writeTeardownScaffold,
} from "../src/lib/rick-research-marketing-excellence/teardown.ts";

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
  const nicheId = argOne("--niche-id");
  const nicheLabel = argOne("--niche-label") || nicheId;
  const platform = (argOne("--platform") || "etsy") as MarketingPlatform;
  const pickMethod =
    argOne("--pick-method") ||
    "Public ranking/search visible on platform; record date and method in file.";
  if (!nicheId) {
    console.error("FAIL: --niche-id required");
    process.exit(1);
  }
  const home = hermesHome();
  const doc = buildTeardownScaffold({
    nicheId,
    nicheLabel: nicheLabel!,
    platform,
    pickMethod,
  });
  const file = writeTeardownScaffold(home, doc);
  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`teardown=${file}`);
  console.log("OK: empty 10-slot teardown ready for research-method.md §4 fill-in");
}

main().catch((e) => {
  console.error("FAIL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
