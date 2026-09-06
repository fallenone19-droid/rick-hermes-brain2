import {
  classifyIntent,
  brainstormAcceptanceReply,
  isFactoryStray,
  strayReply,
} from "@/lib/rick-core/intent";
import {
  remember,
  recall,
  loadCoreMemory,
  memoryContextBlock,
} from "@/lib/rick-core/memory";
import {
  addTask,
  listTasks,
  updateTask,
  tasksContextBlock,
} from "@/lib/rick-core/tasks";
import {
  buildPlan,
  defaultCorePlanForIntent,
  formatPlan,
} from "@/lib/rick-core/planning";
import {
  requestApproval,
  resolveApproval,
  listPendingApprovals,
  formatApproval,
} from "@/lib/rick-core/approvals";
import { routeModel } from "@/lib/rick-core/models";
import { verifyCoreFoundation, formatVerify } from "@/lib/rick-core/verify";
import { reportProgress, recentProgress } from "@/lib/rick-core/progress";
import {
  VAULT_DIRECTORIES,
  listVault,
  readVaultNote,
  proposeVaultWrite,
  applyVaultWrite,
  resolveVaultRoot,
} from "@/lib/rick-core/obsidian";
import {
  queueResearchQuestion,
  webResearchHook,
  listResearchQueue,
  formatResearchRequest,
} from "@/lib/rick-core/research";
import {
  runResearch,
  promoteQueuedResearch,
  compareNiches,
  researchRunToVaultNote,
  formatOpportunityCard,
} from "@/lib/rick-research/pipeline";
import { listSkills, readSkill } from "@/lib/skills";
import type { ProviderMode } from "@/lib/types";
import type { ApprovalLevel, TaskStatus } from "@/lib/rick-core/types";

