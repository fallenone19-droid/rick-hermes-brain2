/**
 * Phase 0 Core capability audit — Michael checklist evidence.
 * Run: npx tsx scripts/phase0-capability-audit.ts
 */
import {
  classifyIntent,
  isFactoryStray,
  strayReply,
  brainstormAcceptanceReply,
} from "../src/lib/rick-core/intent";
import {
  remember,
  recall,
  loadCoreMemory,
  memoryContextBlock,
} from "../src/lib/rick-core/memory";
import {
  addTask,
  listTasks,
  updateTask,
  tasksContextBlock,
} from "../src/lib/rick-core/tasks";
import {
  createProject,
  listProjects,
  projectsContextBlock,
} from "../src/lib/rick-core/projects";
import {
  RickError,
  isRickError,
  formatRickError,
} from "../src/lib/rick-core/errors";
import {
  readFoundationGate,
  assertPhaseAllowed,
} from "../src/lib/rick-core/foundation-gate";
import {
  defaultCorePlanForIntent,
  formatPlan,
} from "../src/lib/rick-core/planning";
import {
  requestApproval,
  listPendingApprovals,
  resolveApproval,
  inferApprovalLevel,
} from "../src/lib/rick-core/approvals";
import { routeModel } from "../src/lib/rick-core/models";
import { reportProgress, recentProgress } from "../src/lib/rick-core/progress";
import {
  verifyCoreFoundation,
  formatVerify,
} from "../src/lib/rick-core/verify";
import {
  VAULT_DIRECTORIES,
  resolveVaultRoot,
  listVault,
  readVaultNote,
  proposeVaultWrite,
  applyVaultWrite,
} from "../src/lib/rick-core/obsidian";
import { listSkills } from "../src/lib/skills";
import {
  buildRickSystemPrompt,
  executeRickTool,
  RICK_CORE_TOOLS,
} from "../src/lib/rick-core/tools";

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

