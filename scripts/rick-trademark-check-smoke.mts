/**
 * Smoke: trademark check CLI + library (temp proof dir).
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { runListingTrademarkCheck } from "../src/lib/rick-trademark-check/screen.ts";

const dir = mkdtempSync(path.join(tmpdir(), "tm-smoke-"));

const blocked = runListingTrademarkCheck({ title: "Disney weekly planner" });
if (blocked.status !== "BLOCKED") {
  console.error("FAIL: expected BLOCKED for Disney", blocked);
  process.exit(1);
}

const pass = runListingTrademarkCheck({
  title: "Neutral geometric wall art pack",
  keywords: ["printable", "minimalist"],
  niche: "home office decor",
});
if (pass.status !== "PASS") {
  console.error("FAIL: expected PASS", pass);
  process.exit(1);
}

const cli = execFileSync(
  process.execPath,
  [
    "node_modules/tsx/dist/cli.mjs",
    "scripts/rick-trademark-check.mts",
    "--title",
    "Undated ADHD planner PDF",
    "--proof-dir",
    dir,
  ],
  { encoding: "utf8", cwd: process.cwd() },
);
if (!/OK: trademark screen PASS/.test(cli)) {
  console.error("FAIL: CLI output", cli);
  process.exit(1);
}
const proof = JSON.parse(
  readFileSync(path.join(dir, "trademark-check.json"), "utf8"),
);
if (proof.status !== "PASS") {
  console.error("FAIL: proof json", proof);
  process.exit(1);
}

console.log("ok trademark-check smoke");
