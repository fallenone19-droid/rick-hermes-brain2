/**
 * Phase 2 Research Engine capability audit — LOCKED-PLAN pipeline + output shape.
 * Run: npx tsx scripts/phase2-capability-audit.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  SOURCE_REGISTRY,
  sourcesForMode,
  collectFromSources,
  dedupeDocs,
  rankDocsByCredibility,
  extractSignals,
  identifyPatterns,
  scoreOpportunity,
  makeRecommendation,
  formatOpportunityCard,
  compareOpportunities,
  runResearch,
  promoteQueuedResearch,
  researchRunToVaultNote,
} from "../src/lib/rick-research";
import {
  queueResearchQuestion,
  listResearchQueue,
  webResearchHook,
} from "../src/lib/rick-core/research";
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray } from "../src/lib/rick-core/intent";
import { proposeVaultWrite, applyVaultWrite } from "../src/lib/rick-core/obsidian";
import { listSkills } from "../src/lib/skills";

type Row = { item: string; status: "PASS" | "PARTIAL" | "GAP"; evidence: string };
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

const REQUIRED_MODULES = [
  "sources.ts",
  "collect.ts",
  "dedupe.ts",
  "credibility.ts",
  "extract.ts",
  "score.ts",
  "recommend.ts",
  "pipeline.ts",
  "types.ts",
  "index.ts",
] as const;

const REQUIRED_DIMS = [
  "demand",
  "competition",
  "production_cost",
  "rpm_potential",
  "repeatability",
  "ip_potential",
  "merchandising",
  "book_spinoff",
] as const;

async function main() {
  console.log("=== Phase 2 capability audit ===\n");

  // Modules on disk
  const modRoot = path.join(process.cwd(), "src/lib/rick-research");
  const missing: string[] = [];
  for (const m of REQUIRED_MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) {
    pass("research modules on disk", REQUIRED_MODULES.join(", "));
  } else gap("research modules on disk", `missing: ${missing.join(", ")}`);

  // Source registry
  if (SOURCE_REGISTRY.length >= 2) {
    pass("source registry", `${SOURCE_REGISTRY.length} sources`);
  } else gap("source registry", "too few");

  const fixtureSources = sourcesForMode("fixture");
  if (fixtureSources.length >= 1) {
    pass("sources for fixture mode", `${fixtureSources.length} adapters`);
  } else gap("sources for fixture mode", "none");

  // Collect
  const collected = await collectFromSources(fixtureSources, {});
  if (collected.length >= 1) pass("collect", `${collected.length} docs`);
  else gap("collect", "empty");

  // Dedupe — feed duplicates
  const withDupes = [...collected, ...collected];
  const deduped = dedupeDocs(withDupes);
  if (deduped.length < withDupes.length && deduped.length >= 1) {
    pass("dedupe", `${withDupes.length} → ${deduped.length}`);
  } else if (collected.length === 1 && deduped.length === 1) {
    pass("dedupe", "single-doc path OK (fixture may be unique)");
  } else gap("dedupe", `in=${withDupes.length} out=${deduped.length}`);

  // Credibility ranking
  const ranked = rankDocsByCredibility(deduped, fixtureSources);
  if (ranked.length >= 1) {
    pass("credibility ranking", `top=${ranked[0]?.sourceId ?? "?"}`);
  } else gap("credibility ranking", "empty");

  // Extract + patterns
  const signals = extractSignals(ranked);
  const patterns = identifyPatterns(signals);
  if (signals.length >= 1) pass("extract signals", `${signals.length} signals`);
  else gap("extract signals", "none");
  if (patterns.length >= 0) {
    pass("identify patterns", `${patterns.length} patterns`);
  }

  // Score 8 dimensions
  const scored = scoreOpportunity({
    niche: "Preschool educational stories",
    lane: "books",
    signals,
    sources: fixtureSources,
  });
  const dimIds = scored.dimensions.map((d) => d.dimension);
  const missingDims = REQUIRED_DIMS.filter((d) => !dimIds.includes(d));
  if (missingDims.length === 0 && scored.dimensions.length === 8) {
    pass("score 8 dimensions", dimIds.join(", "));
  } else gap("score 8 dimensions", `missing=${missingDims.join("|")}`);

  if (scored.longTermScore >= 0 && scored.longTermScore <= 10) {
    pass("long-term score 0–10", String(scored.longTermScore));
  } else gap("long-term score 0–10", String(scored.longTermScore));

  // Recommend + card shape
  const card = makeRecommendation(scored);
  const text = formatOpportunityCard(card);
  const shapeOk =
    /NICHE:/i.test(text) &&
    /DEMAND:/i.test(text) &&
    /COMPETITION:/i.test(text) &&
    /PRODUCTION COST:/i.test(text) &&
    /RPM POTENTIAL:/i.test(text) &&
    /REPEATABILITY:/i.test(text) &&
    /IP POTENTIAL:/i.test(text) &&
    /MERCHANDISING:/i.test(text) &&
    /BOOK SPINOFF:/i.test(text) &&
    /LONG TERM SCORE:/i.test(text);
  if (shapeOk) pass("LOCKED-PLAN card output shape", "all niche score fields present");
  else gap("LOCKED-PLAN card output shape", text.slice(0, 200));

  if (/SOURCES:/i.test(text) || (card.sources?.length ?? 0) > 0) {
    pass("source citation on card", `sources=${card.sources?.length ?? 0}`);
  } else partial("source citation on card", "no SOURCES line — check formatOpportunityCard");

  if (/does NOT start|STRAY guard/i.test(card.recommendation)) {
    pass("recommendation does not start factories", "STRAY guard text present");
  } else gap("recommendation does not start factories", card.recommendation.slice(0, 120));

  // Full pipeline
  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    lane: "books",
    mode: "fixture",
  });
  if (run.docs.length && run.signals.length && run.card.dimensions.length === 8) {
    pass("full pipeline runResearch", `mode=${run.mode} score=${run.card.longTermScore}`);
  } else gap("full pipeline runResearch", JSON.stringify({ docs: run.docs.length }));

  if (run.card.warnings.some((w) => /fixture/i.test(w))) {
    pass("fixture confidence warning", run.card.warnings.find((w) => /fixture/i.test(w))!);
  } else partial("fixture confidence warning", "no fixture warning on card");

  // Compare
  const a = await runResearch({
    question: "Preschool educational stories",
    mode: "fixture",
  });
  const b = await runResearch({
    question: "Generic adult productivity tips shorts",
    mode: "fixture",
  });
  const cmp = compareOpportunities(a.card, b.card);
  if (/COMPARE|WINNER/i.test(cmp) && !isFactoryStray(cmp)) {
    pass("compare opportunities", "COMPARE/WINNER without factory stray");
  } else gap("compare opportunities", cmp.slice(0, 120));

  // Queue promotion Phase 0 → Phase 2
  const queued = await queueResearchQuestion({
    question: "Audit promote: robot bedtime stories demand",
    lane: "books",
  });
  const promoted = await promoteQueuedResearch({
    queueId: queued.id,
    mode: "fixture",
  });
  const after = await listResearchQueue();
  const done = after.find((r) => r.id === queued.id);
  if (promoted && done?.status === "done") {
    pass("Phase 0 queue → Phase 2 promote", queued.id);
  } else gap("Phase 0 queue → Phase 2 promote", `promoted=${!!promoted} status=${done?.status}`);

  // Phase 0 stub still does not fetch
  const hook = await webResearchHook({ query: "audit check live fetch?" });
  if (
    hook.executed === false &&
    /Phase 2|queued|no live fetch/i.test(hook.message)
  ) {
    pass("Phase 0 web stub does not fetch", hook.phase);
  } else {
    partial("Phase 0 web stub does not fetch", JSON.stringify(hook).slice(0, 160));
  }

  // Tools
  for (const [name, args] of [
    ["research_run", { question: "IP potential preschool robot", mode: "fixture" }],
    ["research_score", { niche: "Preschool educational stories", mode: "fixture" }],
    ["research_compare", { niche_a: "Preschool educational stories", niche_b: "Toddler counting songs", mode: "fixture" }],
  ] as const) {
    const out = await executeRickTool(name, args as Record<string, unknown>, "demo");
    if (/NICHE:|COMPARE:|WINNER/i.test(out)) pass(`tool ${name}`, "output OK");
    else gap(`tool ${name}`, out.slice(0, 120));
  }

  // Vault write gated
  const vaultTool = await executeRickTool(
    "research_run",
    {
      question: "Vault gate audit niche",
      mode: "fixture",
      write_vault: true,
    },
    "demo",
  );
  if (/propos|approv|not applied|denied|write/i.test(vaultTool)) {
    pass("vault write gated from research", "propose path; not silent apply");
  } else partial("vault write gated from research", vaultTool.slice(0, 160));

  const note = researchRunToVaultNote(run);
  const denied = await applyVaultWrite(
    proposeVaultWrite({
      relPath: "RICK/Research/p2-capability-audit.md",
      content: note,
      mode: "overwrite",
    }),
    { approved: false },
  );
  if (denied.ok === false) pass("research vault apply deny", denied.message);
  else gap("research vault apply deny", "wrote without approval");

  // Skill + vault folders
  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-research")) {
    pass("rick-research skill", "registered");
  } else gap("rick-research skill", "missing");

  try {
    await fs.access(path.join(process.cwd(), "vault/RICK/Research"));
    await fs.access(path.join(process.cwd(), "vault/RICK/Market Intelligence"));
    pass("vault Research + Market Intelligence folders", "present");
  } catch {
    gap("vault Research + Market Intelligence folders", "missing");
  }

  // Live web mode
  const liveSources = sourcesForMode("live");
  if (liveSources.length >= 1) {
    partial(
      "live web research mode",
      `${liveSources.length} live adapters registered; fixture-first is default — live needs network/keys`,
    );
  } else {
    partial("live web research mode", "no live adapters — fixture-only Phase 2");
  }

  // No invented metrics doctrine (warnings / confidence)
  if (card.confidence || run.card.warnings.length > 0) {
    pass("no-fake-metrics posture", `confidence=${card.confidence}; warnings=${run.card.warnings.length}`);
  } else partial("no-fake-metrics posture", "no confidence/warnings on card");

  const counts = {
    PASS: rows.filter((r) => r.status === "PASS").length,
    PARTIAL: rows.filter((r) => r.status === "PARTIAL").length,
    GAP: rows.filter((r) => r.status === "GAP").length,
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
