/**
 * Smoke: platform policy watch + pre-submit CLI (temp dirs only).
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { runPlatformPolicyPreSubmit } from "../src/lib/rick-platform-policy/check.ts";

const dir = mkdtempSync(path.join(tmpdir(), "pp-smoke-"));

const pass = runPlatformPolicyPreSubmit({
  platform: "etsy",
  title: "Minimalist weekly planner PDF instant download",
  description: "Digital download — print at home. Personal use.",
  aiDisclosurePresent: true,
});
if (pass.status !== "PASS") {
  console.error("FAIL: expected PASS", pass);
  process.exit(1);
}

const blocked = runPlatformPolicyPreSubmit({
  platform: "youtube",
  title: "AI doctor explains your symptoms",
  signals: ["health_ai_persona"],
});
if (blocked.status !== "BLOCKED") {
  console.error("FAIL: expected BLOCKED", blocked);
  process.exit(1);
}

const watchCli = execFileSync(
  process.execPath,
  ["node_modules/tsx/dist/cli.mjs", "scripts/rick-platform-policy-watch.mts"],
  { encoding: "utf8", cwd: process.cwd(), env: { ...process.env, RICK_PLATFORM_POLICY_STATE_DIR: dir } },
);
if (!/OK: platform policy watch complete/.test(watchCli)) {
  console.error("FAIL: watch CLI", watchCli);
  process.exit(1);
}

const checkCli = execFileSync(
  process.execPath,
  [
    "node_modules/tsx/dist/cli.mjs",
    "scripts/rick-platform-policy-check.mts",
    "--platform",
    "etsy",
    "--title",
    "Neutral geometric wall art pack",
    "--proof-dir",
    dir,
  ],
  { encoding: "utf8", cwd: process.cwd() },
);
if (!/OK: platform policy pre-submit PASS/.test(checkCli)) {
  console.error("FAIL: check CLI", checkCli);
  process.exit(1);
}
const proof = JSON.parse(readFileSync(path.join(dir, "platform-policy-check.json"), "utf8"));
if (proof.status !== "PASS") {
  console.error("FAIL: proof json", proof);
  process.exit(1);
}

console.log("RICK_PLATFORM_POLICY_SMOKE=PASS");
