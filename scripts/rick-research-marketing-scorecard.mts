#!/usr/bin/env npx tsx
/**
 * Weekly marketing results scorecard (views/sales lessons).
 * roadmap_item=michael-rick-research-marketing-excellence-b9cbcf
 */
import path from "node:path";
import { ROADMAP_ITEM } from "../src/lib/rick-research-marketing-excellence/contracts.ts";
import {
  buildWeeklyScorecard,
  writeWeeklyScorecard,
} from "../src/lib/rick-research-marketing-excellence/scorecard.ts";

function hermesHome(): string {
  if (process.env.HERMES_HOME) return process.env.HERMES_HOME;
  const local = process.env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local";
  return path.join(local, "hermes");
}

async function main() {
  const home = hermesHome();
  const card = buildWeeklyScorecard({ hermesHome: home });
  const file = writeWeeklyScorecard(home, card);
  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`week=${card.weekId}`);
  console.log(`path=${file}`);
  console.log(`label=${card.label}`);
  console.log("OK: marketing scorecard written");
}

main().catch((e) => {
  console.error("FAIL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
