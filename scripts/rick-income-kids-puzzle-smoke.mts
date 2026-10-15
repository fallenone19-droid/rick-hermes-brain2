import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildKidsPuzzleTemplate } from "../src/lib/rick-income-kids-puzzle-game-template/build.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = mkdtempSync(path.join(tmpdir(), "kids-puzzle-smoke-"));

const result = buildKidsPuzzleTemplate({ repoRoot, outputDir: out });
if (result.status !== "OK") {
  console.error("FAIL:", result.error);
  process.exit(1);
}

const test = spawnSync(
  process.execPath,
  [
    path.join(repoRoot, "node_modules/tsx/dist/cli.mjs"),
    "--test",
    "src/lib/rick-income-kids-puzzle-game-template/build.test.ts",
  ],
  { cwd: repoRoot, stdio: "inherit" },
);
rmSync(out, { recursive: true, force: true });
if (test.status !== 0) process.exit(test.status ?? 1);
console.log("ok income-kids-puzzle-game-template smoke");
