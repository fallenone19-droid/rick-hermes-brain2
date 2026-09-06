/**
 * Phase 12 Cloud/Local Hybrid capability audit.
 * Run: npm run audit:phase12
 */
import fs from "node:fs/promises";
import path from "node:path";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import { executeRickTool, RICK_CORE_TOOLS } from "../src/lib/rick-core/tools";
import { readFoundationGate } from "../src/lib/rick-core/foundation-gate";
import {
  hybridClassify,
  hybridRoute,
  hybridPolicy,
  hybridSyncVault,
  hybridStatus,
} from "../src/lib/rick-hybrid/pipeline";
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
  "hybrid_classify",
  "hybrid_route",
  "hybrid_policy",
  "hybrid_sync_vault",
  "hybrid_status",
] as const;

async function main() {
  console.log("=== Phase 12 capability audit ===\n");

  const gate = await readFoundationGate();
  if (gate.accepted) pass("foundation accepted", `by=${gate.acceptedBy ?? "?"}`);
  else gap("foundation accepted", "gate.accepted=false");

  const modRoot = path.join(process.cwd(), "src/lib/rick-hybrid");
  const missing: string[] = [];
  for (const m of MODULES) {
    try {
      await fs.access(path.join(modRoot, m));
    } catch {
      missing.push(m);
    }
  }
  if (missing.length === 0) pass("rick-hybrid modules on disk", MODULES.join(", "));
  else gap("rick-hybrid modules on disk", missing.join(", "));

  if (isFactoryStray("skip to phase 13")) pass("STRAY: skip to phase 13", "blocked");
  else gap("STRAY: skip to phase 13", "not blocked");
  if (!isFactoryStray("run hybrid_route for private task")) {
    pass("hybrid_route not STRAY", "allowed");
  } else gap("hybrid_route not STRAY", "incorrectly blocked");
  if (/PHASE 12|Hybrid/i.test(strayReply("phase 14 learn"))) {
    pass("strayReply names Phase 12", "ok");
  } else gap("strayReply names Phase 12", "wrong active phase");

  const priv = await hybridClassify({
    task: "private confidential credentials",
    intentKind: "command",
  });
  if (priv.classification?.destination === "local") {
    pass("1. Private → local", priv.classification.primarySignal);
  } else gap("1. Private → local", JSON.stringify(priv.classification));

  const cheap = await hybridClassify({
    task: "cheap status checklist",
    intentKind: "status",
  });
  if (cheap.classification?.destination === "local") {
    pass("2. Cheap/status → local", "ok");
  } else gap("2. Cheap/status → local", JSON.stringify(cheap.classification));

  const offline = await hybridClassify({
    task: "work offline air-gap only",
  });
  if (offline.classification?.destination === "local") {
    pass("3. Offline → local", "ok");
  } else gap("3. Offline → local", JSON.stringify(offline.classification));

  const powerful = await hybridClassify({
    task: "powerful deep research",
    intentKind: "brainstorm",
  });
  if (powerful.classification?.destination === "cloud") {
    pass("4. Powerful → cloud", "ok");
  } else gap("4. Powerful → cloud", JSON.stringify(powerful.classification));

  const specialized = await hybridClassify({
    task: "specialized architecture review",
    intentKind: "command",
  });
  if (specialized.classification?.destination === "cloud") {
    pass("5. Specialized → cloud", "ok");
  } else gap("5. Specialized → cloud", JSON.stringify(specialized.classification));

  const routed = await hybridRoute({
    task: "private personal notes offline",
  });
  if (
    routed.decision?.classification.destination === "local" &&
    routed.decision.neverPermanentlyTied === true &&
    routed.decision.model
  ) {
    pass(
      "6. Route uses Model Manager",
      `${routed.decision.model} / ${routed.decision.classification.destination}`,
    );
  } else gap("6. Route uses Model Manager", JSON.stringify(routed.decision));

  if (routed.classification?.resultsLandInSharedVault) {
    pass("7. Results land in shared vault flag", "true");
  } else gap("7. Results land in shared vault flag", "missing");

  if (routed.vaultNotes?.[0]?.relPath.includes("RICK/Hybrid/Decisions")) {
    pass("8. Decision vault path", routed.vaultNotes[0].relPath);
  } else gap("8. Decision vault path", String(routed.vaultNotes?.[0]?.relPath));

  const policy = await hybridPolicy();
  if (/pol_private_local|Private/i.test(policy.text)) {
    pass("9. Policies", "present");
  } else gap("9. Policies", policy.text.slice(0, 80));

  const sync = await hybridSyncVault();
  if ((sync.vaultNotes?.length ?? 0) >= 2) {
    pass("10. Vault sync proposals", `${sync.vaultNotes!.length} notes`);
  } else gap("10. Vault sync proposals", String(sync.vaultNotes?.length));

  const status = await hybridStatus({ detail: true });
  if (/Hybrid status/i.test(status.text) && /resultsLandInSharedVault=true/i.test(status.text)) {
    pass("hybrid_status summary", "readable");
  } else gap("hybrid_status summary", status.text.slice(0, 80));

  const toolNames = new Set(
    RICK_CORE_TOOLS.map((t) => ("function" in t ? t.function.name : "")),
  );
  const missingTools = TOOLS.filter((t) => !toolNames.has(t));
  if (missingTools.length === 0) {
    pass("hybrid_* tools registered", `${TOOLS.length} tools`);
  } else gap("hybrid_* tools registered", missingTools.join(", "));

  const toolOut = await executeRickTool(
    "hybrid_classify",
    { task: "cheap status" },
    "demo",
  );
  if (/local|Hybrid classify/i.test(toolOut)) pass("tool hybrid_classify executes", "OK");
  else gap("tool hybrid_classify executes", toolOut.slice(0, 120));

  const routeTool = await executeRickTool(
    "hybrid_route",
    { task: "powerful specialized craft", write_vault: true },
    "demo",
  );
  if (/vault_proposal=/i.test(routeTool)) pass("route vault write gated", "proposal only");
  else gap("route vault write gated", routeTool.slice(0, 120));

  const skills = await listSkills();
  if (skills.some((s) => s.id === "rick-hybrid" || /hybrid/i.test(s.name))) {
    pass("rick-hybrid skill", "registered");
  } else {
    try {
      await fs.access(
        path.join(process.cwd(), ".hermes/skills/rick-hybrid/SKILL.md"),
      );
      pass("rick-hybrid skill", "SKILL.md on disk");
    } catch {
      gap("rick-hybrid skill", "missing");
    }
  }

  for (const dir of [
    "RICK/Hybrid/Routes",
    "RICK/Hybrid/Policies",
    "RICK/Hybrid/Decisions",
  ]) {
    try {
      await fs.access(path.join(process.cwd(), "vault", dir));
      pass(`vault ${dir}`, "present");
    } catch {
      gap(`vault ${dir}`, "missing");
    }
  }

  partial(
    "live cloud↔local daemon / Phase 13 autonomy levels",
    "Phase 12 acceptance is task classifier + destination routing + shared-vault landing; live dual-runtime daemon and autonomy levels are later",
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
