/**
 * Phase 11 Model Manager smoke — fixture catalog, no live provider ping.
 * Run: npm run smoke:phase11
 */
import { executeRickTool } from "../src/lib/rick-core/tools";
import { isFactoryStray, strayReply } from "../src/lib/rick-core/intent";
import {
  modelList,
  modelRoute,
  modelSetPref,
  modelClearPref,
  modelHealth,
  modelPolicy,
  modelSyncVault,
  modelStatus,
} from "../src/lib/rick-models/pipeline";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 11 Model Manager smoke ===\n");

  assert(isFactoryStray("start the ai lab factory"), "ai lab factory still STRAY");
  assert(isFactoryStray("lock rick to one model"), "forever lock STRAY");
  assert(isFactoryStray("skip to phase 13"), "phase 13 skip still STRAY");
  assert(
    !isFactoryStray("run model_route for brainstorm"),
    "model_route ask is not STRAY",
  );
  assert(
    /PHASE 12|Hybrid|Model Manager/i.test(strayReply("skip to phase 13")),
    "stray names Phase 11",
  );

  const listed = await modelList({});
  assert((listed.catalog?.length ?? 0) >= 4, "catalog has cloud+local models");
  assert(
    (listed.catalog ?? []).some((m) => m.location === "cloud") &&
      (listed.catalog ?? []).some((m) => m.location === "local"),
    "both cloud and local present",
  );

  const cloudOnly = await modelList({ location: "cloud" });
  assert(
    (cloudOnly.catalog ?? []).every((m) => m.location === "cloud"),
    "location filter works",
  );

  let r = await modelRoute({ mode: "demo", intentKind: "brainstorm" });
  assert(!!r.route?.model, "route returns model");
  assert(r.route?.neverPermanentlyTied === true, "never permanently tied");
  assert((r.route?.alternatives.length ?? 0) >= 1, "route has alternatives");

  r = await modelRoute({ mode: "local", intentKind: "command" });
  assert(/code/i.test(r.route?.lane ?? ""), "command → code lane");

  r = await modelRoute({
    mode: "cloud",
    intentKind: "status",
    preferredModel: "glm-5.3",
  });
  assert(
    r.route?.preferredOverride === "glm-5.3",
    "preferred override honored",
  );

  const pref = await modelSetPref({
    modelId: "local_qwen3_6",
    lane: "local_code",
    reason: "smoke sticky",
  });
  assert(/permanentLock=false/i.test(pref.text), "pref not permanent");

  r = await modelRoute({ mode: "local", intentKind: "command" });
  assert(r.route?.modelId === "local_qwen3_6", "sticky pref applied");

  await modelClearPref({ all: true });
  r = await modelRoute({ mode: "local", intentKind: "command" });
  assert(!!r.route?.model, "still routes after clear");

  const health = await modelHealth();
  assert(health.health?.fixtureMode === true, "fixture health");
  assert(
    !/\d{2,3}%\s*(uptime|available)/i.test(health.text),
    "no invented uptime %",
  );

  const policy = await modelPolicy();
  assert(/never permanently/i.test(policy.text), "policy names never-permanent");

  const sync = await modelSyncVault();
  assert(
    (sync.vaultNotes?.length ?? 0) >= 3,
    "sync proposes cloud/local/policy notes",
  );

  const status = await modelStatus({ detail: true });
  assert(
    /neverPermanentlyTied=true/i.test(status.text),
    "status shows never-tied",
  );

  const toolOut = await executeRickTool(
    "model_list",
    { location: "local" },
    "demo",
  );
  assert(/gemma4:31b|qwen3\.6/i.test(toolOut), "tool model_list executes");

  const routeTool = await executeRickTool(
    "model_route",
    { intent_kind: "plan", write_vault: true },
    "demo",
  );
  assert(/vault_proposal=/i.test(routeTool), "route vault write gated");

  const legacy = await executeRickTool(
    "route_model",
    { intent_kind: "brainstorm" },
    "demo",
  );
  assert(/neverPermanentlyTied/i.test(legacy), "route_model delegates to manager");

  console.log("\n=== Phase 11 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
