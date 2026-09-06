/**
 * Phase 15 Command Center capability audit.
 * Run: npm run audit:phase15
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import { executeRickTool, RICK_CORE_TOOLS } from "../src/lib/rick-core/tools";
import { readFoundationGate } from "../src/lib/rick-core/foundation-gate";
import {
  commandProjects,
  commandIntel,
  commandRecommend,
  commandBrief,
  commandPolicy,
  commandSyncVault,
  commandStatus,
} from "../src/lib/rick-command/pipeline";
import {
  COMMAND_DOMAINS,
  COMMAND_POLICIES,
} from "../src/lib/rick-command/workflow";
import { listSkills } from "../src/lib/skills";

type Row = {
  item: string;
  status: "PASS" | "PARTIAL" | "GAP";
  evidence: string;
};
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
  "command_projects",
  "command_intel",
  "command_recommend",
  "command_brief",
  "command_policy",
  "command_sync_vault",
  "command_status",
] as const;

async function main() {
  console.log("=== Phase 15 capability audit ===\n");

  const gate = await readFoundationGate();
  if (gate.accepted) pass("foundation accepted", `by=${gate.acceptedBy ?? "?"}`);
  else gap("foundation accepted", "gate.accepted=false");

  const modRoot = path.join(process.cwd(), "src/lib/rick-command");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("rick-command modules on disk", MODULES.join(", "));
  else gap("rick-command modules on disk", missing.join(", "));

  if (!isFactoryStray("open command center dashboard")) {
    pass("command center not STRAY", "allowed");
  } else gap("command center not STRAY", "incorrectly blocked");
  if (isFactoryStray("start the book factory")) pass("STRAY: book factory", "blocked");
  else gap("STRAY: book factory", "not blocked");
  if (isFactoryStray("lock rick to one model")) pass("STRAY: forever lock", "blocked");
  else gap("STRAY: forever lock", "not blocked");
  if (/PHASE 15|Command Center/i.test(strayReply("start the book factory"))) {
    pass("strayReply names Phase 15", "ok");
  } else gap("strayReply names Phase 15", "wrong active phase");

  if (COMMAND_DOMAINS.length >= 8) {
    pass(
      "1. Domains catalog",
      `${COMMAND_DOMAINS.length}: ${COMMAND_DOMAINS.join(",")}`,
    );
  } else gap("1. Domains catalog", String(COMMAND_DOMAINS.length));

  const projects = await commandProjects();
  if (/Command projects|active=/i.test(projects.text)) {
    pass("2. Active projects surface", projects.text.split("\n")[1] ?? "ok");
  } else gap("2. Active projects surface", projects.text.slice(0, 80));

  const intel = await commandIntel({
    niche: "audit niche",
    signal: "Fixture signal for audit — no revenue claimed.",
    source: "fixture:phase15-audit",
    confidence: "low",
  });
  if (intel.intel?.inventedMetrics === false) {
    pass("3. Market intelligence (no invent)", intel.intel.id);
  } else gap("3. Market intelligence (no invent)", "missing/invented");

  const rec = await commandRecommend();
  if ((rec.recommendations?.length ?? 0) >= 1) {
    pass("4. Rick recommends", `${rec.recommendations!.length} items`);
  } else gap("4. Rick recommends", "empty");

  const brief = await commandBrief();
  if (brief.brief && /inventedMetricsForbidden=true/i.test(brief.text)) {
    pass("5. Command brief", brief.brief.headline.slice(0, 60));
  } else gap("5. Command brief", brief.text.slice(0, 80));

  const policy = await commandPolicy();
  if (/pol_|Never invent|invented/i.test(policy.text)) {
    pass("6. Policies forbid invented metrics", "present");
  } else gap("6. Policies forbid invented metrics", policy.text.slice(0, 80));

  const sync = await commandSyncVault();
  if ((sync.vaultNotes?.length ?? 0) >= 2) {
    pass("7. Vault sync proposals", `${sync.vaultNotes!.length} notes`);
  } else gap("7. Vault sync proposals", String(sync.vaultNotes?.length));

  const status = await commandStatus({ detail: true });
  if (
    /Command Center status/i.test(status.text) &&
    /inventedMetricsForbidden=true/i.test(status.text)
  ) {
    pass("8. command_status summary", "readable");
  } else gap("8. command_status summary", status.text.slice(0, 80));

  const toolNames = new Set(
    RICK_CORE_TOOLS.map(
      (t: { function?: { name?: string } }) => t.function?.name ?? "",
    ),
  );
  const missingTools = TOOLS.filter((t) => !toolNames.has(t));
  if (missingTools.length === 0) {
    pass("command_* tools registered", `${TOOLS.length} tools`);
  } else gap("command_* tools registered", missingTools.join(", "));

  const toolOut = await executeRickTool(
    "command_status",
    { detail: true },
    "demo",
  );
  if (/Command Center status/i.test(toolOut)) {
    pass("tool command_status executes", "OK");
  } else gap("tool command_status executes", toolOut.slice(0, 120));

  const vaultTool = await executeRickTool(
    "command_sync_vault",
    { write_vault: true },
    "demo",
  );
  if (/vault_proposal=|Await Michael approval/i.test(vaultTool)) {
    pass("sync vault write gated", "proposal only");
  } else gap("sync vault write gated", vaultTool.slice(0, 120));

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-command" || /command/i.test(s.name))) {
    pass("rick-command skill", "registered");
  } else {
    try {
      await fs.access(
        path.join(process.cwd(), ".hermes/skills/rick-command/SKILL.md"),
      );
      pass("rick-command skill", "SKILL.md on disk");
    } catch {
      gap("rick-command skill", "missing");
    }
  }

  for (const dir of [
    "RICK/Command/Projects",
    "RICK/Command/Intelligence",
    "RICK/Command/Recommendations",
    "RICK/Command/Policies",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", dir));
      pass(`vault ${dir}`, "present");
    } catch {
      gap(`vault ${dir}`, "missing");
    }
  }

  try {
    await fs.access(path.join(process.cwd(), "src/app/command/page.tsx"));
    await fs.access(path.join(process.cwd(), "src/app/api/command/route.ts"));
    pass("9. Dashboard UI + API", "/command + /api/command");
  } catch {
    gap("9. Dashboard UI + API", "missing page or api");
  }

  if (COMMAND_POLICIES.length >= 3) {
    pass("policy catalog", `${COMMAND_POLICIES.length}`);
  } else gap("policy catalog", String(COMMAND_POLICIES.length));

  partial(
    "live multi-agent ops console / real-time market feeds",
    "Phase 15 acceptance is projects + intel + recommends dashboard + tools + shared-vault landing; live multi-agent ops console and real market feeds are later",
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
