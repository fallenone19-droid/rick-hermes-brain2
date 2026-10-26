#!/usr/bin/env -S npx tsx
/**
 * Local pre-check, run BEFORE sending a pull request to the Inspector (read-only on your work; the break test uses a throwaway copy).
 *   npx tsx scripts/rick-precheck.mts [--repo .] [--base origin/main] [--lane claude-code|cursor|local] [--item <roadmap item>] [--pr-body <file>] [--skip-tests] [--skip-break] [--json]
 * Run it in a checkout whose HEAD is the pull request. Exit 0 = PASS (warnings allowed), 1 = FAIL, 2 = could not run.
 */
import fs from "node:fs";
import path from "node:path";
import { renderPrecheck, runPrecheck } from "../src/lib/rick-precheck/run";

const argv = process.argv.slice(2);
const arg = (name: string): string | null => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};
const lane = (arg("--lane") ?? "claude-code") as "claude-code" | "cursor" | "local";
if (!["claude-code", "cursor", "local"].includes(lane)) {
  console.log("PRECHECK=ERROR --lane must be claude-code, cursor or local");
  process.exit(2);
}
const bodyFile = arg("--pr-body");
if (!bodyFile && lane !== "claude-code") {
  console.log("PRECHECK=ERROR --pr-body <file> is required for the cursor and local lanes (the Files table check must run)");
  process.exit(2);
}
if (bodyFile && !fs.existsSync(bodyFile)) {
  console.log(`PRECHECK=ERROR PR text file not found: ${bodyFile}`);
  process.exit(2);
}
try {
  const report = runPrecheck({
    repo: path.resolve(arg("--repo") ?? "."),
    base: arg("--base") ?? "origin/main",
    lane,
    item: arg("--item"),
    body: bodyFile ? fs.readFileSync(bodyFile, "utf8") : null,
    skipTests: argv.includes("--skip-tests"),
    skipBreak: argv.includes("--skip-break"),
  });
  console.log(argv.includes("--json") ? JSON.stringify(report, null, 1) : renderPrecheck(report));
  process.exit(report.status === "PASS" ? 0 : 1);
} catch (e) {
  console.log(`PRECHECK=ERROR ${e instanceof Error ? e.message : String(e)}`);
  process.exit(2);
}
