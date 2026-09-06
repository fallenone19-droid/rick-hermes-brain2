/**
 * Phase 7 Website Intelligence capability audit — LOCKED-PLAN site workflow.
 * Run: npx tsx scripts/phase7-capability-audit.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray } from "../src/lib/rick-core/intent";
import {
  executeRickTool,
  RICK_CORE_TOOLS,
} from "../src/lib/rick-core/tools";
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
  siteStatus,
} from "../src/lib/rick-websites/pipeline";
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
  "workflow.ts",
  "pipeline.ts",
  "store.ts",
  "types.ts",
  "index.ts",
] as const;

const TOOLS = [
  "site_start",
  "site_brief",
  "site_type",
  "site_ia",
  "site_ux",
  "site_design",
  "site_content",
  "site_stack",
  "site_api",
  "site_auth",
  "site_payments",
  "site_admin",
  "site_build",
  "site_test",
  "site_launch",
  "site_maintain",
  "site_status",
] as const;

async function main() {
  console.log("=== Phase 7 capability audit ===\n");

  const modRoot = path.join(process.cwd(), "src/lib/rick-websites");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("website modules on disk", MODULES.join(", "));
  else gap("website modules on disk", missing.join(", "));

  if (isFactoryStray("start the website factory")) pass("STRAY: website factory", "blocked");
  else gap("STRAY: website factory", "not blocked");
  if (!isFactoryStray("run site_start for preschool landing page")) {
    pass("site_start not STRAY", "allowed");
  } else gap("site_start not STRAY", "incorrectly blocked");

  let r = await siteStart({
    seedIdea: "p7-audit calm preschool landing for bedtime robot series",
    lane: "websites",
  });
  const id = r.project.id;
  if (r.project.stage === "brief") pass("1. Brief start", "stage=brief");
  else gap("1. Brief start", r.project.stage);

  r = await siteBrief({ projectId: id });
  if (r.project.brief) pass("1. Brief built", "present");
  else gap("1. Brief built", "missing");

  r = await siteType({ projectId: id });
  if (r.project.typeChoice?.kind) {
    pass("2. Site type", `kind=${r.project.typeChoice.kind}`);
  } else gap("2. Site type", "missing");

  r = await siteIa({ projectId: id });
  if ((r.project.ia?.pages.length ?? 0) >= 3) {
    pass("3. IA", `${r.project.ia!.pages.length} pages`);
  } else gap("3. IA", "too few pages");

  r = await siteUx({ projectId: id });
  if ((r.project.ux?.primaryFlows.length ?? 0) >= 1) pass("4. UX", "flows present");
  else gap("4. UX", "missing");

  r = await siteDesign({ projectId: id });
  if (r.project.design) pass("5. Design", "present");
  else gap("5. Design", "missing");

  r = await siteContent({ projectId: id });
  if (r.project.content?.homepageHeadline) pass("6. Content", "headline present");
  else gap("6. Content", "missing");
  if (r.vaultNote?.relPath.includes("WEBSITES/Content")) {
    pass("6. Content vault path", r.vaultNote.relPath);
  } else gap("6. Content vault path", String(r.vaultNote?.relPath));

  r = await siteStack({ projectId: id });
  if (r.project.stack) pass("7. Stack", "present");
  else gap("7. Stack", "missing");

  r = await siteApi({ projectId: id });
  if ((r.project.api?.endpoints.length ?? 0) >= 1) pass("8. API", "endpoints present");
  else gap("8. API", "missing");

  r = await siteAuth({ projectId: id });
  if (r.project.auth) pass("9. Auth", "present");
  else gap("9. Auth", "missing");

  r = await sitePayments({ projectId: id });
  if (r.project.payments) pass("10. Payments", "present");
  else gap("10. Payments", "missing");

  r = await siteAdmin({ projectId: id });
  if ((r.project.admin?.panels.length ?? 0) >= 1) pass("11. Admin", "panels present");
  else gap("11. Admin", "missing");

  r = await siteBuild({ projectId: id });
  if ((r.project.build?.milestones.length ?? 0) >= 3) {
    pass("12. Build plan", `${r.project.build!.milestones.length} milestones`);
  } else gap("12. Build plan", "too few milestones");

  r = await siteTest({ projectId: id });
  if ((r.project.tests?.e2e.length ?? 0) >= 1) pass("13. Test plan", "e2e present");
  else gap("13. Test plan", "missing");

  r = await siteLaunch({ projectId: id });
  if (r.project.launch?.readyToLaunch === false) {
    pass("14. Launch not auto-ready", "readyToLaunch=false");
  } else gap("14. Launch not auto-ready", JSON.stringify(r.project.launch));
  if (r.project.launch?.requiresMichaelL3 === true) {
    pass("14. Launch L3 gate", "requiresMichaelL3=true");
  } else gap("14. Launch L3 gate", JSON.stringify(r.project.launch));

  r = await siteMaintain({ projectId: id });
  if ((r.project.maintain?.tasks.length ?? 0) >= 2) {
    pass("15. Maintain plan", `${r.project.maintain!.tasks.length} tasks`);
  } else gap("15. Maintain plan", "too few tasks");

  const statusText = await siteStatus({ projectId: id });
  if (/Stage:|wp_/i.test(statusText)) pass("site_status summary", "readable");
  else gap("site_status summary", statusText.slice(0, 80));

  const names = new Set(
    RICK_CORE_TOOLS.map((t) => t.function?.name).filter(Boolean) as string[],
  );
  const missingTools = TOOLS.filter((t) => !names.has(t));
  if (missingTools.length === 0) pass("site_* tools registered", `${TOOLS.length} tools`);
  else gap("site_* tools registered", missingTools.join(", "));

  const toolStart = await executeRickTool(
    "site_start",
    { seed_idea: "p7-tool saas waitlist kids calm app", lane: "websites" },
    "demo",
  );
  if (/project_id=wp_/i.test(toolStart)) pass("tool site_start executes", "OK");
  else gap("tool site_start executes", toolStart.slice(0, 120));

  const launch = await siteLaunch({ projectId: id });
  const denied = await applyVaultWrite(
    proposeVaultWrite({
      relPath: "WEBSITES/Launches/p7-capability-audit.md",
      content: `# Launch\nproject=${id}\n${JSON.stringify(launch.project.launch ?? {}, null, 2)}\n`,
      mode: "overwrite",
    }),
    { approved: false },
  );
  if (denied.ok === false) pass("launch vault write gated", denied.message);
  else gap("launch vault write gated", "wrote without approval");

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-websites")) {
    pass("rick-websites skill", "registered");
  } else gap("rick-websites skill", "missing");

  for (const d of [
    "WEBSITES/Projects",
    "WEBSITES/Content",
    "WEBSITES/Launches",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", d));
      pass(`vault ${d}`, "present");
    } catch {
      gap(`vault ${d}`, "missing");
    }
  }

  partial(
    "live publish / hosting deploy",
    "Phase 7 acceptance is site intelligence + L3-gated launch checklist; live hosting deploy is Michael L3 / later",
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