export const RICK_CORE_TOOLS = [
  {
    type: "function",
    function: {
      name: "classify_intent",
      description:
        "Classify user intent (brainstorm vs command vs question). Use before acting.",
      parameters: {
        type: "object",
        properties: { text: { type: "string" } },
        required: ["text"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "remember",
      description: "Persist user preference, project fact, or durable fact.",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string" },
          value: { type: "string" },
          scope: {
            type: "string",
            enum: ["user", "project", "fact", "session"],
          },
          project_id: { type: "string" },
        },
        required: ["key", "value"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "recall",
      description: "Recall memory by key/scope, or dump structured memory.",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string" },
          scope: {
            type: "string",
            enum: ["user", "project", "fact", "session"],
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "task_add",
      description: "Add a Phase-aware task to Rick's task list.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          phase: { type: "string" },
          project_id: { type: "string" },
          notes: { type: "string" },
          needs_approval: { type: "boolean" },
        },
        required: ["title"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "task_list",
      description: "List Rick tasks, optionally filtered by status.",
      parameters: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["todo", "doing", "blocked", "done", "cancelled"],
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "task_update",
      description: "Update a task status/notes.",
      parameters: {
        type: "object",
        properties: {
          task_id: { type: "string" },
          status: {
            type: "string",
            enum: ["todo", "doing", "blocked", "done", "cancelled"],
          },
          notes: { type: "string" },
        },
        required: ["task_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "make_plan",
      description:
        "Create a short plan for the current ask without starting factories.",
      parameters: {
        type: "object",
        properties: {
          goal: { type: "string" },
          steps: { type: "array", items: { type: "string" } },
        },
        required: ["goal"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "request_approval",
      description: "Queue an approval gate before consequential work.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string" },
          reason: { type: "string" },
          level: { type: "integer", minimum: 0, maximum: 4 },
        },
        required: ["action", "reason"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_approvals",
      description: "List pending approval requests.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "resolve_approval",
      description: "Mark an approval approved or rejected (Michael decision).",
      parameters: {
        type: "object",
        properties: {
          approval_id: { type: "string" },
          status: { type: "string", enum: ["approved", "rejected"] },
        },
        required: ["approval_id", "status"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "route_model",
      description: "Recommend which model lane to use for this turn.",
      parameters: {
        type: "object",
        properties: { intent_kind: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "report_progress",
      description: "Log a progress event for the active phase.",
      parameters: {
        type: "object",
        properties: {
          message: { type: "string" },
          percent: { type: "number" },
        },
        required: ["message"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "verify_core",
      description: "Run Phase 0 foundation verification checks.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_skills",
      description: "List Hermes skills in this brain repo.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_skill",
      description: "Read a skill SKILL.md by id.",
      parameters: {
        type: "object",
        properties: { skill_id: { type: "string" } },
        required: ["skill_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "vault_layout",
      description: "Return the locked Obsidian vault directory layout.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "vault_list",
      description: "List files/folders under a vault-relative path (read-only).",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Relative path inside the vault, e.g. RICK/Core",
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "vault_read",
      description: "Read a markdown note from the shared Obsidian vault (read-only).",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Relative note path, e.g. RICK/Core/ACTIVE-PHASE.md",
          },
        },
        required: ["path"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "vault_propose_write",
      description:
        "Propose a vault write. Does not write until Michael approves (default read-only policy).",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
          mode: { type: "string", enum: ["create", "overwrite"] },
          approved: {
            type: "boolean",
            description: "Must be true only after Michael explicit approval.",
          },
        },
        required: ["path", "content"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "queue_research",
      description:
        "Phase 0 stub: queue a research question for Phase 2. Does not fetch the web.",
      parameters: {
        type: "object",
        properties: {
          question: { type: "string" },
          lane: { type: "string" },
        },
        required: ["question"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_research_hook",
      description:
        "Phase 0 web-research capability hook. Queues the query; live fetch is Phase 2.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          lane: { type: "string" },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_research_queue",
      description: "List research questions queued for Phase 2.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "research_run",
      description:
        "Phase 2: run the Research Engine pipeline (sources→score→recommend). Default mode=fixture. Does NOT start factories.",
      parameters: {
        type: "object",
        properties: {
          question: { type: "string" },
          lane: { type: "string" },
          mode: { type: "string", enum: ["fixture", "live", "mixed"] },
          manual_notes: { type: "string" },
          queue_id: {
            type: "string",
            description: "Optional Phase 0 queue id to mark done after run",
          },
          write_vault: {
            type: "boolean",
            description:
              "If true, propose a vault note under RICK/Research/ (still needs approved=true to write)",
          },
          approved: {
            type: "boolean",
            description: "Required true to actually write vault note",
          },
        },
        required: ["question"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "research_score",
      description:
        "Phase 2: score one niche into the locked opportunity card shape.",
      parameters: {
        type: "object",
        properties: {
          niche: { type: "string" },
          lane: { type: "string" },
          mode: { type: "string", enum: ["fixture", "live", "mixed"] },
          manual_notes: { type: "string" },
        },
        required: ["niche"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "research_compare",
      description:
        "Phase 2: compare two niches by long-term score. Does not start factories.",
      parameters: {
        type: "object",
        properties: {
          niche_a: { type: "string" },
          niche_b: { type: "string" },
          lane: { type: "string" },
          mode: { type: "string", enum: ["fixture", "live", "mixed"] },
        },
        required: ["niche_a", "niche_b"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "research_promote_queue",
      description:
        "Phase 2: promote a queued Phase 0 research question into a real research_run.",
      parameters: {
        type: "object",
        properties: {
          queue_id: { type: "string" },
          mode: { type: "string", enum: ["fixture", "live", "mixed"] },
          manual_notes: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
] as const;

export async function buildRickSystemPrompt(
  mode: ProviderMode,
): Promise<string> {
  const store = await loadCoreMemory();
  const tasks = await listTasks();
  const pending = await listPendingApprovals();
  return [
    "You are **Rick** — Michael Hall's AI manager (Hermes runtime + this brain repo).",
    "Locked plan is canon: Phase 0 Core + Phase 1 Obsidian + Phase 2 Research are in foundation. Do not start Book/Video/Coding/Etsy factories.",
    "If Michael asks to skip ahead to factories: say **STRAY**, name the active phase, return to foundation.",
    "",
    "Core duties:",
    "- Understand normal human language (brainstorm ≠ command)",
    "- Persistent memory, tasks, plans, tool use, skill loading",
    "- Model routing suggestions, verification, approvals, progress",
    "- Obsidian vault is shared state (Cloud Rick <-> Local Rick)",
    "- Research: use research_run / research_score / research_compare (Phase 2). queue_research still queues asks.",
    "- Never invent metrics — cite sources or mark confidence low",
    "- Research recommendations must NOT auto-start factories",
    "- Vault default is READ-ONLY; propose writes and wait for Michael approval",
    "",
    "Behavior rules:",
    "- Brainstorm → challenge + alternatives; never auto-start a factory",
    "- Commands that jump to Book/Video/Etsy factories → STRAY + offer research or Core-legal next step",
    "- Irreversible actions → request_approval first",
    "- Be direct, dry, practical — no butler tone",
    "",
    `Runtime mode: ${mode}`,
    memoryContextBlock(store),
    tasksContextBlock(tasks),
    pending.length
      ? `## Pending approvals\n${pending.map(formatApproval).join("\n")}`
      : "## Pending approvals\n(none)",
  ].join("\n");
}

export async function executeRickTool(
  name: string,
  args: Record<string, unknown>,
  mode: ProviderMode,
): Promise<string> {
  switch (name) {
    case "classify_intent":
      return JSON.stringify(classifyIntent(String(args.text ?? "")), null, 2);
    case "remember":
      return JSON.stringify(
        await remember({
          key: String(args.key ?? ""),
          value: String(args.value ?? ""),
          scope:
            (args.scope as "user" | "project" | "fact" | "session") ?? "fact",
          projectId:
            args.project_id != null ? String(args.project_id) : undefined,
        }),
        null,
        2,
      );
    case "recall":
      return JSON.stringify(
        await recall({
          key: args.key != null ? String(args.key) : undefined,
          scope: args.scope as
            | "user"
            | "project"
            | "fact"
            | "session"
            | undefined,
        }),
        null,
        2,
      );
    case "task_add":
      return JSON.stringify(
        await addTask({
          title: String(args.title ?? ""),
          phase: args.phase != null ? String(args.phase) : "PHASE 0",
          projectId:
            args.project_id != null ? String(args.project_id) : undefined,
          notes: args.notes != null ? String(args.notes) : undefined,
          needsApproval: Boolean(args.needs_approval),
        }),
        null,
        2,
      );
    case "task_list":
      return JSON.stringify(
        await listTasks({ status: args.status as TaskStatus | undefined }),
        null,
        2,
      );
    case "task_update":
      return JSON.stringify(
        await updateTask(String(args.task_id ?? ""), {
          status: args.status as TaskStatus | undefined,
          notes: args.notes != null ? String(args.notes) : undefined,
        }),
        null,
        2,
      );
    case "make_plan": {
      const goal = String(args.goal ?? "");
      const steps = Array.isArray(args.steps)
        ? args.steps.map(String)
        : undefined;
      const plan = steps?.length
        ? buildPlan(goal, steps)
        : defaultCorePlanForIntent("plan", goal);
      return formatPlan(plan);
    }
    case "request_approval":
      return formatApproval(
        await requestApproval({
          action: String(args.action ?? ""),
          reason: String(args.reason ?? ""),
          level:
            args.level != null
              ? (Number(args.level) as ApprovalLevel)
              : undefined,
        }),
      );
    case "list_approvals": {
      const list = await listPendingApprovals();
      return list.length
        ? list.map(formatApproval).join("\n")
        : "No pending approvals.";
    }
    case "resolve_approval": {
      const req = await resolveApproval(
        String(args.approval_id ?? ""),
        args.status as "approved" | "rejected",
      );
      return req ? formatApproval(req) : "Approval not found.";
    }
    case "route_model":
      return JSON.stringify(
        routeModel({
          mode,
          intentKind:
            args.intent_kind != null ? String(args.intent_kind) : undefined,
        }),
        null,
        2,
      );
    case "report_progress":
      return JSON.stringify(
        await reportProgress(String(args.message ?? ""), {
          percent: args.percent != null ? Number(args.percent) : undefined,
        }),
        null,
        2,
      );
    case "verify_core":
      return formatVerify(await verifyCoreFoundation());
    case "list_skills":
      return JSON.stringify(await listSkills(), null, 2);
    case "read_skill":
      return await readSkill(String(args.skill_id ?? ""));
    case "vault_layout":
      return [
        `vault_root=${resolveVaultRoot()}`,
        ...VAULT_DIRECTORIES,
      ].join("\n");
    case "vault_list":
      return JSON.stringify(
        await listVault(args.path != null ? String(args.path) : ""),
        null,
        2,
      );
    case "vault_read":
      return await readVaultNote(String(args.path ?? ""));
    case "vault_propose_write": {
      const proposal = proposeVaultWrite({
        relPath: String(args.path ?? ""),
        content: String(args.content ?? ""),
        mode: args.mode === "overwrite" ? "overwrite" : "create",
      });
      if (args.approved === true) {
        return JSON.stringify(
          await applyVaultWrite(proposal, { approved: true }),
          null,
          2,
        );
      }
      return JSON.stringify(proposal, null, 2);
    }
    case "queue_research":
      return formatResearchRequest(
        await queueResearchQuestion({
          question: String(args.question ?? ""),
          lane: args.lane != null ? String(args.lane) : undefined,
        }),
      );
    case "web_research_hook":
      return JSON.stringify(
        await webResearchHook({
          query: String(args.query ?? ""),
          lane: args.lane != null ? String(args.lane) : undefined,
        }),
        null,
        2,
      );
    case "list_research_queue":
      return JSON.stringify(await listResearchQueue(), null, 2);
    case "research_run": {
      const run = await runResearch({
        question: String(args.question ?? ""),
        lane: args.lane != null ? String(args.lane) : undefined,
        mode:
          args.mode === "live" || args.mode === "mixed" ? args.mode : "fixture",
        manualNotes:
          args.manual_notes != null ? String(args.manual_notes) : undefined,
        queueId: args.queue_id != null ? String(args.queue_id) : undefined,
      });
      const cardText = formatOpportunityCard(run.card);
      if (args.write_vault === true) {
        const slug = run.id;
        const proposal = proposeVaultWrite({
          relPath: `RICK/Research/runs/${slug}.md`,
          content: researchRunToVaultNote(run),
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${cardText}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${cardText}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return cardText;
    }
    case "research_score": {
      const run = await runResearch({
        question: String(args.niche ?? ""),
        lane: args.lane != null ? String(args.lane) : undefined,
        mode:
          args.mode === "live" || args.mode === "mixed" ? args.mode : "fixture",
        manualNotes:
          args.manual_notes != null ? String(args.manual_notes) : undefined,
      });
      return formatOpportunityCard(run.card);
    }
    case "research_compare": {
      const result = await compareNiches({
        nicheA: String(args.niche_a ?? ""),
        nicheB: String(args.niche_b ?? ""),
        lane: args.lane != null ? String(args.lane) : undefined,
        mode:
          args.mode === "live" || args.mode === "mixed" ? args.mode : "fixture",
      });
      return [
        result.comparison,
        "",
        "=== A ===",
        formatOpportunityCard(result.a),
        "",
        "=== B ===",
        formatOpportunityCard(result.b),
      ].join("\n");
    }
    case "research_promote_queue": {
      const run = await promoteQueuedResearch({
        queueId: args.queue_id != null ? String(args.queue_id) : undefined,
        mode:
          args.mode === "live" || args.mode === "mixed" ? args.mode : "fixture",
        manualNotes:
          args.manual_notes != null ? String(args.manual_notes) : undefined,
      });
      if (!run) return "No queued research requests to promote.";
      return formatOpportunityCard(run.card);
    }
    default:
      return `Unknown tool: ${name}`;
  }
}

export {
  classifyIntent,
  brainstormAcceptanceReply,
  isFactoryStray,
  strayReply,
  recentProgress,
};
