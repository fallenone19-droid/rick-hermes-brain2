/**
 * Phase 14 Learn-from-results capability audit.
 * Run: npm run audit:phase14
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import { executeRickTool, RICK_CORE_TOOLS } from "../src/lib/rick-core/tools";
import { readFoundationGate } from "../src/lib/rick-core/foundation-gate";
import {
  learnRecord,
  learnMeasure,
  learnLesson,
  learnStrategy,
  learnNext,
  learnPolicy,
  learnSyncVault,
  learnStatus,
} from "../src/lib/rick-learn/pipeline";
import { LEARN_DOMAINS, LEARN_POLICIES } from "../src/lib/rick-learn/workflow";
import { listSkills } from "../src/lib/skills";

type Row = {
  item: string;
  status: "PASS" | "PARTIAL" | "GAP";
  evidence: string;
};
const rows: Row[] = [];
function pass(item: string, evidence: string) {
  rows.push({ item, status: "PASS", evidence });
  console.log(`PASS  ${item} — ${evidence}`);
}
function partial(item: string, evidence: string) {
  rows.push({ item, status: "PARTIAL", evidence });
  console.log(`PART  ${item} — ${evidence}`);
}
function gap(item: string, evidence: string) {
  rows.push({ item, status: "GAP", evidence });
  console.log(`GAP   ${item} — ${evidence}`);
}

const MODULES = [
  "workflow.ts",
  "pipeline.ts",
  "store.ts",
  "types.ts",
  "index.ts",
] as const;
const TOOLS = [
  "learn_record",
  "learn_measure",
  "learn_lesson",
  "learn_strategy",
  "learn_next",
  "learn_policy",
  "learn_sync_vault",
  "learn_status",
] as const;

async function main() {
  console.log("=== Phase 14 capability audit ===\n");

  const gate = await readFoundationGate();
  if (gate.accepted) pass("foundation accepted", `by=${gate.acceptedBy ?? "?"}`);
  else gap("foundation accepted", "gate.accepted=false");

  const modRoot = path.join(process.cwd(), "src/lib/rick-learn");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("rick-learn modules on disk", MODULES.join(", "));
  else gap("rick-learn modules on disk", missing.join(", "));

  if (isFactoryStray("start the book factory")) pass("STRAY: book factory", "blocked");
  else gap("STRAY: book factory", "not blocked");
  if (isFactoryStray("skip to phase 15")) {
    pass("STRAY: skip to phase 15", "blocked");
  } else gap("STRAY: skip to phase 15", "not blocked");
  if (!isFactoryStray("run learn_measure after etsy action")) {
    pass("learn_measure not STRAY", "allowed");
  } else gap("learn_measure not STRAY", "incorrectly blocked");
  if (/PHASE 15|Command Center/i.test(strayReply("start the book factory"))) {
    pass("strayReply names Phase 15", "ok");
  } else gap("strayReply names Phase 15", "wrong active phase");

  if (LEARN_DOMAINS.length === 5) {
    pass("1. Domains covered", LEARN_DOMAINS.join(", "));
  } else gap("1. Domains covered", String(LEARN_DOMAINS.length));

  const rec = await learnRecord({
    domain: "youtube",
    action: "post short from long video",
    result: "success watch time up",
    outcome: "success",
    metricsJson: JSON.stringify({ watch_time_delta: 40 }),
  });
  if (rec.record?.inventedMetrics === false) {
    pass("2. Record action+result", rec.record.id);
  } else gap("2. Record action+result", "missing/invented");

  const measure = await learnMeasure({ recordId: rec.record!.id });
  if (measure.measurement?.outcome === "success" && measure.measurement.score === 1) {
    pass("3. Measure from stated metrics", `score=${measure.measurement.score}`);
  } else gap("3. Measure from stated metrics", JSON.stringify(measure.measurement));

  const lesson = await learnLesson({ measurementId: measure.measurement!.id });
  if (lesson.lesson?.lesson) pass("4. Extract lesson", lesson.lesson.lesson.slice(0, 60));
  else gap("4. Extract lesson", "missing");

  const strategy = await learnStrategy({
    domain: "youtube",
    lessonId: lesson.lesson!.id,
  });
  if ((strategy.strategy?.version ?? 0) >= 1) {
    pass("5. Update strategy", `v${strategy.strategy!.version}`);
  } else gap("5. Update strategy", JSON.stringify(strategy.strategy));

  const next = await learnNext({ domain: "youtube" });
  if (next.next?.strategyVersion === strategy.strategy?.version) {
    pass("6. Next action from strategy", next.next.action.slice(0, 60));
  } else gap("6. Next action from strategy", JSON.stringify(next.next));

  const books = await learnRecord({
    domain: "books",
    action: "revise hook",
    result: "partial",
    outcome: "partial",
  });
  if (books.record?.domain === "books") pass("7. Books domain supported", "ok");
  else gap("7. Books domain supported", "fail");

  const policy = await learnPolicy();
  if (/pol_no_invented_metrics|Never invent metrics/i.test(policy.text)) {
    pass("8. Policies forbid invented metrics", "present");
  } else gap("8. Policies forbid invented metrics", policy.text.slice(0, 80));

  const sync = await learnSyncVault();
  if ((sync.vaultNotes?.length ?? 0) >= 3) {
    pass("9. Vault sync proposals", `${sync.vaultNotes!.length} notes`);
  } else gap("9. Vault sync proposals", String(sync.vaultNotes?.length));

  const status = await learnStatus({ detail: true });
  if (
    /Learn from results status/i.test(status.text) &&
    /inventedMetricsForbidden=true/i.test(status.text)
  ) {
    pass("10. learn_status summary", "readable");
  } else gap("10. learn_status summary", status.text.slice(0, 80));

  const toolNames = new Set(
    RICK_CORE_TOOLS.map((t: { function?: { name?: string } }) => t.function?.name ?? ""),
  );
  const missingTools = TOOLS.filter((t) => !toolNames.has(t));
  if (missingTools.length === 0) {
    pass("learn_* tools registered", `${TOOLS.length} tools`);
  } else gap("learn_* tools registered", missingTools.join(", "));

  const toolOut = await executeRickTool(
    "learn_record",
    {
      domain: "apps",
      action: "ship hotfix",
      result: "success crash rate down",
      outcome: "success",
    },
    "demo",
  );
  if (/Learn record|apps/i.test(toolOut)) pass("tool learn_record executes", "OK");
  else gap("tool learn_record executes", toolOut.slice(0, 120));

  const vaultTool = await executeRickTool(
    "learn_sync_vault",
    { write_vault: true },
    "demo",
  );
  if (/vault_proposal=|Await Michael approval/i.test(vaultTool)) {
    pass("sync vault write gated", "proposal only");
  } else gap("sync vault write gated", vaultTool.slice(0, 120));

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-learn" || /learn/i.test(s.name))) {
    pass("rick-learn skill", "registered");
  } else {
    try {
      await fs.access(
        path.join(process.cwd(), ".hermes/skills/rick-learn/SKILL.md"),
      );
      pass("rick-learn skill", "SKILL.md on disk");
    } catch {
      gap("rick-learn skill", "missing");
    }
  }

  for (const dir of [
    "RICK/Learn/Cycles",
    "RICK/Learn/Lessons",
    "RICK/Learn/Strategies",
    "RICK/Learn/Policies",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", dir));
      pass(`vault ${dir}`, "present");
    } catch {
      gap(`vault ${dir}`, "missing");
    }
  }

  if (LEARN_POLICIES.length >= 3) pass("policy catalog", `${LEARN_POLICIES.length}`);
  else gap("policy catalog", String(LEARN_POLICIES.length));

  partial(
    "live overnight unsupervised learning daemon",
    "Phase 14 acceptance is closed learn loop + domain coverage + no invented metrics + shared-vault landing; live overnight unsupervised learning daemon is later",
  );

  const counts = {
    PASS: rows.filter((x) => x.status === "PASS").length,
    PARTIAL: rows.filter((x) => x.status === "PARTIAL").length,
    GAP: rows.filter((x) => x.status === "GAP").length,
  };
  console.log("\n=== Summary ===");
  console.log(JSON.stringify(counts));
  console.log(JSON.stringify(rows, null, 2));
  if (counts.GAP > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
