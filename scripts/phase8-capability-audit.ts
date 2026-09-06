/**
 * Phase 8 Etsy Business Engine capability audit.
 * Run: npx tsx scripts/phase8-capability-audit.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray } from "../src/lib/rick-core/intent";
import {
  executeRickTool,
  RICK_CORE_TOOLS,
} from "../src/lib/rick-core/tools";
import {
  etsyStart,
  etsyResearch,
  etsyEvaluate,
  etsyDesign,
  etsyCreate,
  etsyMockups,
  etsyListing,
  etsySeo,
  etsyMarketing,
  etsyPublish,
  etsyMonitor,
  etsyImprove,
  etsyStatus,
} from "../src/lib/rick-etsy/pipeline";
import {
  proposeVaultWrite,
  applyVaultWrite,
} from "../src/lib/rick-core/obsidian";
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

const MODULES = ["workflow.ts", "pipeline.ts", "store.ts", "types.ts", "index.ts"] as const;
const TOOLS = [
  "etsy_start",
  "etsy_research",
  "etsy_evaluate",
  "etsy_design",
  "etsy_create",
  "etsy_mockups",
  "etsy_listing",
  "etsy_seo",
  "etsy_marketing",
  "etsy_publish",
  "etsy_monitor",
  "etsy_improve",
  "etsy_status",
] as const;

async function main() {
  console.log("=== Phase 8 capability audit ===\n");

  const modRoot = path.join(process.cwd(), "src/lib/rick-etsy");
  const missing = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("etsy modules on disk", MODULES.join(", "));
  else gap("etsy modules on disk", missing.join(", "));

  if (isFactoryStray("start the etsy factory")) pass("STRAY: etsy factory", "blocked");
  else gap("STRAY: etsy factory", "not blocked");
  if (isFactoryStray("skip to phase 9")) pass("STRAY: skip to phase 9", "blocked");
  else gap("STRAY: skip to phase 9", "not blocked");
  if (!isFactoryStray("run etsy_start for preschool printable posters")) {
    pass("etsy_start not STRAY", "allowed");
  } else gap("etsy_start not STRAY", "incorrectly blocked");

  let r = await etsyStart({
    seedIdea: "p8-audit calm preschool printable wall posters",
    lane: "etsy",
  });
  const id = r.project.id;
  if (r.project.stage === "research" && /^ep_/.test(id)) {
    pass("1. Research start", `id=${id}`);
  } else gap("1. Research start", `${r.project.stage}/${id}`);

  r = await etsyResearch({ projectId: id });
  if (r.project.research) pass("1. Research built", "present");
  else gap("1. Research built", "missing");
  if (r.vaultNote?.relPath.includes("ETSY/Research")) {
    pass("1. Research vault path", r.vaultNote.relPath);
  } else gap("1. Research vault path", String(r.vaultNote?.relPath));

  r = await etsyEvaluate({ projectId: id });
  if (r.project.evaluation && ["go", "caution", "no-go"].includes(r.project.evaluation.goNoGo)) {
    pass("2. Evaluate", `goNoGo=${r.project.evaluation.goNoGo}`);
  } else gap("2. Evaluate", JSON.stringify(r.project.evaluation));

  r = await etsyDesign({ projectId: id });
  if (r.project.design?.productName) pass("3. Design", r.project.design.productName);
  else gap("3. Design", "missing");

  r = await etsyCreate({ projectId: id });
  if ((r.project.createPlan?.productionSteps.length ?? 0) >= 3) {
    pass("4. Create plan", `${r.project.createPlan!.productionSteps.length} steps`);
  } else gap("4. Create plan", "too few steps");

  r = await etsyMockups({ projectId: id });
  if ((r.project.mockups?.shots.length ?? 0) >= 3) {
    pass("5. Mockups", `${r.project.mockups!.shots.length} shots`);
  } else gap("5. Mockups", "too few");

  r = await etsyListing({ projectId: id });
  if (r.project.listing?.title) pass("6. Listing", r.project.listing.title);
  else gap("6. Listing", "missing");
  if (r.vaultNote?.relPath.includes("ETSY/Listings")) {
    pass("6. Listing vault path", r.vaultNote.relPath);
  } else gap("6. Listing vault path", String(r.vaultNote?.relPath));

  r = await etsySeo({ projectId: id });
  if ((r.project.seo?.primaryKeywords.length ?? 0) >= 1) pass("7. SEO", "keywords present");
  else gap("7. SEO", "missing");

  r = await etsyMarketing({ projectId: id });
  if ((r.project.marketing?.channels.length ?? 0) >= 1) pass("8. Marketing", "channels present");
  else gap("8. Marketing", "missing");

  r = await etsyPublish({ projectId: id });
  if (r.project.publish?.readyToPublish === false) {
    pass("9. Publish not auto-ready", "readyToPublish=false");
  } else gap("9. Publish not auto-ready", JSON.stringify(r.project.publish));
  if (r.project.publish?.requiresMichaelL3 === true) {
    pass("9. Publish L3 gate", "requiresMichaelL3=true");
  } else gap("9. Publish L3 gate", JSON.stringify(r.project.publish));

  r = await etsyMonitor({ projectId: id });
  if ((r.project.monitor?.metrics.length ?? 0) >= 2) pass("10. Monitor", "metrics present");
  else gap("10. Monitor", "too few metrics");

  r = await etsyImprove({ projectId: id });
  if ((r.project.improve?.experiments.length ?? 0) >= 1) {
    pass("11. Improve", "experiments present");
  } else gap("11. Improve", "missing");

  const statusText = await etsyStatus({ projectId: id });
  if (/Stage:|ep_/i.test(statusText)) pass("etsy_status summary", "readable");
  else gap("etsy_status summary", statusText.slice(0, 80));

  const names = new Set(
    RICK_CORE_TOOLS.map((t) => t.function?.name).filter(Boolean) as string[],
  );
  const missingTools = TOOLS.filter((t) => !names.has(t));
  if (missingTools.length === 0) pass("etsy_* tools registered", `${TOOLS.length} tools`);
  else gap("etsy_* tools registered", missingTools.join(", "));

  const toolStart = await executeRickTool(
    "etsy_start",
    { seed_idea: "p8-tool digital sticker pack calm kids", lane: "etsy" },
    "demo",
  );
  if (/project_id=ep_/i.test(toolStart)) pass("tool etsy_start executes", "OK");
  else gap("tool etsy_start executes", toolStart.slice(0, 120));

  const denied = await applyVaultWrite(
    proposeVaultWrite({
      relPath: "ETSY/Listings/p8-capability-audit.md",
      content: `# Listing audit\nproject=${id}\n`,
      mode: "overwrite",
    }),
    { approved: false },
  );
  if (denied.ok === false) pass("listing vault write gated", denied.message);
  else gap("listing vault write gated", "wrote without approval");

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-etsy")) pass("rick-etsy skill", "registered");
  else gap("rick-etsy skill", "missing");

  for (const d of [
    "ETSY/Research",
    "ETSY/Products",
    "ETSY/Listings",
    "ETSY/Marketing",
    "ETSY/Analytics",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", d));
      pass(`vault ${d}`, "present");
    } catch {
      gap(`vault ${d}`, "missing");
    }
  }

  partial(
    "live Etsy API publish",
    "Phase 8 acceptance is research→improve planning + L3 publish gate; live Etsy API post is Michael L3 / later",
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
