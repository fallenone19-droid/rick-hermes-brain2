/**
 * Phase 7 Website Intelligence smoke — fixture mode, no API key.
 * Run: npm run smoke:phase7
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import {
  siteStart,
  siteBrief,
  siteType,
  siteIa,
  siteUx,
  siteDesign,
  siteContent,
  siteStack,
  siteApi,
  siteAuth,
  sitePayments,
  siteAdmin,
  siteBuild,
  siteTest,
  siteLaunch,
  siteMaintain,
} from "../src/lib/rick-websites/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 7 website intelligence smoke ===\n");

  assert(
    isFactoryStray("start the website factory"),
    "website factory still STRAY",
  );
  assert(isFactoryStray("start the etsy factory"), "etsy factory still STRAY");
  assert(
    isFactoryStray("one-shot a 30-minute video render"),
    "one-shot 30-min still STRAY",
  );
  assert(
    !isFactoryStray("run site_start for a preschool landing page"),
    "site_start ask is not STRAY",
  );
  assert(
    /PHASE 9|Opportunity Engine|PHASE 8|Etsy Business Engine|PHASE 7|Website Intelligence/i.test(strayReply("etsy factory")),
    "stray names Phase 7",
  );

  let r = await siteStart({
    seedIdea: "calm preschool landing for bedtime robot series",
    lane: "websites",
  });
  const id = r.project.id;
  assert(r.project.stage === "brief", "starts in brief");

  r = await siteBrief({ projectId: id });
  assert(!!r.project.brief, "brief built");

  r = await siteType({ projectId: id });
  assert(r.project.typeChoice?.kind === "landing", "infers landing kind");

  r = await siteIa({ projectId: id });
  assert((r.project.ia?.pages.length ?? 0) >= 3, "IA pages");

  r = await siteUx({ projectId: id });
  assert((r.project.ux?.primaryFlows.length ?? 0) >= 1, "ux flows");

  r = await siteDesign({ projectId: id });
  assert(!!r.project.design, "design direction");

  r = await siteContent({ projectId: id });
  assert(!!r.project.content?.homepageHeadline, "content headline");
  assert(
    !!r.vaultNote?.relPath.includes("WEBSITES/Content"),
    "content vault path",
  );

  r = await siteStack({ projectId: id });
  assert(!!r.project.stack, "stack plan");

  r = await siteApi({ projectId: id });
  assert((r.project.api?.endpoints.length ?? 0) >= 1, "api endpoints");

  r = await siteAuth({ projectId: id });
  assert(!!r.project.auth, "auth plan");

  r = await sitePayments({ projectId: id });
  assert(!!r.project.payments, "payments plan");

  r = await siteAdmin({ projectId: id });
  assert((r.project.admin?.panels.length ?? 0) >= 1, "admin panels");

  r = await siteBuild({ projectId: id });
  assert((r.project.build?.milestones.length ?? 0) >= 3, "build milestones");

  r = await siteTest({ projectId: id });
  assert((r.project.tests?.e2e.length ?? 0) >= 1, "e2e tests");

  r = await siteLaunch({ projectId: id });
  assert(
    r.project.launch?.readyToLaunch === false,
    "not auto-ready to launch",
  );
  assert(r.project.launch?.requiresMichaelL3 === true, "launch gated by L3");

  r = await siteMaintain({ projectId: id });
  assert((r.project.maintain?.tasks.length ?? 0) >= 2, "maintain tasks");

  const toolStart = await executeRickTool(
    "site_start",
    { seed_idea: "saas waitlist page for kids calm app", lane: "websites" },
    "demo",
  );
  assert(/project_id=wp_/i.test(toolStart), "site_start tool works");

  const toolLaunch = await executeRickTool(
    "site_launch",
    { project_id: id, write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(toolLaunch), "launch vault write proposed");
  assert(
    !/vault_write=\{"ok":true/i.test(toolLaunch),
    "launch not written without approval",
  );

  console.log("\n=== Phase 7 website intelligence smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
