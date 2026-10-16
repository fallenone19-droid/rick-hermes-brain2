#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLocalCsCore } from "../src/lib/rick-income-local-cs-core/build.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = buildLocalCsCore({ repoRoot });
if (result.status !== "OK") {
  console.error("smoke build failed", result.status, result.error);
  process.exit(1);
}

const testRun = spawnSync(
  "node",
  ["--import", "tsx", "--test", "src/lib/rick-income-local-cs-core/build.test.ts"],
  { cwd: repoRoot, stdio: "inherit" },
);
if (testRun.status !== 0) process.exit(testRun.status ?? 1);
console.log("ok income-local-cs-core smoke");
