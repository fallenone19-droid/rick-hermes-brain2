/**
 * Phase 0/1 smoke test (no API key required).
 * Run: npm run smoke:phase0
 */
import {
  classifyIntent,
  brainstormAcceptanceReply,
  isFactoryStray,
  strayReply,
} from "../src/lib/rick-core/intent";
import { verifyCoreFoundation, formatVerify } from "../src/lib/rick-core/verify";
import {
  webResearchHook,
  listResearchQueue,
} from "../src/lib/rick-core/research";
import { remember, recall } from "../src/lib/rick-core/memory";
import { addTask, listTasks } from "../src/lib/rick-core/tasks";
import {
  requestApproval,
  listPendingApprovals,
} from "../src/lib/rick-core/approvals";
import { routeModel } from "../src/lib/rick-core/models";
import {
  listVault,
  readVaultNote,
  proposeVaultWrite,
  applyVaultWrite,
} from "../src/lib/rick-core/obsidian";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 0/1 smoke ===\n");

  const brainstorm = classifyIntent(
    "I'm thinking maybe we should make a children's story about a little robot who gets lost in space, but I don't know if that's actually a good idea.",
  );
  assert(brainstorm.kind === "brainstorm", "intent classifies brainstorm");
  assert(brainstorm.isExploratory, "brainstorm is exploratory");

  const reply = brainstormAcceptanceReply(
    "children's story about a little robot lost in space",
  );
  assert(/brainstorm/i.test(reply), "acceptance reply names brainstorm");
  assert(!/starting the book factory/i.test(reply), "does not start book factory");

  assert(
    isFactoryStray("please start the book factory"),
    "factory ask flagged as stray",
  );
  assert(
    strayReply("start the book factory").includes("STRAY"),
    "stray reply includes STRAY",
  );

  const verify = await verifyCoreFoundation();
  console.log(formatVerify(verify));
  assert(verify.ok, "verify_core PASS");

  const queued = await webResearchHook({
    query: "preschool robot story demand signals",
    lane: "books",
  });
  assert(queued.executed === false, "web research hook does not fetch");
  assert(queued.phase === "PHASE_0_STUB", "web research marked Phase 0 stub");
  const queue = await listResearchQueue();
  assert(queue.length >= 1, "research queue has entries");

  await remember({
    key: "smoke_pref",
    value: "phase0",
    scope: "user",
  });
  const recalled = await recall({ key: "smoke_pref", scope: "user" });
  assert(
    !!recalled && typeof recalled === "object" && "value" in recalled,
    "memory remember/recall works",
  );

  const task = await addTask({ title: "Phase 0 smoke task", phase: "PHASE 0" });
  const tasks = await listTasks();
  assert(tasks.some((t) => t.id === task.id), "task add/list works");

  const ap = await requestApproval({
    action: "draft plan only",
    reason: "smoke test",
  });
  const pending = await listPendingApprovals();
  assert(pending.some((p) => p.id === ap.id), "approval queue works");

  const route = routeModel({ mode: "demo", intentKind: "brainstorm" });
  assert(!!route.model, "model router returns a model");

  const coreListing = await listVault("RICK/Core");
  assert(
    coreListing.some((x) => x.includes("ACTIVE-PHASE")),
    "vault_list Core",
  );
  const active = await readVaultNote("RICK/Core/ACTIVE-PHASE.md");
  assert(/PHASE 0/i.test(active), "vault_read ACTIVE-PHASE");

  const proposal = proposeVaultWrite({
    relPath: "RICK/Logs/smoke-note.md",
    content: "# smoke\n",
    mode: "create",
  });
  const denied = await applyVaultWrite(proposal, { approved: false });
  assert(denied.ok === false, "vault write denied without approval");
  const allowed = await applyVaultWrite(
    { ...proposal, mode: "overwrite" },
    { approved: true },
  );
  assert(allowed.ok === true, "vault write allowed with approval");

  console.log("\n=== Phase 0/1 smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
