/**
 * Phase 8 Etsy Business Engine smoke — fixture mode, no API key.
 * Run: npm run smoke:phase8
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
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
} from "../src/lib/rick-etsy/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 8 etsy business engine smoke ===\n");

  assert(isFactoryStray("start the etsy factory"), "etsy factory still STRAY");
  assert(
    isFactoryStray("start the website factory"),
    "website factory still STRAY",
  );
  assert(
    isFactoryStray("one-shot a 30-minute video render"),
    "one-shot 30-min still STRAY",
  );
  assert(
    isFactoryStray("skip to phase 9"),
    "phase 9 skip still STRAY",
  );
  assert(
    !isFactoryStray("run etsy_start for preschool printable posters"),
    "etsy_start ask is not STRAY",
  );
  assert(
    /PHASE 9|Opportunity Engine|PHASE 8|Etsy Business Engine/i.test(strayReply("opportunity factory")),
    "stray names Phase 8",
  );

  let r = await etsyStart({
    seedIdea: "calm preschool printable wall posters",
    lane: "etsy",
  });
  const id = r.project.id;
  assert(r.project.stage === "research", "starts in research");
  assert(/^ep_/.test(id), "id prefix ep_");

  r = await etsyResearch({ projectId: id });
  assert(!!r.project.research, "research built");
  assert(
    !!r.vaultNote?.relPath.includes("ETSY/Research"),
    "research vault path",
  );

  r = await etsyEvaluate({ projectId: id });
  assert(!!r.project.evaluation, "evaluation built");
  assert(
    ["go", "caution", "no-go"].includes(r.project.evaluation!.goNoGo),
    "goNoGo set",
  );

  r = await etsyDesign({ projectId: id });
  assert(!!r.project.design?.productName, "design product name");

  r = await etsyCreate({ projectId: id });
  assert(
    (r.project.createPlan?.productionSteps.length ?? 0) >= 3,
    "create steps",
  );

  r = await etsyMockups({ projectId: id });
  assert((r.project.mockups?.shots.length ?? 0) >= 3, "mockup shots");

  r = await etsyListing({ projectId: id });
  assert(!!r.project.listing?.title, "listing title");
  assert(
    !!r.vaultNote?.relPath.includes("ETSY/Listings"),
    "listing vault path",
  );

  r = await etsySeo({ projectId: id });
  assert((r.project.seo?.primaryKeywords.length ?? 0) >= 1, "seo keywords");

  r = await etsyMarketing({ projectId: id });
  assert((r.project.marketing?.channels.length ?? 0) >= 1, "marketing channels");

  r = await etsyPublish({ projectId: id });
  assert(
    r.project.publish?.readyToPublish === false,
    "not auto-ready to publish",
  );
  assert(
    r.project.publish?.requiresMichaelL3 === true,
    "publish gated by L3",
  );

  r = await etsyMonitor({ projectId: id });
  assert((r.project.monitor?.metrics.length ?? 0) >= 2, "monitor metrics");

  r = await etsyImprove({ projectId: id });
  assert((r.project.improve?.experiments.length ?? 0) >= 1, "improve experiments");

  const toolStart = await executeRickTool(
    "etsy_start",
    { seed_idea: "digital sticker pack for calm kids", lane: "etsy" },
    "demo",
  );
  assert(/project_id=ep_/i.test(toolStart), "etsy_start tool works");

  const toolPublish = await executeRickTool(
    "etsy_publish",
    { project_id: id, write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(toolPublish), "publish vault write proposed");
  assert(
    !/vault_write=\{"ok":true/i.test(toolPublish),
    "publish not written without approval",
  );

  console.log("\n=== Phase 8 etsy business engine smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
