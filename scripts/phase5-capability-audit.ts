/**
 * Phase 5 Content Repurposing capability audit — LOCKED-PLAN multi-channel package.
 * Run: npx tsx scripts/phase5-capability-audit.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray } from "../src/lib/rick-core/intent";
import {
  executeRickTool,
  RICK_CORE_TOOLS,
} from "../src/lib/rick-core/tools";
import {
  repurposeStart,
  repurposeAnalyze,
  repurposeShorts,
  repurposeTiktok,
  repurposeFacebook,
  repurposeQuotes,
  repurposeBlog,
  repurposeEmail,
  repurposePinterest,
  repurposePackage,
  repurposeCompliance,
  repurposeStatus,
} from "../src/lib/rick-repurpose/pipeline";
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

const MODULES = [
  "ingest.ts",
  "channels.ts",
  "pipeline.ts",
  "store.ts",
  "types.ts",
  "index.ts",
] as const;

const TOOLS = [
  "repurpose_start",
  "repurpose_analyze",
  "repurpose_shorts",
  "repurpose_tiktok",
  "repurpose_facebook",
  "repurpose_quotes",
  "repurpose_blog",
  "repurpose_email",
  "repurpose_pinterest",
  "repurpose_package",
  "repurpose_compliance",
  "repurpose_status",
] as const;

async function main() {
  console.log("=== Phase 5 capability audit ===\n");

  const modRoot = path.join(process.cwd(), "src/lib/rick-repurpose");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("repurpose modules on disk", MODULES.join(", "));
  else gap("repurpose modules on disk", missing.join(", "));

  if (isFactoryStray("start the content repurposing factory")) {
    pass("STRAY: content repurposing factory", "blocked");
  } else gap("STRAY: content repurposing factory", "not blocked");
  if (isFactoryStray("start the etsy factory")) pass("STRAY: etsy factory", "blocked");
  else gap("STRAY: etsy factory", "not blocked");
  if (!isFactoryStray("run repurpose_start for preschool robot episode")) {
    pass("repurpose_start not STRAY", "allowed");
  } else gap("repurpose_start not STRAY", "incorrectly blocked");

  let r = await repurposeStart({
    title: "p5-audit Calm Robot Bedtime",
    summary:
      "A soft preschool robot learns to whisper so toys can sleep — long episode built scene-by-scene.",
    kidsSafe: true,
  });
  const id = r.project.id;
  if (r.project.stage === "ingest") pass("1. Ingest", "stage=ingest");
  else gap("1. Ingest", r.project.stage);

  r = await repurposeAnalyze({ projectId: id });
  if (r.project.analysis && (r.project.analysis.beats?.length ?? 0) >= 3) {
    pass("2. Analyze (hooks/beats/quotes/CTA)", `beats=${r.project.analysis.beats.length}`);
  } else gap("2. Analyze (hooks/beats/quotes/CTA)", "insufficient analysis");

  r = await repurposeShorts({ projectId: id });
  if (r.project.shorts.length >= 3) pass("3. YouTube Shorts cuts", `${r.project.shorts.length} cuts`);
  else gap("3. YouTube Shorts cuts", `n=${r.project.shorts.length}`);
  if (r.project.shorts.every((s) => s.targetSeconds <= 45)) {
    pass("3. Shorts ≤45s", "all ≤45s");
  } else gap("3. Shorts ≤45s", "overlong cut");

  r = await repurposeTiktok({ projectId: id });
  if (r.project.tiktok.length >= 1) pass("4. TikTok cuts", `${r.project.tiktok.length}`);
  else gap("4. TikTok cuts", "none");

  r = await repurposeFacebook({ projectId: id });
  if (r.project.facebook.length >= 1) pass("5. Facebook / community", `${r.project.facebook.length}`);
  else gap("5. Facebook / community", "none");

  r = await repurposeQuotes({ projectId: id });
  if (r.project.quotes.length >= 1) pass("6. Quote cards", `${r.project.quotes.length}`);
  else gap("6. Quote cards", "none");

  r = await repurposeBlog({ projectId: id });
  if (r.project.blog) pass("7. Blog outline", "present");
  else gap("7. Blog outline", "missing");

  r = await repurposeEmail({ projectId: id });
  if (r.project.email) pass("8. Email outline", "present");
  else gap("8. Email outline", "missing");

  r = await repurposePinterest({ projectId: id });
  if (r.project.pinterest.length >= 2) pass("9. Pinterest pins", `${r.project.pinterest.length}`);
  else gap("9. Pinterest pins", `n=${r.project.pinterest.length}`);

  r = await repurposePackage({ projectId: id });
  if (r.project.package) pass("10. Master package", "built");
  else gap("10. Master package", "missing");
  if (r.vaultNote?.relPath.includes("VIDEOS/Repurpose")) {
    pass("10. Package vault path", r.vaultNote.relPath);
  } else gap("10. Package vault path", String(r.vaultNote?.relPath));
  if (r.project.package?.channels.some((c) => /Shorts/i.test(c))) {
    pass("10. Package lists Shorts", "yes");
  } else gap("10. Package lists Shorts", "missing Shorts channel");

  // Source citation across artifacts
  const title = "p5-audit Calm Robot Bedtime";
  const cites =
    JSON.stringify(r.project.shorts).includes("Calm") ||
    JSON.stringify(r.project.package).includes(title) ||
    JSON.stringify(r.project.package).includes("Calm Robot");
  if (cites) pass("source citation on package artifacts", "title/source referenced");
  else partial("source citation on package artifacts", "weak source trace in package JSON");

  r = await repurposeCompliance({ projectId: id });
  if (r.project.compliance && r.project.compliance.readyToPost === false) {
    pass("11. Compliance / publish gate", "readyToPost=false");
  } else if (r.project.compliance) {
    partial("11. Compliance / publish gate", "present; check readyToPost");
  } else gap("11. Compliance / publish gate", "missing");

  const statusText = await repurposeStatus({ projectId: id });
  if (/Stage:|Shorts:|Package:/i.test(statusText) || /rp_/i.test(statusText)) {
    pass("repurpose_status summary", "readable");
  } else gap("repurpose_status summary", statusText.slice(0, 80));

  const names = new Set(
    RICK_CORE_TOOLS.map((t) => t.function?.name).filter(Boolean) as string[],
  );
  const missingTools = TOOLS.filter((t) => !names.has(t));
  if (missingTools.length === 0) pass("repurpose_* tools registered", `${TOOLS.length} tools`);
  else gap("repurpose_* tools registered", missingTools.join(", "));

  const toolStart = await executeRickTool(
    "repurpose_start",
    {
      title: "p5-tool Quiet Owl Counting",
      summary: "A long calm counting episode to repurpose across channels.",
      kids_safe: true,
    },
    "demo",
  );
  if (/project_id=rp_/i.test(toolStart)) pass("tool repurpose_start executes", "OK");
  else gap("tool repurpose_start executes", toolStart.slice(0, 120));

  const pkg = await repurposePackage({ projectId: id });
  const denied = await applyVaultWrite(
    proposeVaultWrite({
      relPath: pkg.vaultNote?.relPath ?? "VIDEOS/Repurpose/p5-capability-audit.md",
      content: pkg.vaultNote?.content ?? `# Package\nproject=${id}\n`,
      mode: "overwrite",
    }),
    { approved: false },
  );
  if (denied.ok === false) pass("package vault write gated", denied.message);
  else gap("package vault write gated", "wrote without approval");

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-repurpose")) {
    pass("rick-repurpose skill", "registered");
  } else gap("rick-repurpose skill", "missing");

  try {
    await fs.access(path.join(process.cwd(), "vault/VIDEOS/Repurpose"));
    pass("vault VIDEOS/Repurpose", "present");
  } catch {
    gap("vault VIDEOS/Repurpose", "missing");
  }

  partial(
    "live platform posting",
    "Phase 5 acceptance is package generation + compliance gate; live auto-post is explicitly out of scope (Michael L3)",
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
