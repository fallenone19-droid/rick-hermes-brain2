/**
 * Smoke: buyer bars library, tests, and CLI.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const dir = mkdtempSync(path.join(tmpdir(), "rick-buyer-bars-smoke-"));
try {
  const tests = spawnSync(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "--test",
      "src/lib/rick-product-quality/bars.test.ts",
    ],
    { encoding: "utf8", cwd: process.cwd() },
  );
  if (tests.status !== 0) {
    console.error(tests.stdout);
    console.error(tests.stderr);
    throw new Error(`bars tests exit ${tests.status}`);
  }

  const factsPath = path.join(dir, "planner-facts.json");
  const facts = {
    type: "etsy_planner",
    title: "Weekly planner",
    qualityGate: "PASS",
    paperSizes: ["US Letter", "A4"],
    fileTypes: ["pdf"],
  };
  writeFileSync(factsPath, JSON.stringify(facts), "utf8");

  const cli = spawnSync(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "scripts/rick-product-buyer-bars.mts",
      "--facts-json",
      factsPath,
    ],
    { encoding: "utf8", cwd: process.cwd() },
  );
  if (cli.status !== 0) {
    console.error(cli.stdout);
    console.error(cli.stderr);
    throw new Error(`CLI exit ${cli.status}`);
  }
  if (!/OK: buyer bar PASS/.test(cli.stdout)) {
    throw new Error("PASS line missing");
  }

  const rubricTests = spawnSync(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "--test",
      "src/lib/rick-supervisor-buyer-review/evaluate.test.ts",
    ],
    { encoding: "utf8", cwd: process.cwd() },
  );
  if (rubricTests.status !== 0) {
    console.error(rubricTests.stdout);
    console.error(rubricTests.stderr);
    throw new Error(`rubric tests exit ${rubricTests.status}`);
  }

  console.log("ok product-buyer-bars smoke");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
