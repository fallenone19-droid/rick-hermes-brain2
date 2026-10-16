#!/usr/bin/env npx tsx
import { execSync } from "node:child_process";
import path from "node:path";

const repoRoot = process.cwd();
const fixture = path.join(
  repoRoot,
  "rick/income/sales-distribution/fixtures/listing-etsy-sample.json",
);

execSync(
  `node node_modules/tsx/dist/cli.mjs scripts/rick-income-sales-distribution-lint.mts --platform etsy --file "${fixture}"`,
  { stdio: "inherit", cwd: repoRoot },
);

execSync(
  "node --import tsx --test src/lib/rick-sales-distribution/listing-lint.test.ts",
  { stdio: "inherit", cwd: repoRoot },
);

execSync("node --test control-center/test/income-sales-distribution.test.js", {
  stdio: "inherit",
  cwd: repoRoot,
});

console.log("ok income-sales-distribution smoke");
