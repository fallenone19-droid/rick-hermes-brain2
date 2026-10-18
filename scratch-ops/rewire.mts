import fs from "node:fs";
import { loadTaskLedger, saveTaskLedger, refreshDependencyStates } from "../src/lib/rick-worker-orchestrator/task-state";
const APPLY = process.argv.includes("--apply");
const ledger = await loadTaskLedger();
const T = ledger.tasks;
const find = (prefix: string) => T.filter((t) => t.roadmap_item === prefix || t.roadmap_item.startsWith(prefix + "-") || t.roadmap_item.startsWith(prefix));
const one = (prefix: string) => { const f = find(prefix); if (f.length !== 1) throw new Error(`${prefix}: ${f.length} matches`); return f[0]!; };
// item -> the items it TRULY needs (their output). Everything else it used to wait on is cut.
const NEEDS: Record<string, string[]> = {
  "income-kdp-research": [],                       // the pack it waited on exists now (research-note); the real-market-data task is DONE
  "michael-income-coloring-book-pipeline-55465c": [],
  "income-kdp-draft-3": ["income-kdp-research"],
  "income-pod-research": [],
  "income-pod-draft-3": ["income-pod-research"],
  "income-batch-gate-listings": ["income-kdp-draft-3", "income-pod-draft-3"],
  "income-shorts-research": [],
  "income-shorts-draft-3": ["income-shorts-research"],
  "income-shorts-batch-gate": ["income-shorts-draft-3"],
  "income-affiliate-plan": [],
  "income-game-slice": [],
  "income-editor-core": [],
  "income-editor-preview-ui": ["income-editor-core"],
  "income-saas-slice": ["income-saas-niche"],
  "income-mobile-apps": [],
  "income-longform-assemble": ["income-editor-preview-ui"],
  "income-gumroad-draft": [],
  "income-newsletter-draft": [],
  "income-stock-content": [],
  "income-stock-research": [],
  "income-assistant": [],
  "income-discover-avenues": [],
  "income-weekly-report": [],
  "michael-income-clipping-f2abc3": ["income-editor-core"],
  "michael-income-keep-or-drop-6dd09c": ["michael-income-unit-economics-b07755"],
  "michael-runelock-lead-finder-and-email-2d57c5": ["michael-skills-local-business-playbook-b96b13"],
  "michael-runelock-website-assistant-rick-fa7aae": ["michael-skills-local-business-playbook-b96b13"],
  "michael-runelock-quote-drafter-7d728e": ["michael-skills-local-business-playbook-b96b13"],
  "michael-launch-readiness-063324": ["michael-omni-business-setup-before-first-sale-803cdd"],
  "michael-launch-readiness-customer-launch-checkli-3d4": ["michael-launch-readiness-063324"],
  // core items must not wait on a platform item
  // Michael: "later". They must not wait on a platform item, and must not become runnable by a Cursor worker either: they wait on a core safety item.
  "rick-relay-android": ["rick-sec-network"],
  "michael-rick-phone-cloud-relay-0d682c": ["rick-sec-network"],
};
const byId = new Map(T.map((t) => [t.task_id, t]));
const lines: string[] = [];
for (const [item, needs] of Object.entries(NEEDS)) {
  const matches = find(item);
  if (!matches.length) { lines.push(`SKIP ${item}: not in the ledger`); continue; }
  const t = matches[0]!;
  const want = needs.map((n) => one(n).task_id);
  // keep existing dependencies on things that are DONE or on a core item that is not a platform item (they cost nothing and keep history)
  const before = (t.depends_on ?? []).map((d) => byId.get(d)?.roadmap_item ?? d);
  const after = want.map((d) => byId.get(d)!.roadmap_item);
  if (JSON.stringify(before) !== JSON.stringify(after)) lines.push(`${t.roadmap_item.slice(0, 48)}: waits for [${before.map((b) => b.slice(0, 26)).join(", ")}] -> [${after.map((b) => b.slice(0, 26)).join(", ")}]`);
  if (APPLY) t.depends_on = want;
}
console.log(lines.join("\n"));
if (APPLY) {
  await saveTaskLedger(ledger);
  const moved = await refreshDependencyStates();
  console.log(`APPLIED. States refreshed for ${moved.length} task(s).`);
}
