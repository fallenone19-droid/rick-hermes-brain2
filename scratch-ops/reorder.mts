import fs from "node:fs";
import { loadTaskLedger, saveTaskLedger } from "../src/lib/rick-worker-orchestrator/task-state";
const APPLY = process.argv.includes("--apply");
const old: Record<string, string> = JSON.parse(fs.readFileSync(process.argv[2]!, "utf8"));
// Michael's lists, by the OLD ROADMAP.md number (14:31Z). 12, 42 and 43 are NOT moved: see the report (not confirmed done).
const GROUPS: Array<[string, number, number[]]> = [
  ["CORE safety + never-again", 1, [3, 4, 17, 5, 18, 6, 7, 8, 9, 10, 11, 1, 2, 39, 40, 41, 38]],
  ["CORE brain/learning/costs", 100, [44, 19, 20, 21, 22, 23, 13, 24, 14]],
  ["CORE app/product", 200, [50, 51, 52]],
  ["BUSINESS foundation", 1000, [37, 29, 28, 72, 31, 30, 73, 76, 75, 26, 27, 48, 35, 36, 49, 45, 68, 65, 62, 67, 69, 70]],
  ["PLATFORMS", 2000, [32, 33, 15, 16, 53, 54, 55, 56, 57, 58, 64, 66, 34, 25, 46, 47, 59, 60, 61, 63, 71]],
  ["LAST", 3000, [74, 77]],
];
const ledger = await loadTaskLedger();
const seen = new Set<number>();
for (const [label, base, nums] of GROUPS) {
  nums.forEach((n, i) => {
    seen.add(n);
    const item = old[String(n)];
    const t = ledger.tasks.find((x) => x.roadmap_item === item && x.state !== "DONE");
    if (!t) { console.log(`  #${n} ${item}: no open task (skipped)`); return; }
    const p = base + i * 0.5;
    if (APPLY) t.priority = p;
    console.log(`${String(p).padStart(7)} ${label.padEnd(26)} #${String(n).padStart(2)} ${item.slice(0, 52)}`);
  });
}
console.log("not in any list:", Object.keys(old).filter((n) => !seen.has(Number(n))).map((n) => `#${n} ${old[n]}`).join("; "));
if (APPLY) await saveTaskLedger(ledger);
