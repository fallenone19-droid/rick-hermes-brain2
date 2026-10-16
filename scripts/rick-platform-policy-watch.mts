#!/usr/bin/env npx tsx
/**
 * Scheduled platform policy watch — refreshes bundled catalog state and optional skill note.
 * roadmap_item=michael-rick-platform-policy-watch-054eb7
 *
 * Live official page probes: ships switched OFF by default (use --mode live).
 *
 * Usage:
 *   npx tsx scripts/rick-platform-policy-watch.mts
 *   npx tsx scripts/rick-platform-policy-watch.mts --write-skill-note
 *   npx tsx scripts/rick-platform-policy-watch.mts --mode live --write-skill-note
 */
import { ROADMAP_ITEM } from "../src/lib/rick-platform-policy/contracts.ts";
import { runPlatformPolicyWatch } from "../src/lib/rick-platform-policy/watch.ts";

function argOne(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

async function main() {
  const mode = argOne("--mode") === "live" ? "live" : "fixture";
  const report = await runPlatformPolicyWatch({
    mode,
    writeSkillNote: hasFlag("--write-skill-note"),
    statePath: argOne("--state-path") ?? undefined,
    skillNotePath: argOne("--skill-note-path") ?? undefined,
  });

  console.log(`roadmap_item=${ROADMAP_ITEM}`);
  console.log(`mode=${report.mode}`);
  console.log(`catalog=${report.catalogId}`);
  console.log(`rules_total=${report.rulesTotal}`);
  console.log(`stale_count=${report.staleCount}`);
  console.log(`skill_note_written=${report.skillNoteWritten}`);
  if (report.statePath) console.log(`state_path=${report.statePath}`);
  if (report.staleRuleIds.length) {
    console.log(`stale_rules=${report.staleRuleIds.join(",")}`);
  }
  console.log(report.note);

  if (report.staleCount > 0) {
    console.log("WARN: STALE rules present — schedule human/browser re-check");
  }
  console.log("OK: platform policy watch complete");
}

main().catch((e) => {
  console.error("FAIL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
