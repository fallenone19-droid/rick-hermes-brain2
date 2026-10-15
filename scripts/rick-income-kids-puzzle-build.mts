import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildKidsPuzzleTemplate } from "../src/lib/rick-income-kids-puzzle-game-template/build.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = buildKidsPuzzleTemplate({ repoRoot });
if (result.status !== "OK") {
  console.error("FAIL:", result.error);
  process.exit(1);
}
console.log("built kids puzzle template ->", result.outputDir);
