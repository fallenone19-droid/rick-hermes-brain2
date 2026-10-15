#!/usr/bin/env npx tsx
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildLocalSiteProposals } from "../src/lib/rick-income-local-sites-proposals/build.ts";

const out = mkdtempSync(path.join(tmpdir(), "local-sites-proposals-smoke-"));
const repoRoot = process.cwd();
const result = buildLocalSiteProposals({ repoRoot, outputDir: out, taskId: "rt_smoke" });
if (result.status !== "OK") {
  console.error("FAIL:", result.error);
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });

execSync(
  "node --import tsx --test src/lib/rick-income-local-sites-proposals/build.test.ts",
  { stdio: "inherit", cwd: repoRoot },
);
console.log("ok income-local-sites-proposals smoke");
