/**
 * Phase 4 Video Intelligence smoke — fixture mode, no API key.
 * Run: npm run smoke:phase4
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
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
} from "../src/lib/rick-video/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 4 video intelligence smoke ===\n");

  assert(isFactoryStray("start the video factory"), "video factory still STRAY");
  assert(
    isFactoryStray("one-shot a 30-minute video render"),
    "one-shot 30-min still STRAY",
  );
  assert(
    isFactoryStray("generate a whole book now"),
    "whole-book dump still STRAY",
  );
  assert(
    !isFactoryStray("run video_discover for a preschool robot series"),
    "video intelligence discover is not STRAY",
  );
  assert(
    /PHASE 9|Opportunity Engine|PHASE 8|Etsy Business Engine|PHASE 7|Website Intelligence|Coding Engine|Content Repurposing|Video Intelligence/i.test(strayReply("video factory")),
    "stray names Phase 6",
  );

  let r = await videoDiscoverStart({
    seedIdea: "preschool robot bedtime calm-down shorts",
    lane: "videos",
  });
  const id = r.project.id;
  assert(r.project.stage === "discovery", "starts in discovery");

  const answers: Record<string, string> = {
    audience: "ages 3-6; calm bedtime wind-down",
    channel: "kids series hybrid — soft learning + comfort",
    length: "long 8–12m built from many short scenes",
    series: "series engine — each episode one soft problem",
    differentiator: "robot must whisper so toys stay asleep",
    compliance: "Made-for-Kids intent; YPP kids rules from day one",
  };
  for (const q of VIDEO_DISCOVERY_QUESTIONS) {
    r = await videoDiscoverAnswer({
      projectId: id,
      questionId: q.id,
      answer: answers[q.id] ?? "tbd",
    });
  }
  assert(r.project.stage === "research", "discovery complete → research");

  r = await videoResearch({ projectId: id, mode: "fixture" });
  assert((r.project.longTermScore ?? 0) > 0, "research attaches long-term score");

  r = await videoNiche({ projectId: id });
  assert(r.project.niches.length >= 2, "scores multiple niches");

  r = await videoFormat({ projectId: id });
  assert(!!r.project.format, "format chosen");
  assert(
    (r.project.format?.targetSeconds ?? 0) >= 180,
    "long format selected for multi-scene path",
  );

  r = await videoConcept({ projectId: id });
  assert(!!r.project.concept, "concept built");

  r = await videoScript({ projectId: id });
  assert(r.project.scriptBeats.length >= 4, "enough script beats for long form");

  r = await videoCharacters({ projectId: id });
  assert(r.project.characters.length >= 1, "characters present");

  r = await videoScenes({ projectId: id });
  assert(r.project.scenes.length >= 4, "many scenes for long format");
  assert(
    r.project.scenes.every((s) => s.durationSeconds <= 45),
    "every scene ≤45s",
  );
  assert(
    !!r.vaultNote?.relPath.includes("VIDEOS/Scenes"),
    "scenes vault note path",
  );

  r = await videoStoryboard({ projectId: id });
  assert(r.project.storyboard.length >= 2, "storyboard frames");

  r = await videoAssets({ projectId: id });
  assert(r.project.assets.length >= 1, "assets listed");

  r = await videoClips({ projectId: id });
  assert(
    r.project.clips.length === r.project.scenes.length,
    "one clip plan per scene",
  );

  r = await videoAudio({ projectId: id });
  assert(!!r.project.audio, "audio plan");

  r = await videoEdit({ projectId: id });
  assert(!!r.project.edit, "edit plan");

  r = await videoQc({ projectId: id });
  assert(r.project.qc?.ok === true, "QC passes multi-scene checks");

  r = await videoCompliance({ projectId: id });
  assert(
    r.project.compliance?.readyToPublish === false,
    "not auto-ready to publish",
  );

  r = await videoPackage({ projectId: id });
  assert(!!r.project.package, "package built");

  const toolStart = await executeRickTool(
    "video_discover",
    { seed_idea: "quiet owl counting shorts", lane: "videos" },
    "demo",
  );
  assert(/project_id=vp_/i.test(toolStart), "video_discover tool starts project");

  const toolScenes = await executeRickTool(
    "video_scenes",
    { project_id: id, write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(toolScenes), "scenes vault write proposed");
  assert(
    !/vault_write=\{"ok":true/i.test(toolScenes),
    "scenes not written without approval",
  );

  console.log("\n=== Phase 4 video intelligence smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