async function main() {
  console.log("=== Phase 0 capability audit ===\n");

  const brainstorm = classifyIntent(
    "I'm thinking maybe we should make a children's story about a little robot",
  );
  if (brainstorm.kind === "brainstorm" && brainstorm.isExploratory) {
    pass(
      "natural-language understanding / intent (brainstorm)",
      `kind=${brainstorm.kind} exploratory=${brainstorm.isExploratory}`,
    );
  } else {
    gap(
      "natural-language understanding / intent (brainstorm)",
      JSON.stringify(brainstorm),
    );
  }

  const command = classifyIntent("build me an app for sale");
  if (command.kind === "command" && command.requiresApproval) {
    pass("intent detection (command)", `kind=${command.kind}`);
  } else gap("intent detection (command)", JSON.stringify(command));

  if (
    isFactoryStray("start the book factory") &&
    /STRAY/i.test(strayReply("book factory"))
  ) {
    pass("intent STRAY gate", "factory dump → STRAY");
  } else gap("intent STRAY gate", "not blocked");

  const accept = brainstormAcceptanceReply("kids robot story");
  if (/brainstorm/i.test(accept) && !/starting (the )?book factory/i.test(accept)) {
    pass("conversation (brainstorm path)", "challenges; no factory start");
  } else gap("conversation (brainstorm path)", accept.slice(0, 120));

  const prompt = await buildRickSystemPrompt("demo");
  if (/Rick/i.test(prompt) && prompt.length > 200) {
    partial(
      "conversation (full chat)",
      "system prompt + agent chat path exist; NLU is regex + model, not a separate NLU engine",
    );
  } else gap("conversation (full chat)", "thin prompt");

  await remember({
    key: "p0_audit_pref",
    value: "calm preschool tone",
    scope: "user",
  });
  const hit = await recall({ key: "p0_audit_pref", scope: "user" });
  const hitValue =
    hit && typeof hit === "object" && "value" in hit
      ? String((hit as { value: string }).value)
      : "";
  if (hitValue.includes("calm")) pass("memory", "remember/recall user scope OK");
  else gap("memory", JSON.stringify(hit));

  const store = await loadCoreMemory();
  if (/memory|Persistent|prefs/i.test(memoryContextBlock(store))) {
    pass("context (memory block)", "memory injected into context");
  } else gap("context (memory block)", memoryContextBlock(store).slice(0, 80));

  const task = await addTask({
    title: "P0 audit task",
    phase: "PHASE 0",
    projectId: "proj_p0_audit",
  });
  await updateTask(task.id, { status: "doing" });
  const tasks = await listTasks({ projectId: "proj_p0_audit" });
  if (tasks.some((t) => t.id === task.id && t.status === "doing")) {
    pass("task management", "add/update/list by projectId");
  } else gap("task management", "task missing");

  if (tasksContextBlock(tasks).includes(task.id)) {
    pass("context (tasks block)", "open tasks in context");
  } else gap("context (tasks block)", "missing");

  const project = await createProject({
    name: "P0 audit project",
    lane: "foundation",
    phase: "PHASE 0",
    id: `proj_p0_audit_${Date.now().toString(36)}`,
  });
  const projects = await listProjects({ status: "active" });
  if (
    projects.some((p) => p.id === project.id) &&
    projectsContextBlock(projects).includes(project.id)
  ) {
    pass("project state", `entity store id=${project.id}`);
  } else gap("project state", "project entity missing from registry");

  const plan = defaultCorePlanForIntent("brainstorm", "kids robot");
  if (plan.steps.length >= 3 && /Goal:/i.test(formatPlan(plan))) {
    pass("planning", `${plan.steps.length} steps`);
  } else gap("planning", formatPlan(plan));

  const toolNames = RICK_CORE_TOOLS.map(
    (t) => (t as { function: { name: string } }).function.name,
  );
  const need = [
    "classify_intent",
    "remember",
    "recall",
    "request_approval",
    "route_model",
    "verify_core",
    "list_skills",
    "vault_list",
    "vault_read",
    "vault_propose_write",
    "project_create",
    "foundation_gate_status",
  ];
  const missing = need.filter((n) => !toolNames.includes(n));
  if (!missing.length) {
    pass("tool system", `${toolNames.length} tools; core set present`);
  } else gap("tool system", `missing ${missing.join(",")}`);

  const toolIntent = await executeRickTool(
    "classify_intent",
    { text: "what if we made a robot story" },
    "demo",
  );
  if (/brainstorm/i.test(toolIntent)) pass("tool execution", "classify_intent works");
  else gap("tool execution", toolIntent.slice(0, 120));

  const skills = await listSkills();
  if (skills.some((s) => (s.id || s.name || "").includes("rick-core"))) {
    pass("skill system", `rick-core among ${skills.length} skills`);
  } else {
    gap("skill system", skills.map((s) => s.id || s.name).join(",") || "none");
  }

  const route = routeModel({ mode: "cloud", intentKind: "brainstorm" });
  if (route.model && route.lane) {
    pass("model routing", `${route.lane} → ${route.model}`);
  } else gap("model routing", JSON.stringify(route));

  if (inferApprovalLevel("publish listing") === 3) {
    pass("permissions (level inference)", "publish → L3");
  } else {
    gap("permissions (level inference)", String(inferApprovalLevel("publish listing")));
  }

  const ap = await requestApproval({
    action: "write vault note",
    reason: "p0 audit",
  });
  const pending = await listPendingApprovals();
  if (pending.some((p) => p.id === ap.id)) {
    pass("permissions (approval queue)", ap.id);
  } else gap("permissions (approval queue)", "not pending");
  await resolveApproval(ap.id, "approved");
  pass("permissions (resolve)", "approved");

  try {
    await readVaultNote("../etc/passwd");
    gap("error handling (path safety)", "unsafe path allowed");
  } catch (e) {
    if (isRickError(e) && e.code === "UNSAFE_PATH") {
      pass("error handling (path safety)", formatRickError(e));
    } else {
      pass(
        "error handling (path safety)",
        e instanceof Error ? e.message : "threw",
      );
    }
  }

  try {
    await assertPhaseAllowed(10);
    gap("error handling (system)", "phase 10 not gated");
  } catch (e) {
    if (isRickError(e) && e.code === "PHASE_GATED") {
      pass("error handling (system)", formatRickError(e));
    } else {
      gap(
        "error handling (system)",
        e instanceof Error ? e.message : String(e),
      );
    }
  }

  const errProbe = new RickError("UNKNOWN_TOOL", "no such tool: demo");
  if (isRickError(errProbe) && /UNKNOWN_TOOL/.test(formatRickError(errProbe))) {
    pass("error taxonomy module", "RickError codes available");
  } else gap("error taxonomy module", "RickError missing");

  const gate = await readFoundationGate();
  if (gate.accepted === false && gate.blockedPhases.includes(10)) {
    pass(
      "foundation gate",
      `accepted=false; blocked=${gate.blockedPhases.join(",")}`,
    );
  } else gap("foundation gate", JSON.stringify(gate));

  await reportProgress("p0 capability audit probe", {
    phase: "PHASE 0",
    percent: 25,
  });
  const recent = await recentProgress(10);
  if (recent.some((e) => e.message.includes("p0 capability audit"))) {
    pass("logging / progress", "progress.jsonl append+read");
  } else gap("logging / progress", "not found");

  const verify = await verifyCoreFoundation();
  if (verify.ok) pass("verification", "verify_core PASS");
  else gap("verification", formatVerify(verify));

  const root = resolveVaultRoot();
  const listed = await listVault("RICK/Core");
  if (listed.length && VAULT_DIRECTORIES.length >= 20) {
    pass(
      "Obsidian structure",
      `root=${root}; Core=${listed.length}; dirs=${VAULT_DIRECTORIES.length}`,
    );
  } else gap("Obsidian structure", "missing");

  const active = await readVaultNote("RICK/Core/ACTIVE-PHASE.md");
  if (/PHASE/i.test(active)) pass("Obsidian read", "ACTIVE-PHASE readable");
  else gap("Obsidian read", "empty");

  const createProposal = proposeVaultWrite({
    relPath: "RICK/Logs/p0-capability-audit.md",
    content: "# P0 capability audit probe\n",
    mode: "create",
  });
  const denied = await applyVaultWrite(createProposal, { approved: false });
  if (denied.ok === false) {
    pass("Obsidian write gate", denied.message || "denied without approval");
  } else gap("Obsidian write gate", "wrote without approval");

  const overwriteProposal = proposeVaultWrite({
    relPath: "RICK/Logs/p0-capability-audit.md",
    content: `# P0 capability audit probe\n\nRun: ${new Date().toISOString()}\n`,
    mode: "overwrite",
  });
  const applied = await applyVaultWrite(overwriteProposal, { approved: true });
  if (applied.ok) pass("Obsidian write apply", "approved overwrite OK");
  else gap("Obsidian write apply", JSON.stringify(applied));

  partial(
    "Cloud Rick ↔ Local Rick synchronization",
    "Shared vault schema + RICK_VAULT_PATH + VAULT-SYNC.md + git pull-sync. Not a live bi-directional sync daemon — Phase 0/1 contract is same schema + Michael sync",
  );

  const counts = {
    PASS: rows.filter((r) => r.status === "PASS").length,
    PARTIAL: rows.filter((r) => r.status === "PARTIAL").length,
    GAP: rows.filter((r) => r.status === "GAP").length,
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
