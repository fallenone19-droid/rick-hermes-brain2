import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildLocalSiteDemos } from "../src/lib/rick-income-local-sites-demos/build.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = mkdtempSync(path.join(tmpdir(), "local-sites-demos-smoke-"));

const result = buildLocalSiteDemos({ repoRoot, outputDir: out });
if (result.status !== "OK") {
  console.error("FAIL:", result.error);
  process.exit(1);
}

const test = spawnSync(
  process.execPath,
  [
    path.join(repoRoot, "node_modules/tsx/dist/cli.mjs"),
    "--test",
    "src/lib/rick-income-local-sites-demos/build.test.ts",
  ],
  { cwd: repoRoot, stdio: "inherit" },
);
rmSync(out, { recursive: true, force: true });
if (test.status !== 0) process.exit(test.status ?? 1);
console.log("ok income-local-sites-demos smoke");
