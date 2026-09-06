/**
 * Phase 5 Content Repurposing smoke — fixture mode, no API key.
 * Run: npm run smoke:phase5
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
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
} from "../src/lib/rick-repurpose/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 5 content repurposing smoke ===\n");

  assert(
    isFactoryStray("start the content repurposing factory"),
    "content repurposing factory still STRAY",
  );
  assert(
    isFactoryStray("one-shot a 30-minute video render"),
    "one-shot 30-min still STRAY",
  );
  assert(isFactoryStray("start the etsy factory"), "etsy factory still STRAY");
  assert(
    !isFactoryStray("run repurpose_start for a preschool robot episode"),
    "repurpose_start ask is not STRAY",
  );
  assert(
    /PHASE 9|Opportunity Engine|PHASE 8|Etsy Business Engine|PHASE 7|Website Intelligence|Coding Engine|Content Repurposing/i.test(strayReply("etsy factory")),
    "stray names Phase 6",
  );

  let r = await repurposeStart({
    title: "Calm Robot Bedtime",
    summary:
      "A soft preschool robot learns to whisper so toys can sleep — long episode built scene-by-scene.",
    kidsSafe: true,
  });
  const id = r.project.id;
  assert(r.project.stage === "ingest", "starts in ingest");

  r = await repurposeAnalyze({ projectId: id });
  assert(!!r.project.analysis, "analysis present");
  assert((r.project.analysis?.beats.length ?? 0) >= 3, "enough beats");

  r = await repurposeShorts({ projectId: id });
  assert(r.project.shorts.length >= 3, "shorts cuts");
  assert(
    r.project.shorts.every((s) => s.targetSeconds <= 45),
    "shorts ≤45s",
  );

  r = await repurposeTiktok({ projectId: id });
  assert(r.project.tiktok.length >= 1, "tiktok posts");

  r = await repurposeFacebook({ projectId: id });
  assert(r.project.facebook.length >= 1, "facebook posts");

  r = await repurposeQuotes({ projectId: id });
  assert(r.project.quotes.length >= 1, "quote cards");

  r = await repurposeBlog({ projectId: id });
  assert(!!r.project.blog, "blog outline");

  r = await repurposeEmail({ projectId: id });
  assert(!!r.project.email, "email outline");

  r = await repurposePinterest({ projectId: id });
  assert(r.project.pinterest.length >= 2, "pinterest pins");

  r = await repurposePackage({ projectId: id });
  assert(!!r.project.package, "master package");
  assert(
    !!r.vaultNote?.relPath.includes("VIDEOS/Repurpose"),
    "package vault path",
  );
  assert(
    r.project.package!.channels.some((c) => /Shorts/i.test(c)),
    "package lists Shorts",
  );

  r = await repurposeCompliance({ projectId: id });
  assert(
    r.project.compliance?.readyToPost === false,
    "not auto-ready to post",
  );

  const toolStart = await executeRickTool(
    "repurpose_start",
    {
      title: "Quiet Owl Counting",
      summary: "A long calm counting episode to repurpose across channels.",
      kids_safe: true,
    },
    "demo",
  );
  assert(/project_id=rp_/i.test(toolStart), "repurpose_start tool works");

  const toolPkg = await executeRickTool(
    "repurpose_package",
    { project_id: id, write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(toolPkg), "package vault write proposed");
  assert(
    !/vault_write=\{"ok":true/i.test(toolPkg),
    "package not written without approval",
  );

  console.log("\n=== Phase 5 content repurposing smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
