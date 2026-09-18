/**
 * Phase 15 Command Center smoke.
 * Run: npm run smoke:phase15
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import {
  commandProjects,
  commandIntel,
  commandRecommend,
  commandBrief,
  commandPolicy,
  commandSyncVault,
  commandStatus,
} from "../src/lib/rick-command/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 15 Command Center smoke ===\n");

  assert(!isFactoryStray("open command center"), "command center not STRAY");
  assert(
    isFactoryStray("skip to phase 15"),
    "skip to phase 15 remains STRAY (skip-ahead lock)",
  );
  assert(isFactoryStray("start the book factory"), "book factory still STRAY");
  assert(isFactoryStray("lock rick to one model"), "forever lock still STRAY");
  assert(
    /PHASE 15|Command Center/i.test(strayReply("start the etsy factory")),
    "stray names Phase 15",
  );

  const projects = await commandProjects({
    name: "Smoke Command Project",
    domain: "apps",
    summary: "Fixture project for Phase 15 smoke",
    nextStep: "Ship command_status check",
  });
  assert(/Smoke Command Project/i.test(projects.text), "project registered");
  assert(
    projects.project?.inventedMetrics === false,
    "project no invented metrics",
  );
  assert(
    !!projects.vaultNotes?.[0]?.relPath.includes("RICK/Command/Projects"),
    "project vault path",
  );

  const intel = await commandIntel({
    niche: "kids puzzle apps",
    signal: "Fixture: parents look for offline puzzle apps with calm UX.",
    source: "fixture:phase15-smoke",
    confidence: "low",
  });
  assert(/kids puzzle apps/i.test(intel.text), "intel added");
  assert(intel.intel?.inventedMetrics === false, "intel no invented metrics");

  const rec = await commandRecommend();
  assert(/Rick recommends/i.test(rec.text), "recommendations generated");
  assert((rec.recommendations?.length ?? 0) >= 1, "at least one recommendation");
  assert(
    rec.recommendations?.every((r) => r.inventedMetrics === false) ?? false,
    "recs no invented metrics",
  );

  const brief = await commandBrief();
  assert(
    /inventedMetricsForbidden=true/i.test(brief.text),
    "brief forbids invented metrics",
  );
  assert(!!brief.brief?.headline, "brief has headline");

  const policy = await commandPolicy();
  assert(/never invent|invented|STRAY/i.test(policy.text), "policies present");

  const sync = await commandSyncVault();
  assert((sync.vaultNotes?.length ?? 0) >= 2, "sync proposes vault notes");
  assert(
    sync.vaultNotes?.some((n) => n.relPath.includes("RICK/Command/")) ?? false,
    "sync paths under RICK/Command",
  );

  const status = await commandStatus({ detail: true });
  assert(/Command Center status/i.test(status.text), "status readable");
  assert(
    /inventedMetricsForbidden=true/i.test(status.text),
    "status forbids invented",
  );

  const tool = await executeRickTool(
    "command_projects",
    {
      name: "Tool Project",
      domain: "youtube",
      summary: "via executeRickTool",
      next_step: "run command_brief",
    },
    "demo",
  );
  assert(/Tool Project|Command project/i.test(tool), "tool command_projects executes");

  const vaultTool = await executeRickTool(
    "command_sync_vault",
    { write_vault: true },
    "demo",
  );
  assert(
    /vault_proposal=|Await Michael approval/i.test(vaultTool),
    "sync vault write gated",
  );

  console.log("\n=== Phase 15 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
