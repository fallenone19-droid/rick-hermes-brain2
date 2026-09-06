/**
 * Phase 9 Opportunity Engine capability audit.
 * Run: npx tsx scripts/phase9-capability-audit.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray } from "../src/lib/rick-core/intent";
import {
  executeRickTool,
  RICK_CORE_TOOLS,
} from "../src/lib/rick-core/tools";
import {
  oppStart,
  oppScan,
  oppCollect,
  oppScore,
  oppRank,
  oppChallenge,
  oppExperiment,
  oppDashboard,
  oppTrack,
  oppStatus,
} from "../src/lib/rick-opportunity/pipeline";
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
  "opp_start",
  "opp_scan",
  "opp_collect",
  "opp_score",
  "opp_rank",
  "opp_challenge",
  "opp_experiment",
  "opp_dashboard",
  "opp_track",
  "opp_status",
] as const;

async function main() {
  console.log("=== Phase 9 capability audit ===\n");

  const modRoot = path.join(process.cwd(), "src/lib/rick-opportunity");
  const missing = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("opportunity modules on disk", MODULES.join(", "));
  else gap("opportunity modules on disk", missing.join(", "));

  if (isFactoryStray("start the opportunity factory")) {
    pass("STRAY: opportunity factory", "blocked");
  } else gap("STRAY: opportunity factory", "not blocked");
  if (isFactoryStray("make money online list")) pass("STRAY: MMO list", "blocked");
  else gap("STRAY: MMO list", "not blocked");
  if (isFactoryStray("skip to phase 12")) pass("STRAY: skip to phase 12", "blocked");
  else gap("STRAY: skip to phase 12", "not blocked");
  if (!isFactoryStray("run opp_start for preschool calm content ideas")) {
    pass("opp_start not STRAY", "allowed");
  } else gap("opp_start not STRAY", "incorrectly blocked");

  let r = await oppStart({
    seedQuestion: "p9-audit preschool calm content → etsy + youtube + books",
    lane: "opportunities",
  });
  const id = r.project.id;
  if (r.project.stage === "scan" && /^op_/.test(id)) pass("1. Scan start", `id=${id}`);
  else gap("1. Scan start", `${r.project.stage}/${id}`);

  r = await oppScan({ projectId: id });
  if ((r.project.candidates?.length ?? 0) >= 3) {
    pass("1. Scan candidates", `${r.project.candidates!.length}`);
  } else gap("1. Scan candidates", "too few");

  r = await oppCollect({ projectId: id });
  if ((r.project.evidence?.length ?? 0) >= 2) pass("2. Collect evidence", "present");
  else gap("2. Collect evidence", "too few");
  if (r.vaultNote?.relPath.includes("BUSINESS/Research")) {
    pass("2. Collect vault path", r.vaultNote.relPath);
  } else gap("2. Collect vault path", String(r.vaultNote?.relPath));

  r = await oppScore({ projectId: id });
  if (r.project.scoresByCandidate) pass("3. Score", "scores present");
  else gap("3. Score", "missing");

  r = await oppRank({ projectId: id });
  if ((r.project.ranked?.length ?? 0) >= 3 && r.project.ranked![0].rank === 1) {
    pass("4. Rank", `top=${r.project.ranked![0].id}`);
  } else gap("4. Rank", JSON.stringify(r.project.ranked?.slice(0, 1)));
  if (r.vaultNote?.relPath.includes("BUSINESS/Opportunities")) {
    pass("4. Rank vault path", r.vaultNote.relPath);
  } else gap("4. Rank vault path", String(r.vaultNote?.relPath));

  r = await oppChallenge({ projectId: id });
  if ((r.project.challenge?.killCriteria.length ?? 0) >= 1) {
    pass("5. Challenge / kill criteria", "present");
  } else gap("5. Challenge / kill criteria", "missing");

  r = await oppExperiment({ projectId: id });
  if (r.project.experiment?.requiresMichaelL3 === true) {
    pass("6. Experiment L3 gate", "requiresMichaelL3=true");
  } else gap("6. Experiment L3 gate", JSON.stringify(r.project.experiment));

  r = await oppDashboard({ projectId: id });
  if ((r.project.dashboard?.topIds.length ?? 0) >= 1) {
    pass("7. Dashboard", `topIds=${r.project.dashboard!.topIds.length}`);
  } else gap("7. Dashboard", "missing");
  if (!/revenue \$|made \$/i.test(r.text ?? "")) {
    pass("7. No invented revenue copy", "clean");
  } else gap("7. No invented revenue copy", "invented revenue language found");

  r = await oppTrack({ projectId: id });
  if (r.project.track?.cadence) pass("8. Track", `cadence=${r.project.track.cadence}`);
  else gap("8. Track", "missing");

  const statusText = await oppStatus({ projectId: id });
  if (/Stage:|op_/i.test(statusText)) pass("opp_status summary", "readable");
  else gap("opp_status summary", statusText.slice(0, 80));

  const names = new Set(
    RICK_CORE_TOOLS.map((t) => t.function?.name).filter(Boolean) as string[],
  );
  const missingTools = TOOLS.filter((t) => !names.has(t));
  if (missingTools.length === 0) pass("opp_* tools registered", `${TOOLS.length} tools`);
  else gap("opp_* tools registered", missingTools.join(", "));

  const toolStart = await executeRickTool(
    "opp_start",
    {
      seed_question: "p9-tool calm kids printable + short video wedge",
      lane: "opportunities",
    },
    "demo",
  );
  if (/project_id=op_/i.test(toolStart)) pass("tool opp_start executes", "OK");
  else gap("tool opp_start executes", toolStart.slice(0, 120));

  const denied = await applyVaultWrite(
    proposeVaultWrite({
      relPath: "BUSINESS/Opportunities/p9-capability-audit.md",
      content: `# Opportunity audit\nproject=${id}\n`,
      mode: "overwrite",
    }),
    { approved: false },
  );
  if (denied.ok === false) pass("opportunity vault write gated", denied.message);
  else gap("opportunity vault write gated", "wrote without approval");

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-opportunity")) {
    pass("rick-opportunity skill", "registered");
  } else gap("rick-opportunity skill", "missing");

  for (const d of [
    "BUSINESS/Research",
    "BUSINESS/Opportunities",
    "BUSINESS/Experiments",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", d));
      pass(`vault ${d}`, "present");
    } catch {
      gap(`vault ${d}`, "missing");
    }
  }

  // Phase 12+ / AI-factory dumps must remain blocked
  if (isFactoryStray("skip to phase 12") || isFactoryStray("start the ai lab factory")) {
    pass("Phase 12+ / AI-factory dump still STRAY-blocked", "blocked");
  } else {
    partial(
      "Phase 12+ / AI-factory dump still STRAY-blocked",
      "broaden STRAY coverage if needed",
    );
  }

  partial(
    "live market data feeds",
    "Phase 9 acceptance is scored opportunity workflow + no invented revenue; live feeds are later/Michael gate",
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
