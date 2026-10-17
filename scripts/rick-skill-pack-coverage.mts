/** Which ready tasks have a skill pack, which would wait ("no pack, no job") and which go to Claude. npx tsx scripts/rick-skill-pack-coverage.mts */
import fs from "node:fs";
import { loadPackIndex, packForTask } from "../src/lib/rick-skill-packs/packs";
import { routesToClaude } from "../src/lib/rick-loop-doctor/claude-routing";

const ledgerPath = process.env.RICK_ROADMAP_TASKS_PATH || "/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json";
const index = loadPackIndex(process.cwd());
const tasks = (JSON.parse(fs.readFileSync(ledgerPath, "utf8")) as { tasks: Array<{ roadmap_item: string; title: string; state: string }> }).tasks.filter((t) => t.state === "READY" || t.state === "FAILED_RETRYABLE");
console.log(`Packs in skills/index.json: ${index ? Object.keys(index.types).join(", ") : "NONE"}\n`);
console.log("| Ready task | Goes to | Pack |\n|---|---|---|");
let waits = 0;
for (const t of tasks) {
  const item = t.roadmap_item.replace(/^michael-/, "").replace(/-[0-9a-f]{6}$/, "");
  if (routesToClaude(t)) { console.log(`| ${item} | Claude Code | (loop-fix / security-fix manual) |`); continue; }
  const m = packForTask(t, index);
  if (!m) waits += 1;
  console.log(`| ${item} | Cursor worker | ${m ? `${m.type} (${m.basis})` : "NONE: waits for a pack"} |`);
}
console.log(`\n${waits} of ${tasks.length} ready tasks would wait for a pack if "no pack, no job" were on.`);
