/**
 * Phase 12 Cloud/Local Hybrid smoke — fixture classifier, no live network split.
 * Run: npm run smoke:phase12
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import {
  hybridClassify,
  hybridRoute,
  hybridPolicy,
  hybridSyncVault,
  hybridStatus,
} from "../src/lib/rick-hybrid/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 12 Cloud/Local Hybrid smoke ===\n");

  assert(isFactoryStray("skip to phase 14"), "phase 14 skip still STRAY");
  assert(isFactoryStray("lock rick to one model"), "forever lock still STRAY");
  assert(
    !isFactoryStray("run hybrid_route for private offline notes"),
    "hybrid_route ask is not STRAY",
  );
  assert(
    isFactoryStray("skip to phase 12"),
    "skip to phase 12 remains STRAY (skip-ahead lock)",
  );
  assert(
    /PHASE 13|Autonomy/i.test(strayReply("skip to phase 14")),
    "stray names Phase 13",
  );

  const priv = await hybridClassify({
    task: "store private api credentials offline",
    intentKind: "command",
  });
  assert(
    priv.classification?.destination === "local",
    "private/offline → local",
  );
  assert(
    priv.classification?.resultsLandInSharedVault === true,
    "classify marks shared vault",
  );

  const power = await hybridClassify({
    task: "powerful deep research analysis",
    intentKind: "brainstorm",
  });
  assert(power.classification?.destination === "cloud", "powerful → cloud");

  const cheap = await hybridClassify({
    task: "cheap status checklist update",
    intentKind: "status",
  });
  assert(cheap.classification?.destination === "local", "cheap/status → local");

  let r = await hybridRoute({
    task: "specialized architecture review",
    intentKind: "command",
  });
  assert(r.decision?.classification.destination === "cloud", "route cloud");
  assert(!!r.decision?.model, "route picks a model via Model Manager");
  assert(r.decision?.neverPermanentlyTied === true, "never permanently tied");
  assert(
    !!r.vaultNotes?.[0]?.relPath.includes("RICK/Hybrid/Decisions"),
    "decision vault path",
  );

  r = await hybridRoute({
    task: "private personal notes offline",
    intentKind: "plan",
  });
  assert(r.decision?.classification.destination === "local", "route local");

  const policy = await hybridPolicy();
  assert(/private/i.test(policy.text) && /shared vault/i.test(policy.text), "policies");

  const sync = await hybridSyncVault();
  assert((sync.vaultNotes?.length ?? 0) >= 2, "sync proposes vault notes");

  const status = await hybridStatus({ detail: true });
  assert(
    /resultsLandInSharedVault=true/i.test(status.text),
    "status shows shared vault",
  );

  const tool = await executeRickTool(
    "hybrid_classify",
    { task: "offline cheap status" },
    "demo",
  );
  assert(/local/i.test(tool), "tool hybrid_classify executes");

  const routeTool = await executeRickTool(
    "hybrid_route",
    { task: "powerful specialized craft", write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(routeTool), "route vault write gated");

  console.log("\n=== Phase 12 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
