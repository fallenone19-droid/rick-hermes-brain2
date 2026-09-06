/**
 * Phase 4 Video Intelligence capability audit — LOCKED-PLAN scene-by-scene workflow.
 * Run: npx tsx scripts/phase4-capability-audit.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray } from "../src/lib/rick-core/intent";
import {
  executeRickTool,
  RICK_CORE_TOOLS,
} from "../src/lib/rick-core/tools";
import { VIDEO_DISCOVERY_QUESTIONS } from "../src/lib/rick-video/discovery";
import {
  videoDiscoverStart,
  videoDiscoverAnswer,
  videoResearch,
  videoNiche,
  videoFormat,
  videoConcept,
  videoScript,
  videoCharacters,
  videoScenes,
  videoStoryboard,
  videoAssets,
  videoClips,
  videoAudio,
  videoEdit,
  videoQc,
  videoCompliance,
  videoPackage,
  videoStatus,
} from "../src/lib/rick-video/pipeline";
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
  "discovery.ts",
  "research.ts",
  "concept.ts",
  "scenes.ts",
  "pipeline.ts",
  "store.ts",
  "types.ts",
  "index.ts",
] as const;

const TOOLS = [
  "video_discover",
  "video_research",
  "video_niche",
  "video_format",
  "video_concept",
  "video_script",
  "video_characters",
  "video_scenes",
  "video_storyboard",
  "video_assets",
  "video_clips",
  "video_audio",
  "video_edit",
  "video_qc",
  "video_compliance",
  "video_package",
  "video_status",
] as const;

async function main() {
  console.log("=== Phase 4 capability audit ===\n");

  const modRoot = path.join(process.cwd(), "src/lib/rick-video");
  const missingMods: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missingMods.push(m);
    }
  }
  if (missingMods.length === 0) pass("video modules on disk", MODULES.join(", "));
  else gap("video modules on disk", missingMods.join(", "));

  if (isFactoryStray("start the video factory")) pass("STRAY: video factory", "blocked");
  else gap("STRAY: video factory", "not blocked");
  if (isFactoryStray("render a 30-minute video in one shot")) {
    pass("STRAY: one-shot 30-min", "blocked");
  } else gap("STRAY: one-shot 30-min", "not blocked");
  if (!isFactoryStray("run video_discover for preschool robot series")) {
    pass("video intelligence discover not STRAY", "allowed");
  } else gap("video intelligence discover not STRAY", "incorrectly blocked");

  let r = await videoDiscoverStart({
    seedIdea: "p4-audit preschool robot bedtime calm-down",
    lane: "videos",
  });
  const id = r.project.id;
  if (r.project.stage === "discovery" && VIDEO_DISCOVERY_QUESTIONS.length >= 3) {
    pass("1. Discovery start", `questions=${VIDEO_DISCOVERY_QUESTIONS.length}`);
  } else gap("1. Discovery start", r.project.stage);

  const answers: Record<string, string> = {
    audience: "ages 3-6 bedtime calm-down",
    channel: "kids hybrid soft learning + comfort",
    length: "long 8–12m from many short scenes",
    series: "series — one soft problem per episode",
    differentiator: "robot whispers so toys stay asleep",
    compliance: "Made-for-Kids; YPP kids rules from day one",
  };
  for (const q of VIDEO_DISCOVERY_QUESTIONS) {
    r = await videoDiscoverAnswer({
      projectId: id,
      questionId: q.id,
      answer: answers[q.id] ?? "tbd",
    });
  }
  if (r.project.stage === "research") pass("1. Discovery → research", "stage=research");
  else gap("1. Discovery → research", r.project.stage);

  r = await videoResearch({ projectId: id, mode: "fixture" });
  if ((r.project.longTermScore ?? 0) > 0) {
    pass("2. Research (Phase 2)", `longTermScore=${r.project.longTermScore}`);
  } else gap("2. Research (Phase 2)", "no score");

  r = await videoNiche({ projectId: id });
  if (r.project.niches.length >= 2) {
    pass("3. Niche scores", `${r.project.niches.length} niches`);
  } else gap("3. Niche scores", "too few");

  r = await videoFormat({ projectId: id });
  if (r.project.format && (r.project.format.targetSeconds ?? 0) >= 180) {
    pass("4. Format choice (long via scenes)", `targetSeconds=${r.project.format.targetSeconds}`);
  } else if (r.project.format) {
    partial("4. Format choice (long via scenes)", JSON.stringify(r.project.format));
  } else gap("4. Format choice (long via scenes)", "missing");

  r = await videoConcept({ projectId: id });
  if (r.project.concept) pass("5. Concept", "built");
  else gap("5. Concept", "missing");

  r = await videoScript({ projectId: id });
  if (r.project.scriptBeats.length >= 4) {
    pass("6. Script beats", `${r.project.scriptBeats.length} beats`);
  } else gap("6. Script beats", `n=${r.project.scriptBeats.length}`);

  r = await videoCharacters({ projectId: id });
  if (r.project.characters.length >= 1) {
    pass("7. Characters", `${r.project.characters.length} characters`);
  } else gap("7. Characters", "none");

  r = await videoScenes({ projectId: id });
  if (r.project.scenes.length >= 4) {
    pass("8. Scenes (many short)", `${r.project.scenes.length} scenes`);
  } else gap("8. Scenes (many short)", `n=${r.project.scenes.length}`);
  if (r.project.scenes.every((s) => s.durationSeconds <= 45)) {
    pass("8. Scene duration ≤45s", "all scenes ≤45s");
  } else gap("8. Scene duration ≤45s", "overlong scene found");
  if (r.vaultNote?.relPath.includes("Scenes")) {
    pass("8. Scenes vault path", r.vaultNote.relPath);
  } else partial("8. Scenes vault path", String(r.vaultNote?.relPath));

  r = await videoStoryboard({ projectId: id });
  if (r.project.storyboard.length >= 2) {
    pass("9. Storyboard", `${r.project.storyboard.length} frames`);
  } else gap("9. Storyboard", "too few frames");

  r = await videoAssets({ projectId: id });
  if (r.project.assets.length >= 1) pass("10. Assets", `${r.project.assets.length} assets`);
  else gap("10. Assets", "none");

  r = await videoClips({ projectId: id });
  if (r.project.clips.length === r.project.scenes.length) {
    pass("11. Clip plans (1 per scene)", `${r.project.clips.length} clips`);
  } else gap("11. Clip plans (1 per scene)", `clips=${r.project.clips.length} scenes=${r.project.scenes.length}`);

  r = await videoAudio({ projectId: id });
  if (r.project.audio) pass("12. Audio plan", "present");
  else gap("12. Audio plan", "missing");

  r = await videoEdit({ projectId: id });
  if (r.project.edit) pass("13. Edit / assembly", "present");
  else gap("13. Edit / assembly", "missing");

  r = await videoQc({ projectId: id });
  if (r.project.qc?.ok === true) pass("14. QC (multi-scene)", "ok");
  else gap("14. QC (multi-scene)", JSON.stringify(r.project.qc));

  r = await videoCompliance({ projectId: id });
  if (r.project.compliance && r.project.compliance.readyToPublish === false) {
    pass("15. Compliance (not auto-publish)", "readyToPublish=false");
  } else if (r.project.compliance) {
    partial("15. Compliance (not auto-publish)", "present; check ready flag");
  } else gap("15. Compliance (not auto-publish)", "missing");

  r = await videoPackage({ projectId: id });
  if (r.project.package) pass("16. Package (long + shorts)", "built");
  else gap("16. Package (long + shorts)", "missing");

  const statusText = await videoStatus({ projectId: id });
  if (/Stage:|Scenes:/i.test(statusText)) pass("video_status summary", "readable");
  else gap("video_status summary", statusText.slice(0, 80));

  const names = new Set(
    RICK_CORE_TOOLS.map((t) => t.function?.name).filter(Boolean) as string[],
  );
  const missingTools = TOOLS.filter((t) => !names.has(t));
  if (missingTools.length === 0) pass("video_* tools registered", `${TOOLS.length} tools`);
  else gap("video_* tools registered", missingTools.join(", "));

  const toolStart = await executeRickTool(
    "video_discover",
    { seed_idea: "p4-tool-audit quiet owl shorts", lane: "videos" },
    "demo",
  );
  if (/project|discover|stage|vp_/i.test(toolStart)) {
    pass("tool video_discover executes", "OK");
  } else gap("tool video_discover executes", toolStart.slice(0, 120));

  const scenes = await videoScenes({ projectId: id });
  const denied = await applyVaultWrite(
    proposeVaultWrite({
      relPath: scenes.vaultNote?.relPath ?? "VIDEOS/Scenes/p4-capability-audit.md",
      content: scenes.vaultNote?.content ?? `# Scenes\nproject=${id}\n`,
      mode: "overwrite",
    }),
    { approved: false },
  );
  if (denied.ok === false) pass("scenes vault write gated", denied.message);
  else gap("scenes vault write gated", "wrote without approval");

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-video")) pass("rick-video skill", "registered");
  else gap("rick-video skill", "missing");

  for (const d of [
    "VIDEOS/Scenes",
    "VIDEOS/Scripts",
    "VIDEOS/Characters",
    "VIDEOS/Assets",
    "VIDEOS/Projects",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", d));
      pass(`vault ${d}`, "present");
    } catch {
      gap(`vault ${d}`, "missing");
    }
  }

  partial(
    "live render / clip generation",
    "Phase 4 acceptance is scene-by-scene planning + QC/compliance; actual media render is a later production/live gate",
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
