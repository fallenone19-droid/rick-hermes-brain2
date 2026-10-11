import {
  classifyIntent,
  brainstormAcceptanceReply,
  isFactoryStray,
  strayReply,
} from "@/lib/rick-core/intent";
import {
  remember,
  recall,
  memoryContextBlock,
} from "@/lib/rick-core/memory";
import {
  addTask,
  listTasks,
  updateTask,
  tasksContextBlock,
} from "@/lib/rick-core/tasks";
import {
  createProject,
  listProjects,
  getProject,
  projectsContextBlock,
} from "@/lib/rick-core/projects";
import {
  RickError,
} from "@/lib/rick-core/errors";
import {
  readFoundationGate,
  assertPhaseAllowed,
  acceptFoundation,
} from "@/lib/rick-core/foundation-gate";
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
import {
  bookDiscoverStart,
  bookDiscoverAnswer,
  bookMarket,
  bookOpportunity,
  bookChallenge,
  bookStatus,
  bookMarketResearchTool,
  bookConceptGenerateTool,
  bookConceptCompareTool,
  bookConceptRefineTool,
  bookConceptSelectTool,
  bookAuthorInterviewStartTool,
  bookAuthorInterviewAnswerTool,
  bookBrainstormTool,
  bookBlueprintGenerateTool,
  bookBlueprintRefineTool,
  bookBlueprintVerifyTool,
  bookBlueprintApproveTool,
  bookBlueprintStatusTool,
  bookBibleGenerateTool,
  bookBibleStatusTool,
  bookBibleVerifyTool,
  bookBibleApproveTool,
  bookCanonQueryTool,
  bookContinuityCheckTool,
  bookTimelineQueryTool,
  bookThreadQueryTool,
  bookRetconProposeTool,
  bookRetconApproveTool,
  bookContextBuildTool,
  bookSceneDraftTool,
  bookSceneVerifyTool,
  bookSceneRepairTool,
  bookSceneAcceptTool,
  bookSceneRejectTool,
  bookChapterDraftTool,
  bookChapterVerifyTool,
  bookChapterRepairTool,
  bookChapterAcceptTool,
  bookDraftingStatusTool,
  bookDraftingContextTool,
  bookBible,
  bookEditorial,
  bookEditorialRunTool,
  bookEditorialStatusTool,
  bookEditProposeTool,
  bookEditVerifyTool,
  bookEditAcceptTool,
  bookEditRejectTool,
  bookChapterEditTool,
  bookSceneEditTool,
  bookLineEditTool,
  bookCopyEditTool,
  bookDialogueEditTool,
  bookPacingReviewTool,
} from "@/lib/rick-books/pipeline";
import type { CanonImpact, EditType } from "@/lib/rick-books/stage5-contracts";
import {
  orchestratorStatus,
  orchestratorNext,
  runOrchestrator,
} from "@/lib/rick-dev-orchestrator";
import { stage4PublishDisabledMessage } from "@/lib/rick-books/verification";
import {
  videoDiscoverStart,
  videoDiscoverAnswer,
  videoResearch,
  videoNiche,
  videoFormat,
  videoConcept,
  videoScript,
  videoCharacters,
  videoScenes,
  videoStoryboard,
  videoAssets,
  videoClips,
  videoAudio,
  videoEdit,
  videoQc,
  videoCompliance,
  videoPackage,
  videoStatus,
} from "@/lib/rick-video/pipeline";
import {
  repurposeStart,
  repurposeAnalyze,
  repurposeShorts,
  repurposeTiktok,
  repurposeFacebook,
  repurposeQuotes,
  repurposeBlog,
  repurposeEmail,
  repurposePinterest,
  repurposePackage,
  repurposeCompliance,
  repurposeStatus,
} from "@/lib/rick-repurpose/pipeline";
import {
  codeStart,
  codeRequirements,
  codeMarket,
  codeCompetitors,
  codeSpec,
  codeUx,
  codeArchitecture,
  codeDb,
  codeBackend,
  codeFrontend,
  codeAi,
  codeTest,
  codeSecurity,
  codeDeploy,
  codeMonitor,
  codeLoop,
  codeStatus,
} from "@/lib/rick-coding/pipeline";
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
} from "@/lib/rick-websites/pipeline";
import {
  etsyStart,
  etsyResearch,
  etsyEvaluate,
  etsyDesign,
  etsyCreate,
  etsyMockups,
  etsyListing,
  etsySeo,
  etsyMarketing,
  etsyPublish,
  etsyMonitor,
  etsyImprove,
  etsyStatus,
} from "@/lib/rick-etsy/pipeline";
import {
  oppStart,
  oppScan,
  oppCollect,
  oppScore,
  oppRank,
  oppChallenge,
  oppExperiment,
  oppDashboard,
  oppTrack,
  oppStatus,
} from "@/lib/rick-opportunity/pipeline";
import { oppLiveResearch } from "@/lib/rick-opportunity/live-research";
import { runTrendAnalysis } from "@/lib/rick-trend/engine";
import {
  analyzeBookGenreTrends,
  analyzeVideoTopicTrends,
  analyzeEtsyThemeTrends,
  formatBusinessStrategyTrendBrief,
} from "@/lib/rick-trend/consumers";
import {
  runOpportunityScout,
  getScoutStatus,
  pauseOpportunityScout,
  enableOpportunityScout,
  listAttention,
  listScoutEvents,
} from "@/lib/rick-scout";
import {
  captureExpectationFromValidation,
  ingestOutcome,
  processFeedback,
  getFeedbackDashboardSnapshot,
  getOpportunityFeedbackHistory,
  listFeedbackEvents,
  formatStrategyFeedbackBrief,
  getProfile,
  projectFeedbackProfile,
} from "@/lib/rick-feedback";
import {
  executeLocal,
  runCodingAcceptanceScenario,
  getExecutionDashboardSnapshot,
  listRecentExecutions,
  listExecutionEvents,
  classifyCommand,
} from "@/lib/rick-execution";
import {
  buildGreenfieldTaskTracker,
  getSoftwareFactoryDashboard,
  listSoftwareProjects,
  getSoftwareProject,
  resumeSoftwareProject,
} from "@/lib/rick-software-factory";
import {
  runSoftwareVerification,
  getVerificationDashboard,
  getVerificationStatus,
  listVerificationEvents,
} from "@/lib/rick-software-verification";
import {
  createAndAssignWorkerTask,
  acceptWorkerResult,
  getWorkersDashboard,
  listWorkersRead,
  listWorkerTasksRead,
  getWorkerTaskRead,
  pauseWorkerAssignments,
  resumeWorkerAssignments,
} from "@/lib/rick-workers";
import {
  recordMetric,
  createBusinessSnapshot,
  getAnalyticsDashboard,
  formatSnapshotReport,
  getBusinessSnapshotRead,
} from "@/lib/rick-analytics";
import {
  syncControlDeckAnalytics,
  getControlDeckStatus,
  getControlDeckBusinessSnapshot,
} from "@/lib/rick-control-deck-analytics";
import {
  ailabStart,
  ailabProblem,
  ailabResearch,
  ailabRequirements,
  ailabModel,
  ailabData,
  ailabApproach,
  ailabTrainPlan,
  ailabEvaluate,
  ailabDeployPlan,
  ailabMonitor,
  ailabStatus,
} from "@/lib/rick-ailab/pipeline";
import {
  modelList,
  modelRoute,
  modelSetPref,
  modelClearPref,
  modelHealth,
  modelPolicy,
  modelSyncVault,
  modelStatus,
} from "@/lib/rick-models/pipeline";
import {
  hybridClassify,
  hybridRoute,
  hybridPolicy,
  hybridSyncVault,
  hybridStatus,
} from "@/lib/rick-hybrid/pipeline";
import {
  autonomyLevels,
  autonomyRecommend,
  autonomySet,
  autonomyGate,
  autonomyEscalate,
  autonomyPolicy,
  autonomySyncVault,
  autonomyStatus,
} from "@/lib/rick-autonomy/pipeline";
import { executeToolWithPolicy } from "@/lib/rick-autonomy/enforcement";
import {
  grantToolApproval,
  listToolApprovals,
} from "@/lib/rick-autonomy/action-approvals";
import { getToolConsequenceDescriptor } from "@/lib/rick-autonomy/consequence";
import {
  detectHostEnvironment,
  scanLocalListeners,
  formatExposureReport,
  proposeFirewallPlan,
  validateFirewallPlan,
  approveFirewallPlan,
  applyFirewallPlan,
  verifyFirewallPlan,
  rollbackFirewallPlan,
  securityStatusSnapshot,
  recordSecurityEvent,
  reviewProcessIsolation,
  runSecurityHealthCheck,
  formatSecurityHealth,
  canActivateProvider,
  getBraveProviderStatus,
  evaluateBraveActivationGate,
  loadLockdownState,
  enterLockdown,
  exitLockdown,
  lockdownBlocksProviderEgress,
  detectFirewallBackend,
  loadEnforcementState,
  hardenSensitivePermissions,
} from "@/lib/rick-cyber";
import {
  learnRecord,
  learnMeasure,
  learnLesson,
  learnStrategy,
  learnNext,
  learnPolicy,
  learnSyncVault,
  learnStatus,
} from "@/lib/rick-learn/pipeline";
import {
  commandProjects,
  commandIntel,
  commandRecommend,
  commandBrief,
  commandPolicy,
  commandSyncVault,
  commandStatus,
} from "@/lib/rick-command/pipeline";
import { listSkills, readSkill } from "@/lib/skills";
import type { ProviderMode } from "@/lib/types";
import type { ApprovalLevel, ModelLane, TaskStatus } from "@/lib/rick-core/types";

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
      name: "project_create",
      description: "Create a first-class Rick project entity (Phase 0 project state).",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          lane: { type: "string" },
          phase: { type: "string" },
          summary: { type: "string" },
          project_id: { type: "string" },
        },
        required: ["name"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "project_list",
      description: "List Rick projects, optionally filtered by status/lane.",
      parameters: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["active", "paused", "done", "archived"],
          },
          lane: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "project_get",
      description: "Get one Rick project by id.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "foundation_gate_status",
      description:
        "Show whether Michael has accepted Phases 0–9 foundation (Phase 10+ unlock gate).",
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
      description:
        "Phase 0/11: recommend which model lane to use (delegates to Model Manager).",
      parameters: {
        type: "object",
        properties: {
          intent_kind: { type: "string" },
          preferred_model: { type: "string" },
          task_hint: { type: "string" },
        },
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
  {
    type: "function",
    function: {
      name: "book_discover",
      description:
        "Phase 3 Book Intelligence: start a project or answer one discovery question. Not a whole-book factory.",
      parameters: {
        type: "object",
        properties: {
          seed_idea: { type: "string" },
          lane: { type: "string" },
          project_id: { type: "string" },
          question_id: { type: "string" },
          answer: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_market",
      description: "Phase 3: run market research for a book project via Research Engine.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          mode: { type: "string", enum: ["fixture", "live", "mixed"] },
          manual_notes: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_opportunity",
      description: "Phase 3: score book concepts for a project.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_challenge",
      description: "Phase 3: pressure-test the top book concept (brainstorm mode).",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_blueprint",
      description:
        "Retired legacy path — use book_blueprint_generate after author interview (Stage 2).",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_bible",
      description:
        "Books Stage 3: legacy alias → book_bible_status / book_bible_generate. No prose.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_chapter_draft",
      description:
        "Books Stage 4: draft chapter scenes under READY_FOR_DRAFTING_FACTORY bible, then assemble. Draft ≠ canon. No publish/KDP.",
      parameters: {
        type: "object",
        properties: {
          bible_id: { type: "string" },
          chapter_number: { type: "integer", minimum: 1 },
          scene_ids: { type: "array", items: { type: "string" } },
          writer_worker_id: { type: "string" },
          idempotency_key: { type: "string" },
          write_vault: { type: "boolean" },
        },
        required: ["bible_id", "chapter_number"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_editorial",
      description:
        "Legacy alias — Books Stage 5 Editorial System is live. Returns guidance pointing to book_editorial_run / book_editorial_status / book_edit_propose / book_edit_verify / book_edit_accept / book_edit_reject. Publish/KDP still DISABLED.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          chapter_number: { type: "integer", minimum: 1 },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_editorial_run",
      description:
        "Books Stage 5: start an editorial run on a Book Bible. EDITORIAL CHANGES != CANON AUTOMATICALLY. No publish/KDP.",
      parameters: {
        type: "object",
        properties: {
          bible_id: { type: "string" },
          layers: { type: "array", items: { type: "string" } },
          manuscript_version: { type: "number" },
        },
        required: ["bible_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_editorial_status",
      description:
        "Books Stage 5: editorial run/proposal status (read-only). Accepts an editorial run id or a bible id.",
      parameters: {
        type: "object",
        properties: {
          run_or_bible_id: { type: "string" },
        },
        required: ["run_or_bible_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_edit_propose",
      description:
        "Books Stage 5: propose an edit within an editorial run. Never mutates canon. DRAFT -> EDIT PROPOSAL -> VERIFY -> ACCEPT -> CANON UPDATE.",
      parameters: {
        type: "object",
        properties: {
          run_id: { type: "string" },
          type: {
            type: "string",
            enum: [
              "DEVELOPMENTAL",
              "STRUCTURAL",
              "SCENE",
              "LINE",
              "COPY",
              "DIALOGUE",
              "PACING",
              "CONTINUITY",
              "STYLE",
              "FACTUAL",
            ],
          },
          reason: { type: "string" },
          before_text: { type: "string" },
          after_text: { type: "string" },
          chapter_number: { type: "integer", minimum: 1 },
          scene_id: { type: "string" },
          scene_draft_id: { type: "string" },
          chapter_draft_id: { type: "string" },
          editor_worker_id: { type: "string" },
          canon_impact: {
            type: "string",
            enum: ["NONE", "LOW", "MEDIUM", "HIGH"],
          },
          confidence: { type: "number" },
        },
        required: ["run_id", "type", "reason", "before_text", "after_text", "editor_worker_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_edit_verify",
      description:
        "Books Stage 5: independent verification of an edit proposal. Never mutates canon. No self-approve (verifier != editor).",
      parameters: {
        type: "object",
        properties: {
          proposal_id: { type: "string" },
          verifier_worker_id: { type: "string" },
        },
        required: ["proposal_id", "verifier_worker_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_edit_accept",
      description:
        "Books Stage 5: accept a VERIFIED edit proposal. Only ACCEPTED mutates canon via EDITORIAL_ACCEPTANCE. Michael/operator gated.",
      parameters: {
        type: "object",
        properties: {
          proposal_id: { type: "string" },
          michael_approval: { type: "boolean" },
        },
        required: ["proposal_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_edit_reject",
      description:
        "Books Stage 5: reject an edit proposal. Preserves the proposal; never mutates canon.",
      parameters: {
        type: "object",
        properties: {
          proposal_id: { type: "string" },
          reason: { type: "string" },
        },
        required: ["proposal_id", "reason"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_chapter_edit",
      description:
        "Books Stage 5: propose a STRUCTURAL edit for a chapter. Never mutates canon until accepted.",
      parameters: {
        type: "object",
        properties: {
          run_id: { type: "string" },
          reason: { type: "string" },
          before_text: { type: "string" },
          after_text: { type: "string" },
          chapter_number: { type: "integer", minimum: 1 },
          scene_id: { type: "string" },
          scene_draft_id: { type: "string" },
          chapter_draft_id: { type: "string" },
          editor_worker_id: { type: "string" },
          canon_impact: {
            type: "string",
            enum: ["NONE", "LOW", "MEDIUM", "HIGH"],
          },
          confidence: { type: "number" },
        },
        required: ["run_id", "reason", "before_text", "after_text", "editor_worker_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_scene_edit",
      description:
        "Books Stage 5: propose a SCENE-level edit. Never mutates canon until accepted.",
      parameters: {
        type: "object",
        properties: {
          run_id: { type: "string" },
          reason: { type: "string" },
          before_text: { type: "string" },
          after_text: { type: "string" },
          chapter_number: { type: "integer", minimum: 1 },
          scene_id: { type: "string" },
          scene_draft_id: { type: "string" },
          chapter_draft_id: { type: "string" },
          editor_worker_id: { type: "string" },
          canon_impact: {
            type: "string",
            enum: ["NONE", "LOW", "MEDIUM", "HIGH"],
          },
          confidence: { type: "number" },
        },
        required: ["run_id", "reason", "before_text", "after_text", "editor_worker_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_line_edit",
      description:
        "Books Stage 5: propose a LINE-level edit. Never mutates canon until accepted.",
      parameters: {
        type: "object",
        properties: {
          run_id: { type: "string" },
          reason: { type: "string" },
          before_text: { type: "string" },
          after_text: { type: "string" },
          chapter_number: { type: "integer", minimum: 1 },
          scene_id: { type: "string" },
          scene_draft_id: { type: "string" },
          chapter_draft_id: { type: "string" },
          editor_worker_id: { type: "string" },
          canon_impact: {
            type: "string",
            enum: ["NONE", "LOW", "MEDIUM", "HIGH"],
          },
          confidence: { type: "number" },
        },
        required: ["run_id", "reason", "before_text", "after_text", "editor_worker_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_copy_edit",
      description:
        "Books Stage 5: propose a COPY edit (grammar/clarity). Never mutates canon until accepted.",
      parameters: {
        type: "object",
        properties: {
          run_id: { type: "string" },
          reason: { type: "string" },
          before_text: { type: "string" },
          after_text: { type: "string" },
          chapter_number: { type: "integer", minimum: 1 },
          scene_id: { type: "string" },
          scene_draft_id: { type: "string" },
          chapter_draft_id: { type: "string" },
          editor_worker_id: { type: "string" },
          canon_impact: {
            type: "string",
            enum: ["NONE", "LOW", "MEDIUM", "HIGH"],
          },
          confidence: { type: "number" },
        },
        required: ["run_id", "reason", "before_text", "after_text", "editor_worker_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_dialogue_edit",
      description:
        "Books Stage 5: propose a DIALOGUE edit. Never mutates canon until accepted.",
      parameters: {
        type: "object",
        properties: {
          run_id: { type: "string" },
          reason: { type: "string" },
          before_text: { type: "string" },
          after_text: { type: "string" },
          chapter_number: { type: "integer", minimum: 1 },
          scene_id: { type: "string" },
          scene_draft_id: { type: "string" },
          chapter_draft_id: { type: "string" },
          editor_worker_id: { type: "string" },
          canon_impact: {
            type: "string",
            enum: ["NONE", "LOW", "MEDIUM", "HIGH"],
          },
          confidence: { type: "number" },
        },
        required: ["run_id", "reason", "before_text", "after_text", "editor_worker_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_pacing_review",
      description:
        "Books Stage 5: propose a PACING edit/review. Never mutates canon until accepted.",
      parameters: {
        type: "object",
        properties: {
          run_id: { type: "string" },
          reason: { type: "string" },
          before_text: { type: "string" },
          after_text: { type: "string" },
          chapter_number: { type: "integer", minimum: 1 },
          scene_id: { type: "string" },
          scene_draft_id: { type: "string" },
          chapter_draft_id: { type: "string" },
          editor_worker_id: { type: "string" },
          canon_impact: {
            type: "string",
            enum: ["NONE", "LOW", "MEDIUM", "HIGH"],
          },
          confidence: { type: "number" },
        },
        required: ["run_id", "reason", "before_text", "after_text", "editor_worker_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_publish_package",
      description: "DISABLED — no KDP/publish packaging.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_compliance",
      description: "DISABLED — KDP/retailer actions DISABLED.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_status",
      description: "Books status — Stage 1 concepts + Stage 2 interview/blueprint.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_market_research",
      description:
        "Books Stage 1: market research + ranked concepts from natural-language intent. No manuscript.",
      parameters: {
        type: "object",
        properties: {
          intent: { type: "string" },
          seed_idea: { type: "string" },
          mode: { type: "string", enum: ["fixture", "live", "mixed"] },
          count: { type: "integer", minimum: 3, maximum: 7 },
        },
        required: ["intent"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_concept_generate",
      description: "Books Stage 1: generate 3–7 book concepts from evidence.",
      parameters: {
        type: "object",
        properties: {
          intent: { type: "string" },
          seed_idea: { type: "string" },
          count: { type: "integer", minimum: 3, maximum: 7 },
          mode: { type: "string", enum: ["fixture", "live", "mixed"] },
        },
        required: ["intent"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_concept_compare",
      description: "Books Stage 1: compare concepts with visible commercial/creative tradeoffs.",
      parameters: {
        type: "object",
        properties: {
          concept_ids: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_concept_refine",
      description:
        "Books Stage 1: refine a concept from brainstorm feedback (new version; history preserved).",
      parameters: {
        type: "object",
        properties: {
          concept_id: { type: "string" },
          feedback: { type: "string" },
        },
        required: ["concept_id", "feedback"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_concept_select",
      description:
        "Books Stage 1: select/reject/defer a concept. Selection → READY_FOR_AUTHOR_INTERVIEW only.",
      parameters: {
        type: "object",
        properties: {
          concept_id: { type: "string" },
          decision: {
            type: "string",
            enum: [
              "SELECTED",
              "REJECTED",
              "DEFERRED",
              "APPROVED_FOR_AUTHOR_INTERVIEW",
            ],
          },
          reason: { type: "string" },
          feedback: { type: "string" },
        },
        required: ["concept_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_author_interview_start",
      description:
        "Books Stage 2: start or resume adaptive author interview from SelectedBookConcept.",
      parameters: {
        type: "object",
        properties: { concept_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_author_interview_answer",
      description:
        "Books Stage 2: answer interview / natural-language decisions (Make it darker, no romance, etc.).",
      parameters: {
        type: "object",
        properties: {
          interview_id: { type: "string" },
          concept_id: { type: "string" },
          text: { type: "string" },
        },
        required: ["text"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_brainstorm",
      description: "Books Stage 2: brainstorm planning options with tradeoffs (no manuscript).",
      parameters: {
        type: "object",
        properties: { concept_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_blueprint_generate",
      description:
        "Books Stage 2: generate structured Book Blueprint from interview. No chapter prose.",
      parameters: {
        type: "object",
        properties: {
          interview_id: { type: "string" },
          concept_id: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_blueprint_refine",
      description: "Books Stage 2: refine blueprint (new version; prior retained).",
      parameters: {
        type: "object",
        properties: {
          blueprint_id: { type: "string" },
          feedback: { type: "string" },
        },
        required: ["blueprint_id", "feedback"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_blueprint_verify",
      description: "Books Stage 2: independent blueprint verification + red-team.",
      parameters: {
        type: "object",
        properties: { blueprint_id: { type: "string" } },
        required: ["blueprint_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_blueprint_approve",
      description:
        "Books Stage 2: Michael approval → READY_FOR_BOOK_BIBLE. Does not draft manuscript.",
      parameters: {
        type: "object",
        properties: {
          blueprint_id: { type: "string" },
          reason: { type: "string" },
        },
        required: ["blueprint_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_blueprint_status",
      description: "Books Stage 2: interview + blueprint status.",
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
      name: "book_bible_generate",
      description:
        "Books Stage 3: generate Book Bible + continuity memory from READY_FOR_BOOK_BIBLE blueprint. No prose.",
      parameters: {
        type: "object",
        properties: { blueprint_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_bible_status",
      description: "Books Stage 3: Book Bible / continuity status.",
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
      name: "book_bible_verify",
      description:
        "Books Stage 3: independent continuity verification + red-team (no self-certify).",
      parameters: {
        type: "object",
        properties: { bible_id: { type: "string" } },
        required: ["bible_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_bible_approve",
      description:
        "Books Stage 3: Michael approval → READY_FOR_DRAFTING_FACTORY. Does not draft chapters.",
      parameters: {
        type: "object",
        properties: {
          bible_id: { type: "string" },
          reason: { type: "string" },
        },
        required: ["bible_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_canon_query",
      description: "Books Stage 3: query canonical facts (canonical store wins).",
      parameters: {
        type: "object",
        properties: {
          bible_id: { type: "string" },
          query: { type: "string" },
        },
        required: ["bible_id", "query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_continuity_check",
      description: "Books Stage 3: run continuity contradiction checks (no autofix).",
      parameters: {
        type: "object",
        properties: { bible_id: { type: "string" } },
        required: ["bible_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_timeline_query",
      description: "Books Stage 3: query canonical timeline.",
      parameters: {
        type: "object",
        properties: { bible_id: { type: "string" } },
        required: ["bible_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_thread_query",
      description: "Books Stage 3: query plot threads + setup/payoff.",
      parameters: {
        type: "object",
        properties: { bible_id: { type: "string" } },
        required: ["bible_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_retcon_propose",
      description:
        "Books Stage 3: propose retcon with impact analysis (canon unchanged until approve).",
      parameters: {
        type: "object",
        properties: {
          bible_id: { type: "string" },
          target_fact_id: { type: "string" },
          new_value: { type: "string" },
          reason: { type: "string" },
        },
        required: ["bible_id", "target_fact_id", "new_value", "reason"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_retcon_approve",
      description: "Books Stage 3: approve/reject retcon. Only approved retcons alter canon.",
      parameters: {
        type: "object",
        properties: {
          bible_id: { type: "string" },
          retcon_id: { type: "string" },
          approve: { type: "boolean" },
        },
        required: ["bible_id", "retcon_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_context_build",
      description:
        "Books Stage 3: build DraftingContextPackage for a chapter/scene (no prose).",
      parameters: {
        type: "object",
        properties: {
          bible_id: { type: "string" },
          chapter_number: { type: "number" },
          scene_id: { type: "string" },
        },
        required: ["bible_id", "chapter_number"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_scene_draft",
      description:
        "Books Stage 4: draft a scene from READY_FOR_DRAFTING_FACTORY bible. DRAFT != CANON. No publish/KDP.",
      parameters: {
        type: "object",
        properties: {
          bible_id: { type: "string" },
          chapter_number: { type: "number" },
          scene_id: { type: "string" },
          inject: { type: "array", items: { type: "string" } },
          writer_worker_id: { type: "string" },
          idempotency_key: { type: "string" },
        },
        required: ["bible_id", "chapter_number"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_scene_verify",
      description:
        "Books Stage 4: independent verification of a scene draft (no canon mutate).",
      parameters: {
        type: "object",
        properties: {
          scene_draft_id: { type: "string" },
          verifier_worker_id: { type: "string" },
        },
        required: ["scene_draft_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_scene_repair",
      description: "Books Stage 4: bounded repair of a scene draft (writer).",
      parameters: {
        type: "object",
        properties: {
          scene_draft_id: { type: "string" },
          writer_worker_id: { type: "string" },
          max_repairs: { type: "number" },
        },
        required: ["scene_draft_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_scene_accept",
      description:
        "Books Stage 4: accept verified scene into canon (ACCEPTED_CANON). Michael-gated.",
      parameters: {
        type: "object",
        properties: {
          scene_draft_id: { type: "string" },
          michael_approval: { type: "boolean" },
        },
        required: ["scene_draft_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_scene_reject",
      description: "Books Stage 4: reject scene draft; does not mutate canon.",
      parameters: {
        type: "object",
        properties: {
          scene_draft_id: { type: "string" },
          reason: { type: "string" },
        },
        required: ["scene_draft_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_chapter_verify",
      description: "Books Stage 4: verify assembled chapter draft independently.",
      parameters: {
        type: "object",
        properties: {
          chapter_draft_id: { type: "string" },
          verifier_worker_id: { type: "string" },
        },
        required: ["chapter_draft_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_chapter_repair",
      description: "Books Stage 4: bounded chapter repair (writer).",
      parameters: {
        type: "object",
        properties: {
          chapter_draft_id: { type: "string" },
          writer_worker_id: { type: "string" },
        },
        required: ["chapter_draft_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_chapter_accept",
      description:
        "Books Stage 4: accept verified chapter into canon. Michael-gated.",
      parameters: {
        type: "object",
        properties: {
          chapter_draft_id: { type: "string" },
          michael_approval: { type: "boolean" },
        },
        required: ["chapter_draft_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_drafting_status",
      description: "Books Stage 4: drafting factory status (read-only).",
      parameters: {
        type: "object",
        properties: { bible_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_drafting_context",
      description: "Books Stage 4: drafting context package view.",
      parameters: {
        type: "object",
        properties: {
          bible_id: { type: "string" },
          chapter_number: { type: "number" },
          scene_id: { type: "string" },
        },
        required: ["bible_id", "chapter_number"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "dev_orchestrator_status",
      description:
        "Development Orchestrator: roadmap/checkpoint status. Does not start stages or unlock spend/publish.",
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
      name: "dev_orchestrator_next",
      description: "Development Orchestrator: show next APPROVED stage (read-only).",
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
      name: "dev_orchestrator_run",
      description:
        "Development Orchestrator: run next/approved stage with default maxStages=1. Does not bypass runtime safety.",
      parameters: {
        type: "object",
        properties: {
          stage_id: { type: "string" },
          max_stages: { type: "number" },
          fixture: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_discover",
      description:
        "Phase 4 Video Intelligence: start a project or answer one discovery question. Not a one-shot long render.",
      parameters: {
        type: "object",
        properties: {
          seed_idea: { type: "string" },
          lane: { type: "string" },
          project_id: { type: "string" },
          question_id: { type: "string" },
          answer: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_research",
      description: "Phase 4: market research for a video project via Research Engine.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          mode: { type: "string", enum: ["fixture", "live", "mixed"] },
          manual_notes: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_niche",
      description: "Phase 4: score video niches for a project.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_format",
      description: "Phase 4: choose format with scene-count plan (never one-shot longform).",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_concept",
      description: "Phase 4: build episode concept with one-shot ban.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_script",
      description: "Phase 4: beat sheet for scene assembly (not a 30-min teleplay dump).",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_characters",
      description: "Phase 4: define original characters (no knockoff kids IPs).",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_scenes",
      description:
        "Phase 4 CRITICAL: break episode into many short regenerable scenes (≤45s). Refuses one-shot long plans.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_storyboard",
      description: "Phase 4: storyboard frames per scene.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_assets",
      description: "Phase 4: asset list for characters/bg/vo/music.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_clips",
      description: "Phase 4: one regenerable clip plan per scene.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_audio",
      description: "Phase 4: VO/music/SFX plan (kids-safe flags).",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_edit",
      description: "Phase 4: assembly order + shorts cuts from scenes.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_qc",
      description: "Phase 4: QC including multi-scene / no-one-shot checks.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_compliance",
      description: "Phase 4: YPP/Made-for-Kids compliance checklist. Does not auto-publish.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_package",
      description: "Phase 4: long + shorts package outline.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "video_status",
      description: "Phase 4: list video projects or show one project status.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_start",
      description:
        "Phase 5: start Content Repurposing from title+summary or an existing video_project_id.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          summary: { type: "string" },
          video_project_id: { type: "string" },
          audience: { type: "string" },
          kids_safe: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_analyze",
      description: "Phase 5: extract hooks, beats, quotes, CTA from the source.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_shorts",
      description: "Phase 5: YouTube Shorts cut list from source beats.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_tiktok",
      description: "Phase 5: TikTok cut list.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_facebook",
      description: "Phase 5: Facebook / community posts.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_quotes",
      description: "Phase 5: quote card set.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_blog",
      description: "Phase 5: blog outline from the source.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_email",
      description: "Phase 5: email outline.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_pinterest",
      description: "Phase 5: Pinterest pin set.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_package",
      description:
        "Phase 5: master multi-channel package. Optional vault propose under VIDEOS/Repurpose/.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_compliance",
      description:
        "Phase 5: publish-gate checklist. Never auto-posts.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "repurpose_status",
      description: "Phase 5: list repurpose projects or show one status.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_start",
      description: "Phase 6: start a Coding Intelligence project from a seed idea.",
      parameters: {
        type: "object",
        properties: {
          seed_idea: { type: "string" },
          lane: { type: "string" },
        },
        required: ["seed_idea"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_requirements",
      description: "Phase 6: derive must/should/could requirements.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_market",
      description: "Phase 6: market read for the software idea.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_competitors",
      description: "Phase 6: competitor notes and gaps.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_spec",
      description: "Phase 6: product/engineering spec (+ optional vault propose).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_ux",
      description: "Phase 6: UX flows and screens outline.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_architecture",
      description: "Phase 6: architecture outline (+ optional vault propose).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_db",
      description: "Phase 6: data model / migrations outline.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_backend",
      description: "Phase 6: backend module/interface plan.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_frontend",
      description: "Phase 6: frontend module/interface plan.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_ai",
      description: "Phase 6: optional AI layer plan (model-router friendly).",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_test",
      description: "Phase 6: unit/integration/e2e test plan (+ optional vault propose).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_security",
      description: "Phase 6: security checklist (not auto-green for ship).",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_deploy",
      description: "Phase 6: deploy plan only — never auto-deploys.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_monitor",
      description: "Phase 6: monitoring / alert plan.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_loop",
      description:
        "Phase 6 critical: write→run→test→inspect→fix→retest loop report (+ optional vault propose).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "code_status",
      description: "Phase 6: list coding projects or show one status.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },

  {
    type: "function",
    function: {
      name: "site_start",
      description: "Phase 7: start Website Intelligence from a seed idea.",
      parameters: {
        type: "object",
        properties: {
          seed_idea: { type: "string" },
          lane: { type: "string" },
        },
        required: ["seed_idea"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_brief",
      description: "Phase 7: goal/audience/offer brief.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_type",
      description: "Phase 7: choose landing/saas/ecommerce/blog/portfolio/webapp/dashboard.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_ia",
      description: "Phase 7: information architecture / pages / nav.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_ux",
      description: "Phase 7: UX flows and screens.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_design",
      description: "Phase 7: visual direction + tokens + components.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_content",
      description: "Phase 7: homepage headline/sections/CTA (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_stack",
      description: "Phase 7: FE/BE/data/hosting plan.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_api",
      description: "Phase 7: API resources/endpoints outline.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_auth",
      description: "Phase 7: auth providers/roles/rules.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_payments",
      description: "Phase 7: payments plan (or none).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_admin",
      description: "Phase 7: admin panels / ops jobs.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_build",
      description: "Phase 7: build milestones (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_test",
      description: "Phase 7: unit/e2e/a11y test plan.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_launch",
      description: "Phase 7: launch checklist — never auto-publishes.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_maintain",
      description: "Phase 7: maintenance cadence (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "site_status",
      description: "Phase 7: list website projects or show one.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_start",
      description: "Phase 8: start Etsy Business Engine from a seed idea.",
      parameters: {
        type: "object",
        properties: {
          seed_idea: { type: "string" },
          lane: { type: "string" },
        },
        required: ["seed_idea"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_research",
      description: "Phase 8: niche research (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_evaluate",
      description: "Phase 8: go/caution/no-go evaluation.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_design",
      description: "Phase 8: product concept (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_create",
      description: "Phase 8: production / create plan.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_mockups",
      description: "Phase 8: mockup shot plan.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_listing",
      description: "Phase 8: listing draft (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_seo",
      description: "Phase 8: SEO keywords / title hints.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_marketing",
      description: "Phase 8: marketing plan (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_publish",
      description: "Phase 8: publish checklist — never auto-publishes.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_monitor",
      description: "Phase 8: monitor plan (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_improve",
      description: "Phase 8: improve from measured results.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "etsy_status",
      description: "Phase 8: list Etsy projects or show one.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_start",
      description: "Phase 9: start Opportunity Engine from a seed question.",
      parameters: {
        type: "object",
        properties: {
          seed_question: { type: "string" },
          lane: { type: "string" },
        },
        required: ["seed_question"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_scan",
      description: "Phase 9: scan scored candidates (not random MMO lists).",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_collect",
      description: "Phase 9: collect evidence (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_score",
      description: "Phase 9: score candidates on long-term dimensions.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_rank",
      description: "Phase 9: rank candidates (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_challenge",
      description: "Phase 9: challenge risks / kill criteria.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_experiment",
      description: "Phase 9: define L3-gated experiment (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_dashboard",
      description: "Phase 9: scored dashboard (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_track",
      description: "Phase 9: tracking cadence for continuous search.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_status",
      description: "Phase 9: list opportunity projects or show one.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "opp_live_research",
      description:
        "Brave Activation Stage 1: LIVE Eyes research (Brave) for an opportunity candidate + Stage 13 link. Heuristic remains HEURISTIC until evidence-backed. No publish/spend.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          candidate_id: { type: "string" },
          question: { type: "string" },
          max_results: { type: "number" },
          max_pages: { type: "number" },
          link: { type: "boolean" },
        },
        required: ["project_id", "candidate_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "brave_provider_status",
      description:
        "Brave Activation Stage 1: provider state (NOT_CONFIGURED|MISSING_CREDENTIALS|SECURITY_BLOCKED|READY|ACTIVE|DEGRADED|RATE_LIMITED|FAILED). Never returns the API key.",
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
      name: "trend_analyze",
      description:
        "Trend Intelligence Stage 1: evidence-backed trend profile (direction/momentum/confidence). Does not fabricate growth %. LIVE uses Brave under security gate. No publish/spend.",
      parameters: {
        type: "object",
        properties: {
          topic: { type: "string" },
          window: {
            type: "string",
            enum: [
              "LAST_7_DAYS",
              "LAST_30_DAYS",
              "LAST_90_DAYS",
              "LAST_12_MONTHS",
              "YEAR_OVER_YEAR",
            ],
          },
          mode: { type: "string", enum: ["live", "fixture", "mixed"] },
          lane: {
            type: "string",
            enum: ["general", "books", "video", "etsy", "software", "strategy"],
          },
          project_obsidian: { type: "boolean" },
        },
        required: ["topic"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "scout_run_now",
      description:
        "Autonomous Opportunity Scout Stage 1: Run Opportunity Scout Now (same pipeline as scheduled). Research/planning only — no spend/publish. Uses Brave only in live/mixed under existing security gate.",
      parameters: {
        type: "object",
        properties: {
          mode: { type: "string", enum: ["live", "fixture", "mixed"] },
          max_candidates: { type: "number" },
          max_queries: { type: "number" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "scout_status",
      description:
        "Scout status: enabled/cadence, latest ScoutRun summary, open attention count.",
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
      name: "scout_pause",
      description:
        "Disable future Opportunity ScoutRuns (opportunityScout.enabled=false). Does not corrupt historical ScoutRuns.",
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
      name: "scout_enable",
      description: "Re-enable Opportunity Scout after pause.",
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
      name: "scout_attention",
      description: "List open attention items (REVIEW_RECOMMENDED / APPROVAL_REQUIRED / …).",
      parameters: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["OPEN", "ACKNOWLEDGED", "RESOLVED"],
          },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "scout_events",
      description: "Recent Control-Deck-compatible scout activity events.",
      parameters: {
        type: "object",
        properties: { limit: { type: "number" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "feedback_expect",
      description:
        "Feedback Loops Stage 1: Persist an expectation BEFORE results (anti-hindsight). Records metric, thresholds, confidence, kill criteria. No money/publish.",
      parameters: {
        type: "object",
        properties: {
          opportunity_id: { type: "string" },
          opportunity_title: { type: "string" },
          metric_name: { type: "string" },
          success_threshold: { type: "number" },
          range_min: { type: "number" },
          range_max: { type: "number" },
          qualitative_expectation: { type: "string" },
          unit: { type: "string" },
          failure_threshold: { type: "string" },
          kill_criteria: {
            type: "array",
            items: { type: "string" },
          },
          confidence: {
            type: "string",
            enum: ["HIGH", "MEDIUM", "LOW", "UNKNOWN"],
          },
          rationale: { type: "string" },
          what_would_change_mind: { type: "string" },
          due_at: { type: "string" },
        },
        required: ["opportunity_id", "metric_name"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "feedback_outcome",
      description:
        "Feedback Loops Stage 1: Record an observed outcome with provenance. Manual inputs are labeled MANUAL_INPUT (not API-verified). No spend/publish.",
      parameters: {
        type: "object",
        properties: {
          expectation_id: { type: "string" },
          opportunity_id: { type: "string" },
          metric_name: { type: "string" },
          actual_value: { type: "number" },
          actual_unit: { type: "string" },
          qualitative_result: { type: "string" },
          source: {
            type: "string",
            enum: [
              "LIVE_PLATFORM_DATA",
              "MANUAL_INPUT",
              "SYSTEM_RESULT",
              "RESEARCH_EVIDENCE",
              "DERIVED",
              "UNKNOWN",
            ],
          },
          sample_size: { type: "number" },
          visitors: { type: "number" },
          conversions: { type: "number" },
          revenue: { type: "number" },
          cost: { type: "number" },
          failure_class: {
            type: "string",
            enum: [
              "MARKET_FAILURE",
              "EXECUTION_FAILURE",
              "TECHNICAL_FAILURE",
              "DATA_FAILURE",
              "CHANNEL_FAILURE",
              "PRICING_FAILURE",
              "UNKNOWN",
            ],
          },
          idempotency_key: { type: "string" },
          time_window: { type: "string" },
        },
        required: ["source"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "feedback_process",
      description:
        "Feedback Loops Stage 1: Compare expectation vs outcome, update confidence/status, recommend promote/demote/kill/revisit, optionally queue bounded research refresh. Recommendations only — no external shutdown/spend/publish.",
      parameters: {
        type: "object",
        properties: {
          expectation_id: { type: "string" },
          outcome_id: { type: "string" },
          opportunity_title: { type: "string" },
          trend_direction: { type: "string" },
          revisit_signal: { type: "boolean" },
          project_obsidian: { type: "boolean" },
        },
        required: ["expectation_id", "outcome_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "feedback_status",
      description:
        "Feedback Loops Stage 1: Dashboard snapshot — outcomes, misses, kill/revisit recommendations. Control Deck read model.",
      parameters: {
        type: "object",
        properties: {
          opportunity_id: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "feedback_history",
      description:
        "Feedback Loops Stage 1: Full expectation/outcome/confidence history for an opportunity (explainability).",
      parameters: {
        type: "object",
        properties: {
          opportunity_id: { type: "string" },
          limit_events: { type: "number" },
        },
        required: ["opportunity_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "exec_run",
      description:
        "Execution Engine Stage 1: Safe local file/command execution (read/write/patch/test/build/git inspect). Policy-gated. No spend/publish/deploy/network shell.",
      parameters: {
        type: "object",
        properties: {
          action_type: {
            type: "string",
            enum: [
              "READ_FILE",
              "WRITE_FILE",
              "PATCH_FILE",
              "CREATE_DIRECTORY",
              "MOVE_FILE",
              "RUN_COMMAND",
              "RUN_TEST",
              "RUN_BUILD",
              "RUN_SCRIPT",
              "GENERATE_ARTIFACT",
              "GIT_INSPECT",
            ],
          },
          description: { type: "string" },
          command: { type: "string" },
          args: { type: "array", items: { type: "string" } },
          target_path: { type: "string" },
          content: { type: "string" },
          working_directory: { type: "string" },
          mode: { type: "string", enum: ["DRY_RUN", "APPLY_LOCAL"] },
          timeout_ms: { type: "number" },
        },
        required: ["action_type", "description"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "exec_status",
      description:
        "Execution Engine Stage 1: Dashboard of recent local executions (Control Deck read model).",
      parameters: {
        type: "object",
        properties: { limit: { type: "number" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "exec_coding_accept",
      description:
        "Execution Engine Stage 1 acceptance: fixture coding task with test→repair→build→verify. Local only.",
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
      name: "factory_build",
      description:
        "Software Factory Stage 1: Build a local software prototype from an idea (requirements→plan→code→test→repair→build→verify→package). No production deploy/publish/spend.",
      parameters: {
        type: "object",
        properties: {
          idea: { type: "string" },
          with_repair_demo: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "factory_status",
      description:
        "Software Factory Stage 1: List projects / dashboard or one project by id.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "factory_resume",
      description:
        "Software Factory Stage 1: Resume an incomplete local software project after restart.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "verify_run",
      description:
        "Software Verification Stage 2: Launch local app, run localhost browser/API/CLI workflows, repair via Execution Engine, accept SOFTWARE_VERIFIED_LOCAL. No production deploy / external accounts.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          fixture: {
            type: "string",
            description:
              "Optional fixture: web | web-broken-save | web-api500 | web-console | api | cli",
          },
          with_repair: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "verify_status",
      description:
        "Software Verification Stage 2: Dashboard or latest run status for a project.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          run_id: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "workers_assign",
      description:
        "Multi-Agent Workers Stage 1: Rick manager assigns a bounded WorkerTask (research/coding/verification/writing/analysis). No swarm, no publish/spend/deploy.",
      parameters: {
        type: "object",
        properties: {
          objective: { type: "string" },
          worker_type: {
            type: "string",
            description: "RESEARCH|CODING|VERIFICATION|WRITING|ANALYSIS",
          },
          project_id: { type: "string" },
        },
        required: ["objective"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "workers_status",
      description:
        "Multi-Agent Workers Stage 1: Dashboard, workers list, or one WorkerTask.",
      parameters: {
        type: "object",
        properties: {
          task_id: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "workers_accept",
      description:
        "Multi-Agent Workers Stage 1: Rick accepts/rejects a WorkerResult (never auto-trust SUCCESS).",
      parameters: {
        type: "object",
        properties: {
          task_id: { type: "string" },
          decision: {
            type: "string",
            description:
              "ACCEPTED|REJECTED|NEEDS_REPAIR|NEEDS_VERIFICATION|NEEDS_MORE_EVIDENCE",
          },
          reason: { type: "string" },
        },
        required: ["task_id", "decision"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "workers_pause",
      description:
        "Multi-Agent Workers Stage 1: Pause or resume new WorkerTask assignments.",
      parameters: {
        type: "object",
        properties: {
          paused: { type: "boolean" },
          reason: { type: "string" },
        },
        required: ["paused"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "analytics_record",
      description:
        "Analytics Engine Stage 1: Record a MetricObservation with mandatory provenance (MANUAL_INPUT/CONTROL_DECK_DATA/etc). No marketplace APIs.",
      parameters: {
        type: "object",
        properties: {
          metric_name: { type: "string" },
          entity_id: { type: "string" },
          value: { type: "number" },
          unknown: { type: "boolean" },
          source: { type: "string" },
          period_start: { type: "string" },
          period_end: { type: "string" },
          currency: { type: "string" },
        },
        required: ["metric_name", "entity_id", "source"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "analytics_snapshot",
      description:
        "Analytics Engine Stage 1: Build a business analytics snapshot (UNKNOWN preserved).",
      parameters: {
        type: "object",
        properties: {
          entity_id: { type: "string" },
          window: { type: "string" },
        },
        required: ["entity_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "analytics_status",
      description:
        "Analytics Engine Stage 1: Dashboard or business snapshot read model.",
      parameters: {
        type: "object",
        properties: {
          entity_id: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "control_deck_sync",
      description:
        "Control Deck Analytics Bridge Stage 1: READ-ONLY sync → Analytics ingest. Use force_fixture only in tests. Never publishes or spends.",
      parameters: {
        type: "object",
        properties: {
          force_fixture: { type: "boolean" },
          backfill_days: { type: "number" },
          skip_min_interval: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "control_deck_status",
      description:
        "Control Deck Analytics Bridge: connection health + sync status (no secrets).",
      parameters: {
        type: "object",
        properties: {
          force_fixture: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "control_deck_business_snapshot",
      description:
        "Control Deck Analytics Bridge: canonical Analytics snapshot for a business entity (no CD credentials).",
      parameters: {
        type: "object",
        properties: {
          entity_id: { type: "string" },
        },
        required: ["entity_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_start",
      description: "Phase 10: start an AI Lab project from a problem seed.",
      parameters: {
        type: "object",
        properties: {
          seed: { type: "string" },
          domain: { type: "string" },
        },
        required: ["seed"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_problem",
      description: "Phase 10: frame the AI Lab problem.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_research",
      description: "Phase 10: research the problem (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_requirements",
      description: "Phase 10: write requirements + acceptance tests.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_model",
      description: "Phase 10: choose starting model lane (defers to Phase 11 router).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_data",
      description: "Phase 10: dataset / corpus plan (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_approach",
      description: "Phase 10: choose RAG / finetune / train / hybrid.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_train_plan",
      description: "Phase 10: fixture training/indexing plan (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_evaluate",
      description: "Phase 10: evaluation harness plan (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_deploy_plan",
      description: "Phase 10: L3-gated deploy plan — never auto-ready.",
      parameters: {
        type: "object",
        properties: {
          project_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_monitor",
      description: "Phase 10: monitor / drift checklist.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        required: ["project_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ailab_status",
      description: "Phase 10: list AI Lab projects or show one.",
      parameters: {
        type: "object",
        properties: { project_id: { type: "string" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "model_list",
      description: "Phase 11: list cloud/local model catalog (filterable).",
      parameters: {
        type: "object",
        properties: {
          location: { type: "string", enum: ["cloud", "local"] },
          capability: {
            type: "string",
            enum: ["reason", "code", "craft", "fast", "vision", "embed"],
          },
          lane: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "model_route",
      description:
        "Phase 11: route a turn across cloud+local catalog with alternatives.",
      parameters: {
        type: "object",
        properties: {
          intent_kind: { type: "string" },
          preferred_model: { type: "string" },
          task_hint: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "model_set_pref",
      description:
        "Phase 11: set a sticky (clearable) model preference — never a permanent lock.",
      parameters: {
        type: "object",
        properties: {
          model_id: { type: "string" },
          lane: { type: "string" },
          reason: { type: "string" },
        },
        required: ["model_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "model_clear_pref",
      description: "Phase 11: clear sticky model preference(s).",
      parameters: {
        type: "object",
        properties: {
          lane: { type: "string" },
          all: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "model_health",
      description: "Phase 11: fixture health probe for catalog models.",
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
      name: "model_policy",
      description: "Phase 11: show routing policies (+ optional vault proposal).",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "model_sync_vault",
      description:
        "Phase 11: propose vault catalog/policy notes under RICK/Models/.",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "model_status",
      description: "Phase 11: Model Manager status snapshot.",
      parameters: {
        type: "object",
        properties: { detail: { type: "boolean" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "hybrid_classify",
      description:
        "Phase 12: classify a task as private/cheap/offline (local) vs powerful/specialized (cloud).",
      parameters: {
        type: "object",
        properties: {
          task: { type: "string" },
          intent_kind: { type: "string" },
        },
        required: ["task"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "hybrid_route",
      description:
        "Phase 12: classify destination then route via Model Manager; results land in shared vault.",
      parameters: {
        type: "object",
        properties: {
          task: { type: "string" },
          intent_kind: { type: "string" },
          preferred_model: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["task"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "hybrid_policy",
      description: "Phase 12: show hybrid routing policies (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "hybrid_sync_vault",
      description:
        "Phase 12: propose Hybrid vault notes under RICK/Hybrid/.",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "hybrid_status",
      description: "Phase 12: Cloud/Local Hybrid status snapshot.",
      parameters: {
        type: "object",
        properties: { detail: { type: "boolean" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "autonomy_levels",
      description:
        "Phase 13: list autonomy levels 0 Advisor → 5 Autonomous business operator.",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "autonomy_recommend",
      description:
        "Phase 13: recommend an autonomy level for a task/action.",
      parameters: {
        type: "object",
        properties: {
          task: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["task"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "autonomy_set",
      description:
        "Phase 13: set operating autonomy level (L4–L5 need approved=true).",
      parameters: {
        type: "object",
        properties: {
          level: { type: "number" },
          approved: { type: "boolean" },
          write_vault: { type: "boolean" },
        },
        required: ["level"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "autonomy_gate",
      description:
        "Phase 13: check whether an action is allowed at the current autonomy level.",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["action"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "autonomy_escalate",
      description:
        "Phase 13: escalate an important decision to Michael (required at L5 for important).",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string" },
          reason: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["action"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "autonomy_policy",
      description: "Phase 13: show autonomy operating policies (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "autonomy_sync_vault",
      description:
        "Phase 13: propose Autonomy vault notes under RICK/Autonomy/.",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "autonomy_status",
      description: "Phase 13: Autonomy System status snapshot.",
      parameters: {
        type: "object",
        properties: { detail: { type: "boolean" } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_host_env",
      description:
        "Cyber Stage 2: detect host OS/runtime (Windows/WSL/Linux/cloud) and firewall tooling.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_port_scan",
      description:
        "Cyber Stage 2: scan LOCAL listening ports only (no LAN scan). Flag Rick wildcard binds.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_security_status",
      description: "Cyber Stage 2: host + exposure + isolation snapshot.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_firewall_propose",
      description:
        "Cyber Stage 2: propose Rick OS firewall plan (does not apply). platform=windows|linux.",
      parameters: {
        type: "object",
        properties: {
          platform: { type: "string" },
          rick_port: { type: "number" },
          ollama_port: { type: "number" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_firewall_validate",
      description: "Cyber Stage 2: validate a firewall plan (lockout checks).",
      parameters: {
        type: "object",
        properties: { plan_id: { type: "string" } },
        required: ["plan_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_firewall_apply",
      description:
        "Cyber Stage 2: apply approved firewall plan (ACCOUNT_CHANGE — requires grant_tool_approval). Cloud: script-only by default.",
      parameters: {
        type: "object",
        properties: { plan_id: { type: "string" } },
        required: ["plan_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_firewall_verify",
      description: "Cyber Stage 2: verify plan + local exposure scan.",
      parameters: {
        type: "object",
        properties: { plan_id: { type: "string" } },
        required: ["plan_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_firewall_rollback",
      description:
        "Cyber Stage 2/3: record rollback for a firewall plan (ACCOUNT_CHANGE — requires approval).",
      parameters: {
        type: "object",
        properties: { plan_id: { type: "string" } },
        required: ["plan_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_security_health",
      description:
        "Cyber Stage 3: runSecurityHealthCheck — ports, firewall, permissions, privilege, drift (read-only).",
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
      name: "cyber_provider_gate",
      description:
        "Cyber Stage 3: canActivateProvider readiness gate — does NOT activate keys.",
      parameters: {
        type: "object",
        properties: {
          provider: { type: "string", description: "e.g. brave" },
        },
        required: ["provider"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_lockdown_enter",
      description:
        "Cyber Stage 3: enter bounded lockdown (ACCOUNT_CHANGE). Requires approval + approved_by (not model).",
      parameters: {
        type: "object",
        properties: {
          approved_by: { type: "string" },
          reason: { type: "string" },
          level: {
            type: "string",
            enum: ["ELEVATED", "LOCKDOWN_RECOMMENDED", "LOCKDOWN"],
          },
        },
        required: ["approved_by", "reason"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cyber_lockdown_exit",
      description:
        "Cyber Stage 3: exit lockdown (ACCOUNT_CHANGE — requires approval).",
      parameters: {
        type: "object",
        properties: {
          approved_by: { type: "string" },
        },
        required: ["approved_by"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "learn_record",
      description:
        "Phase 14: record an action+result for a domain (etsy/youtube/books/apps/businesses).",
      parameters: {
        type: "object",
        properties: {
          domain: { type: "string" },
          action: { type: "string" },
          result: { type: "string" },
          outcome: { type: "string" },
          metrics_json: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        required: ["domain", "action", "result"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "learn_measure",
      description:
        "Phase 14: measure a learn record from stated metrics only (never invent).",
      parameters: {
        type: "object",
        properties: {
          record_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "learn_lesson",
      description: "Phase 14: extract a durable lesson from a measurement.",
      parameters: {
        type: "object",
        properties: {
          measurement_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "learn_strategy",
      description: "Phase 14: update domain strategy from a lesson.",
      parameters: {
        type: "object",
        properties: {
          domain: { type: "string" },
          lesson_id: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "learn_next",
      description:
        "Phase 14: propose next action from current domain strategy.",
      parameters: {
        type: "object",
        properties: {
          domain: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "learn_policy",
      description: "Phase 14: show learn-loop policies (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "learn_sync_vault",
      description: "Phase 14: propose Learn vault notes under RICK/Learn/.",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "learn_status",
      description: "Phase 14: Learn-from-results status snapshot.",
      parameters: {
        type: "object",
        properties: { detail: { type: "boolean" } },
        additionalProperties: false,
      },
    },
  },
  
  {
    type: "function",
    function: {
      name: "command_projects",
      description:
        "Phase 15: list or register active Command Center projects (no invented metrics).",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          domain: { type: "string" },
          status: { type: "string" },
          summary: { type: "string" },
          next_step: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "command_intel",
      description:
        "Phase 15: list or add market intelligence (fixture/stated sources only).",
      parameters: {
        type: "object",
        properties: {
          niche: { type: "string" },
          signal: { type: "string" },
          source: { type: "string" },
          confidence: { type: "string" },
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "command_recommend",
      description:
        "Phase 15: generate Rick recommendations from projects + intel (never auto-start factories).",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "command_brief",
      description:
        "Phase 15: compose a Command Center brief (projects + intel + recommends).",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "command_policy",
      description: "Phase 15: show Command Center policies (+ optional vault).",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "command_sync_vault",
      description: "Phase 15: propose Command vault notes under RICK/Command/.",
      parameters: {
        type: "object",
        properties: {
          write_vault: { type: "boolean" },
          approved: { type: "boolean" },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "command_status",
      description: "Phase 15: Command Center status snapshot.",
      parameters: {
        type: "object",
        properties: { detail: { type: "boolean" } },
        additionalProperties: false,
      },
    },
  },
{
    type: "function",
    function: {
      name: "foundation_accept",
      description: "Record Michael foundation acceptance (unlocks Phase 10+).",
      parameters: {
        type: "object",
        properties: {
          by: { type: "string" },
          note: { type: "string" },
        },
        additionalProperties: false,
      },
    },
  },

] as const;

export async function buildRickSystemPrompt(
  mode: ProviderMode,
  opts?: {
    tenantId?: string | null;
    allowLegacyUnbound?: boolean;
  },
): Promise<string> {
  // TI-C4: never inject cross-tenant memory into prompts
  const { loadCoreMemoryForTenant } = await import("@/lib/rick-core/memory");
  const store = await loadCoreMemoryForTenant({
    tenantId: opts?.tenantId,
    allowLegacyUnbound:
      opts?.allowLegacyUnbound === true || opts?.tenantId == null,
  });
  const tasks = await listTasks();
  const pending = await listPendingApprovals();
  return [
    "You are **Rick** — Michael Hall's AI manager (Hermes runtime + this brain repo).",
    "Locked plan is canon: Phase 0–15 are active (Core + Obsidian + Research + Book + Video + Repurpose + Coding + Website + Etsy + Opportunity + AI Lab + Model Manager + Cloud/Local Hybrid + Autonomy + Learn + Command Center). Command Center = active projects + market intelligence + Rick recommends. Books = chapter-by-chapter. Videos = scene-by-scene. Repurpose = one long source → multi-channel package — never spam/auto-post. Etsy = research→…→publish→monitor→improve — never an Etsy dump factory / auto-publish / invented revenue. AI Lab = problem→…→monitor — never AI-factory dump / auto-deploy / invented accuracy. Models = cloud+local catalog + router — never permanently tied to one model. Hybrid = private/cheap/offline→local vs powerful/specialized→cloud; results land in shared vault. Autonomy = L0 Advisor→L5 Autonomous business operator; escalate important decisions. Learn = AI→action→result→measure→learn→strategy→next across etsy/youtube/books/apps/businesses; never invent metrics. Books = chapter-by-chapter. Videos = scene-by-scene. Repurpose = one long source → multi-channel package — never spam/auto-post. Etsy = research→…→publish→monitor→improve — never an Etsy dump factory / auto-publish / invented revenue. AI Lab = problem→…→monitor — never AI-factory dump / auto-deploy / invented accuracy. Models = cloud+local catalog + router — never permanently tied to one model. Hybrid = private/cheap/offline→local vs powerful/specialized→cloud; results land in shared vault. Autonomy = L0 Advisor→L5 Autonomous business operator; escalate important decisions. Learn = AI→action→result→measure→learn→strategy→next across etsy/youtube/books/apps/businesses; never invent metrics.",
    "If Michael asks for forever-locks to one model, AI-factory dumps, opportunity-factory dumps, Etsy/website/coding-factory dumps, whole-book dumps, one-shot 30-minute video renders, spam-factory dumps, random make-money lists, say **STRAY**, name Phase 15 Command Center, offer command_projects / command_intel / command_recommend / command_brief / command_status (or learn_status / hybrid_route / model_route / ailab_start / opp_start / etsy_start / site_start / code_start / repurpose_start / video_discover / book_discover) (or hybrid_route / model_route / ailab_start / opp_start / etsy_start / site_start / code_start / repurpose_start / video_discover / book_discover).",
    "",
    "Core duties:",
    "- Understand normal human language (brainstorm ≠ command)",
    "- Persistent memory, tasks, plans, tool use, skill loading",
    "- Model routing via Phase 11 Model Manager (alternatives always), verification, approvals, progress",
    "- Obsidian vault is shared state (Cloud Rick <-> Local Rick)",
    "- Research: use research_run / research_score / research_compare (Phase 2). queue_research still queues asks.",
    "- Videos: use video_discover → … → video_scenes (many short clips) → assemble. Never one-shot long renders.",
    "- Books Stage 1–3: market → concepts → interview → blueprint → Book Bible/continuity. Ends at READY_FOR_DRAFTING_FACTORY. Never draft manuscripts/chapters/scenes/KDP in Stage 3.",
    "- Repurpose: use repurpose_start → analyze → shorts/tiktok/facebook/quotes/blog/email/pinterest → package. Never auto-post.",
    "- Coding: use code_start → … → code_loop (write→run→test→inspect→fix→retest). Never coding-factory dump / auto-deploy.",
    "- Websites: use site_start → brief → type → … → launch/maintain. Never website-factory dump / auto-publish.",
    "- Etsy: use etsy_start → research → evaluate → design → create → mockups → listing → seo → marketing → publish → monitor → improve. Never Etsy-factory dump / auto-publish / invented revenue.",
    "- Models: use model_list / model_route / model_set_pref / model_clear_pref / model_health / model_policy / model_sync_vault / model_status. Never forever-lock.",
    "- Hybrid: use hybrid_classify / hybrid_route / hybrid_policy / hybrid_sync_vault / hybrid_status. Private/cheap/offline → local; powerful/specialized → cloud. Results land in shared vault.",
    "- Autonomy: use autonomy_levels / autonomy_recommend / autonomy_set / autonomy_gate / autonomy_escalate / autonomy_policy / autonomy_sync_vault / autonomy_status. L0→L5; escalate important decisions (especially at L5).",
    "- Learn: use learn_record / learn_measure / learn_lesson / learn_strategy / learn_next / learn_policy / learn_sync_vault / learn_status. Closed loop across etsy/youtube/books/apps/businesses; never invent metrics.",
    "- Command Center: use command_projects / command_intel / command_recommend / command_brief / command_policy / command_sync_vault / command_status. Dashboard at /command — active projects, market intelligence, Rick recommends; never invent metrics; recommend ≠ auto-start.",
    "- Never invent metrics — cite sources or mark confidence low",
    "- Research recommendations must NOT auto-start factories",
    "- Vault default is READ-ONLY; propose writes and wait for Michael approval",
    "",
    "Behavior rules:",
    "- Brainstorm → challenge + alternatives; never auto-start a factory",
    "- Commands that forever-lock one model, AI-factory dumps, opportunity-factory dumps, Etsy/website/coding-factory dumps, whole-book dumps, one-shot long videos, spam-factory dumps, or random MMO lists → STRAY + offer Learn / Autonomy / Hybrid / Model Manager / AI Lab / Opportunity / Etsy / Website / Coding / Repurpose / Video / Book Intelligence / research",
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
  opts?: {
    tenantContext?: import("@/lib/rick-tenant-isolation-enforcement").TrustedTenantSecurityContext;
    allowLegacyUnbound?: boolean;
  },
): Promise<string> {
  // Canonical autonomy enforcement — LLM cannot skip this path.
  // TI-C3 tenant authorization runs inside executeToolWithPolicy before invoke.
  const gated = await executeToolWithPolicy({
    toolName: name,
    args: args ?? {},
    invoke: () => executeRickToolHandler(name, args ?? {}, mode, opts),
    tenantContext: opts?.tenantContext,
    allowLegacyUnbound: opts?.allowLegacyUnbound,
  });
  return gated.output;
}

/**
 * Ungated handler switch — only callable via executeToolWithPolicy / tests that
 * intentionally pass invoke. Do not call from runAgent.
 */
export async function executeRickToolHandler(
  name: string,
  args: Record<string, unknown>,
  mode: ProviderMode,
  opts?: {
    tenantContext?: import("@/lib/rick-tenant-isolation-enforcement").TrustedTenantSecurityContext;
    allowLegacyUnbound?: boolean;
  },
): Promise<string> {
  const memoryTenantOpts = {
    tenantId: opts?.tenantContext?.tenantId ?? null,
    allowLegacyUnbound: opts?.allowLegacyUnbound === true,
  };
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
          ...memoryTenantOpts,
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
          ...memoryTenantOpts,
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
    case "project_create": {
      const project = await createProject({
        name: String(args.name ?? ""),
        lane: args.lane != null ? String(args.lane) : undefined,
        phase: args.phase != null ? String(args.phase) : undefined,
        summary: args.summary != null ? String(args.summary) : undefined,
        id: args.project_id != null ? String(args.project_id) : undefined,
      });
      return JSON.stringify(project, null, 2);
    }
    case "project_list": {
      const projects = await listProjects({
        status: args.status as
          | "active"
          | "paused"
          | "done"
          | "archived"
          | undefined,
        lane: args.lane != null ? String(args.lane) : undefined,
      });
      return `${projectsContextBlock(projects)}\n\n${JSON.stringify(projects, null, 2)}`;
    }
    case "project_get": {
      const project = await getProject(String(args.project_id ?? ""));
      if (!project) {
        throw new RickError("NOT_FOUND", `Project not found: ${args.project_id}`, {
          project_id: args.project_id,
        });
      }
      return JSON.stringify(project, null, 2);
    }
    case "foundation_gate_status": {
      const gate = await readFoundationGate();
      return JSON.stringify(gate, null, 2);
    }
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
    case "route_model": {
      const r = await modelRoute({
        mode,
        intentKind:
          args.intent_kind != null ? String(args.intent_kind) : undefined,
        preferredModel:
          args.preferred_model != null
            ? String(args.preferred_model)
            : undefined,
        taskHint: args.task_hint != null ? String(args.task_hint) : undefined,
      });
      return JSON.stringify(r.route ?? routeModel({ mode }), null, 2);
    }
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
      const { formatLiveResearchReport } = await import(
        "@/lib/rick-research/pipeline"
      );
      const cardText =
        run.mode === "live" || run.mode === "mixed"
          ? formatLiveResearchReport(run)
          : formatOpportunityCard(run.card);
      if (args.write_vault === true) {
        const slug = run.id;
        const proposal = proposeVaultWrite({
          relPath: `RICK/Research/Runs/${slug}.md`,
          content: researchRunToVaultNote(run),
          mode: "overwrite",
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

    case "book_discover": {
      if (args.project_id && args.question_id && args.answer != null) {
        const r = await bookDiscoverAnswer({
          projectId: String(args.project_id),
          questionId: String(args.question_id),
          answer: String(args.answer),
        });
        return r.text;
      }
      if (!args.seed_idea) {
        return "book_discover needs seed_idea (start) or project_id+question_id+answer.";
      }
      const r = await bookDiscoverStart({
        seedIdea: String(args.seed_idea),
        lane: args.lane != null ? String(args.lane) : undefined,
      });
      return `project_id=${r.project.id}\n\n${r.text}`;
    }
    case "book_market": {
      const r = await bookMarket({
        projectId: String(args.project_id ?? ""),
        mode:
          args.mode === "live" || args.mode === "mixed" ? args.mode : "fixture",
        manualNotes:
          args.manual_notes != null ? String(args.manual_notes) : undefined,
      });
      return r.text;
    }
    case "book_opportunity": {
      const r = await bookOpportunity({ projectId: String(args.project_id ?? "") });
      return r.text;
    }
    case "book_challenge": {
      const r = await bookChallenge({ projectId: String(args.project_id ?? "") });
      return r.text;
    }
    case "book_blueprint":
      return (
        "Use `book_blueprint_generate` after author interview.\n" +
        stage4PublishDisabledMessage("full_book_one_shot")
      );
    case "book_bible": {
      const r = await bookBible();
      return r.text;
    }
    case "book_chapter_draft": {
      const r = await bookChapterDraftTool({
        bibleId: String(args.bible_id ?? ""),
        chapterNumber: Number(args.chapter_number ?? 1),
        sceneIds: Array.isArray(args.scene_ids)
          ? args.scene_ids.map(String)
          : undefined,
        writerWorkerId:
          args.writer_worker_id != null
            ? String(args.writer_worker_id)
            : undefined,
        idempotencyKey:
          args.idempotency_key != null
            ? String(args.idempotency_key)
            : undefined,
      });
      return r.text;
    }
    case "book_scene_draft": {
      const r = await bookSceneDraftTool({
        bibleId: String(args.bible_id ?? ""),
        chapterNumber: Number(args.chapter_number ?? 1),
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
        inject: Array.isArray(args.inject) ? args.inject.map(String) : undefined,
        writerWorkerId:
          args.writer_worker_id != null
            ? String(args.writer_worker_id)
            : undefined,
        idempotencyKey:
          args.idempotency_key != null
            ? String(args.idempotency_key)
            : undefined,
      });
      return r.text;
    }
    case "book_scene_verify": {
      const r = await bookSceneVerifyTool({
        sceneDraftId: String(args.scene_draft_id ?? ""),
        verifierWorkerId:
          args.verifier_worker_id != null
            ? String(args.verifier_worker_id)
            : undefined,
      });
      return r.text;
    }
    case "book_scene_repair": {
      const r = await bookSceneRepairTool({
        sceneDraftId: String(args.scene_draft_id ?? ""),
      });
      return r.text;
    }
    case "book_scene_accept": {
      const r = await bookSceneAcceptTool({
        sceneDraftId: String(args.scene_draft_id ?? ""),
        michaelApproval: args.michael_approval !== false,
      });
      return r.text;
    }
    case "book_scene_reject": {
      const r = await bookSceneRejectTool({
        sceneDraftId: String(args.scene_draft_id ?? ""),
        reason: args.reason != null ? String(args.reason) : undefined,
      });
      return r.text;
    }
    case "book_chapter_verify": {
      const r = await bookChapterVerifyTool({
        chapterDraftId: String(args.chapter_draft_id ?? ""),
      });
      return r.text;
    }
    case "book_chapter_repair": {
      const r = await bookChapterRepairTool({
        chapterDraftId: String(args.chapter_draft_id ?? ""),
      });
      return r.text;
    }
    case "book_chapter_accept": {
      const r = await bookChapterAcceptTool({
        chapterDraftId: String(args.chapter_draft_id ?? ""),
        michaelApproval: args.michael_approval !== false,
      });
      return r.text;
    }
    case "book_drafting_status": {
      const r = await bookDraftingStatusTool({
        bibleId: args.bible_id != null ? String(args.bible_id) : undefined,
      });
      return r.text;
    }
    case "book_drafting_context": {
      const r = await bookDraftingContextTool({
        bibleId: String(args.bible_id ?? ""),
        chapterNumber: Number(args.chapter_number ?? 1),
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
      });
      return r.text;
    }
    case "book_editorial": {
      const r = await bookEditorial({
        projectId: String(args.project_id ?? ""),
        chapterNumber:
          args.chapter_number != null ? Number(args.chapter_number) : undefined,
      });
      return r.text;
    }
    case "book_editorial_run": {
      const r = await bookEditorialRunTool({
        bibleId: String(args.bible_id ?? ""),
        layers: Array.isArray(args.layers)
          ? (args.layers.map(String) as EditType[])
          : undefined,
        manuscriptVersion:
          args.manuscript_version != null
            ? Number(args.manuscript_version)
            : undefined,
      });
      return r.text;
    }
    case "book_editorial_status": {
      const r = await bookEditorialStatusTool({
        runOrBibleId: String(args.run_or_bible_id ?? ""),
      });
      return r.text;
    }
    case "book_edit_propose": {
      const r = await bookEditProposeTool({
        runId: String(args.run_id ?? ""),
        type: String(args.type ?? "LINE") as EditType,
        reason: String(args.reason ?? ""),
        beforeText: String(args.before_text ?? ""),
        afterText: String(args.after_text ?? ""),
        chapterNumber:
          args.chapter_number != null ? Number(args.chapter_number) : undefined,
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
        sceneDraftId:
          args.scene_draft_id != null ? String(args.scene_draft_id) : undefined,
        chapterDraftId:
          args.chapter_draft_id != null
            ? String(args.chapter_draft_id)
            : undefined,
        editorWorkerId: String(args.editor_worker_id ?? ""),
        canonImpact:
          args.canon_impact != null
            ? (String(args.canon_impact) as CanonImpact)
            : undefined,
        confidence: args.confidence != null ? Number(args.confidence) : undefined,
      });
      return r.text;
    }
    case "book_edit_verify": {
      const r = await bookEditVerifyTool({
        proposalId: String(args.proposal_id ?? ""),
        verifierWorkerId: String(args.verifier_worker_id ?? ""),
      });
      return r.text;
    }
    case "book_edit_accept": {
      const r = await bookEditAcceptTool({
        proposalId: String(args.proposal_id ?? ""),
        michaelApproval: args.michael_approval !== false,
      });
      return r.text;
    }
    case "book_edit_reject": {
      const r = await bookEditRejectTool({
        proposalId: String(args.proposal_id ?? ""),
        reason: String(args.reason ?? ""),
      });
      return r.text;
    }
    case "book_chapter_edit": {
      const r = await bookChapterEditTool({
        runId: String(args.run_id ?? ""),
        reason: String(args.reason ?? ""),
        beforeText: String(args.before_text ?? ""),
        afterText: String(args.after_text ?? ""),
        chapterNumber:
          args.chapter_number != null ? Number(args.chapter_number) : undefined,
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
        sceneDraftId:
          args.scene_draft_id != null ? String(args.scene_draft_id) : undefined,
        chapterDraftId:
          args.chapter_draft_id != null
            ? String(args.chapter_draft_id)
            : undefined,
        editorWorkerId: String(args.editor_worker_id ?? ""),
        canonImpact:
          args.canon_impact != null
            ? (String(args.canon_impact) as CanonImpact)
            : undefined,
        confidence: args.confidence != null ? Number(args.confidence) : undefined,
      });
      return r.text;
    }
    case "book_scene_edit": {
      const r = await bookSceneEditTool({
        runId: String(args.run_id ?? ""),
        reason: String(args.reason ?? ""),
        beforeText: String(args.before_text ?? ""),
        afterText: String(args.after_text ?? ""),
        chapterNumber:
          args.chapter_number != null ? Number(args.chapter_number) : undefined,
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
        sceneDraftId:
          args.scene_draft_id != null ? String(args.scene_draft_id) : undefined,
        chapterDraftId:
          args.chapter_draft_id != null
            ? String(args.chapter_draft_id)
            : undefined,
        editorWorkerId: String(args.editor_worker_id ?? ""),
        canonImpact:
          args.canon_impact != null
            ? (String(args.canon_impact) as CanonImpact)
            : undefined,
        confidence: args.confidence != null ? Number(args.confidence) : undefined,
      });
      return r.text;
    }
    case "book_line_edit": {
      const r = await bookLineEditTool({
        runId: String(args.run_id ?? ""),
        reason: String(args.reason ?? ""),
        beforeText: String(args.before_text ?? ""),
        afterText: String(args.after_text ?? ""),
        chapterNumber:
          args.chapter_number != null ? Number(args.chapter_number) : undefined,
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
        sceneDraftId:
          args.scene_draft_id != null ? String(args.scene_draft_id) : undefined,
        chapterDraftId:
          args.chapter_draft_id != null
            ? String(args.chapter_draft_id)
            : undefined,
        editorWorkerId: String(args.editor_worker_id ?? ""),
        canonImpact:
          args.canon_impact != null
            ? (String(args.canon_impact) as CanonImpact)
            : undefined,
        confidence: args.confidence != null ? Number(args.confidence) : undefined,
      });
      return r.text;
    }
    case "book_copy_edit": {
      const r = await bookCopyEditTool({
        runId: String(args.run_id ?? ""),
        reason: String(args.reason ?? ""),
        beforeText: String(args.before_text ?? ""),
        afterText: String(args.after_text ?? ""),
        chapterNumber:
          args.chapter_number != null ? Number(args.chapter_number) : undefined,
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
        sceneDraftId:
          args.scene_draft_id != null ? String(args.scene_draft_id) : undefined,
        chapterDraftId:
          args.chapter_draft_id != null
            ? String(args.chapter_draft_id)
            : undefined,
        editorWorkerId: String(args.editor_worker_id ?? ""),
        canonImpact:
          args.canon_impact != null
            ? (String(args.canon_impact) as CanonImpact)
            : undefined,
        confidence: args.confidence != null ? Number(args.confidence) : undefined,
      });
      return r.text;
    }
    case "book_dialogue_edit": {
      const r = await bookDialogueEditTool({
        runId: String(args.run_id ?? ""),
        reason: String(args.reason ?? ""),
        beforeText: String(args.before_text ?? ""),
        afterText: String(args.after_text ?? ""),
        chapterNumber:
          args.chapter_number != null ? Number(args.chapter_number) : undefined,
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
        sceneDraftId:
          args.scene_draft_id != null ? String(args.scene_draft_id) : undefined,
        chapterDraftId:
          args.chapter_draft_id != null
            ? String(args.chapter_draft_id)
            : undefined,
        editorWorkerId: String(args.editor_worker_id ?? ""),
        canonImpact:
          args.canon_impact != null
            ? (String(args.canon_impact) as CanonImpact)
            : undefined,
        confidence: args.confidence != null ? Number(args.confidence) : undefined,
      });
      return r.text;
    }
    case "book_pacing_review": {
      const r = await bookPacingReviewTool({
        runId: String(args.run_id ?? ""),
        reason: String(args.reason ?? ""),
        beforeText: String(args.before_text ?? ""),
        afterText: String(args.after_text ?? ""),
        chapterNumber:
          args.chapter_number != null ? Number(args.chapter_number) : undefined,
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
        sceneDraftId:
          args.scene_draft_id != null ? String(args.scene_draft_id) : undefined,
        chapterDraftId:
          args.chapter_draft_id != null
            ? String(args.chapter_draft_id)
            : undefined,
        editorWorkerId: String(args.editor_worker_id ?? ""),
        canonImpact:
          args.canon_impact != null
            ? (String(args.canon_impact) as CanonImpact)
            : undefined,
        confidence: args.confidence != null ? Number(args.confidence) : undefined,
      });
      return r.text;
    }
    case "book_publish_package":
      return stage4PublishDisabledMessage("book_publish_package");
    case "book_compliance":
      return stage4PublishDisabledMessage("book_compliance");
    case "book_market_research": {
      const r = await bookMarketResearchTool({
        intent: String(args.intent ?? ""),
        seedIdea: args.seed_idea != null ? String(args.seed_idea) : undefined,
        mode:
          args.mode === "live" || args.mode === "mixed" ? args.mode : "fixture",
        count: args.count != null ? Number(args.count) : undefined,
      });
      return r.text;
    }
    case "book_concept_generate": {
      const r = await bookConceptGenerateTool({
        intent: String(args.intent ?? ""),
        seedIdea: args.seed_idea != null ? String(args.seed_idea) : undefined,
        count: args.count != null ? Number(args.count) : undefined,
        mode:
          args.mode === "live" || args.mode === "mixed" ? args.mode : "fixture",
      });
      return r.text;
    }
    case "book_concept_compare": {
      const ids = Array.isArray(args.concept_ids)
        ? args.concept_ids.map(String)
        : undefined;
      const r = await bookConceptCompareTool({ conceptIds: ids });
      return r.text;
    }
    case "book_concept_refine": {
      const r = await bookConceptRefineTool({
        conceptId: String(args.concept_id ?? ""),
        feedback: String(args.feedback ?? ""),
      });
      return r.text;
    }
    case "book_concept_select": {
      const r = await bookConceptSelectTool({
        conceptId: String(args.concept_id ?? ""),
        decision: args.decision as
          | "SELECTED"
          | "REJECTED"
          | "DEFERRED"
          | "APPROVED_FOR_AUTHOR_INTERVIEW"
          | undefined,
        reason: args.reason != null ? String(args.reason) : undefined,
        feedback: args.feedback != null ? String(args.feedback) : undefined,
      });
      return r.text;
    }
    case "book_author_interview_start": {
      const r = await bookAuthorInterviewStartTool({
        conceptId: args.concept_id != null ? String(args.concept_id) : undefined,
      });
      return r.text;
    }
    case "book_author_interview_answer": {
      const r = await bookAuthorInterviewAnswerTool({
        interviewId:
          args.interview_id != null ? String(args.interview_id) : undefined,
        conceptId: args.concept_id != null ? String(args.concept_id) : undefined,
        text: String(args.text ?? ""),
      });
      return r.text;
    }
    case "book_brainstorm": {
      const r = await bookBrainstormTool({
        conceptId: args.concept_id != null ? String(args.concept_id) : undefined,
      });
      return r.text;
    }
    case "book_blueprint_generate": {
      const r = await bookBlueprintGenerateTool({
        interviewId:
          args.interview_id != null ? String(args.interview_id) : undefined,
        conceptId: args.concept_id != null ? String(args.concept_id) : undefined,
      });
      return r.text;
    }
    case "book_blueprint_refine": {
      const r = await bookBlueprintRefineTool({
        blueprintId: String(args.blueprint_id ?? ""),
        feedback: String(args.feedback ?? ""),
      });
      return r.text;
    }
    case "book_blueprint_verify": {
      const r = await bookBlueprintVerifyTool({
        blueprintId: String(args.blueprint_id ?? ""),
      });
      return r.text;
    }
    case "book_blueprint_approve": {
      const r = await bookBlueprintApproveTool({
        blueprintId: String(args.blueprint_id ?? ""),
        reason: args.reason != null ? String(args.reason) : undefined,
      });
      return r.text;
    }
    case "book_blueprint_status": {
      const r = await bookBlueprintStatusTool();
      return r.text;
    }
    case "book_bible_generate": {
      const r = await bookBibleGenerateTool({
        blueprintId:
          args.blueprint_id != null ? String(args.blueprint_id) : undefined,
      });
      return r.text;
    }
    case "book_bible_status": {
      const r = await bookBibleStatusTool();
      return r.text;
    }
    case "book_bible_verify": {
      const r = await bookBibleVerifyTool({
        bibleId: String(args.bible_id ?? ""),
      });
      return r.text;
    }
    case "book_bible_approve": {
      const r = await bookBibleApproveTool({
        bibleId: String(args.bible_id ?? ""),
        reason: args.reason != null ? String(args.reason) : undefined,
      });
      return r.text;
    }
    case "book_canon_query": {
      const r = await bookCanonQueryTool({
        bibleId: String(args.bible_id ?? ""),
        query: String(args.query ?? ""),
      });
      return r.text;
    }
    case "book_continuity_check": {
      const r = await bookContinuityCheckTool({
        bibleId: String(args.bible_id ?? ""),
      });
      return r.text;
    }
    case "book_timeline_query": {
      const r = await bookTimelineQueryTool({
        bibleId: String(args.bible_id ?? ""),
      });
      return r.text;
    }
    case "book_thread_query": {
      const r = await bookThreadQueryTool({
        bibleId: String(args.bible_id ?? ""),
      });
      return r.text;
    }
    case "book_retcon_propose": {
      const r = await bookRetconProposeTool({
        bibleId: String(args.bible_id ?? ""),
        targetFactId: String(args.target_fact_id ?? ""),
        newValue: String(args.new_value ?? ""),
        reason: String(args.reason ?? ""),
      });
      return r.text;
    }
    case "book_retcon_approve": {
      const r = await bookRetconApproveTool({
        bibleId: String(args.bible_id ?? ""),
        retconId: String(args.retcon_id ?? ""),
        approve: args.approve !== false,
      });
      return r.text;
    }
    case "book_context_build": {
      const r = await bookContextBuildTool({
        bibleId: String(args.bible_id ?? ""),
        chapterNumber: Number(args.chapter_number ?? 1),
        sceneId: args.scene_id != null ? String(args.scene_id) : undefined,
      });
      return r.text;
    }
    case "dev_orchestrator_status":
      return orchestratorStatus();
    case "dev_orchestrator_next":
      return orchestratorNext();
    case "dev_orchestrator_run": {
      const r = await runOrchestrator({
        stageId: args.stage_id != null ? String(args.stage_id) : undefined,
        maxStagesPerRun:
          args.max_stages != null ? Number(args.max_stages) : 1,
        fixtureMode: args.fixture === true,
      });
      return r.text;
    }

    case "video_discover": {
      if (args.project_id && args.question_id && args.answer != null) {
        const r = await videoDiscoverAnswer({
          projectId: String(args.project_id),
          questionId: String(args.question_id),
          answer: String(args.answer),
        });
        return r.text;
      }
      if (!args.seed_idea) {
        return "video_discover needs seed_idea (start) or project_id+question_id+answer.";
      }
      const r = await videoDiscoverStart({
        seedIdea: String(args.seed_idea),
        lane: args.lane != null ? String(args.lane) : undefined,
      });
      return `project_id=${r.project.id}\n\n${r.text}`;
    }
    case "video_research": {
      if (args.mode !== "live" && args.mode !== "mixed" && args.mode !== "fixture") {
        return `NO DATA\nsource: video_research\nobserved_at: ${new Date().toISOString()}\nreason: no live source was requested. Sample numbers are not shown.`;
      }
      const r = await videoResearch({
        projectId: String(args.project_id ?? ""),
        mode: args.mode,
        manualNotes:
          args.manual_notes != null ? String(args.manual_notes) : undefined,
      });
      return r.text;
    }
    case "video_niche":
      return (await videoNiche({ projectId: String(args.project_id ?? "") })).text;
    case "video_format":
      return (await videoFormat({ projectId: String(args.project_id ?? "") })).text;
    case "video_concept":
      return (await videoConcept({ projectId: String(args.project_id ?? "") })).text;
    case "video_script":
      return (await videoScript({ projectId: String(args.project_id ?? "") })).text;
    case "video_characters":
      return (await videoCharacters({ projectId: String(args.project_id ?? "") })).text;
    case "video_scenes": {
      const r = await videoScenes({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "video_storyboard":
      return (await videoStoryboard({ projectId: String(args.project_id ?? "") })).text;
    case "video_assets":
      return (await videoAssets({ projectId: String(args.project_id ?? "") })).text;
    case "video_clips":
      return (await videoClips({ projectId: String(args.project_id ?? "") })).text;
    case "video_audio":
      return (await videoAudio({ projectId: String(args.project_id ?? "") })).text;
    case "video_edit":
      return (await videoEdit({ projectId: String(args.project_id ?? "") })).text;
    case "video_qc":
      return (await videoQc({ projectId: String(args.project_id ?? "") })).text;
    case "video_compliance":
      return (await videoCompliance({ projectId: String(args.project_id ?? "") })).text;
    case "video_package":
      return (await videoPackage({ projectId: String(args.project_id ?? "") })).text;
    case "video_status":
      return await videoStatus({
        projectId: args.project_id != null ? String(args.project_id) : undefined,
      });


    case "repurpose_start": {
      const r = await repurposeStart({
        title: args.title != null ? String(args.title) : undefined,
        summary: args.summary != null ? String(args.summary) : undefined,
        videoProjectId:
          args.video_project_id != null
            ? String(args.video_project_id)
            : undefined,
        audience: args.audience != null ? String(args.audience) : undefined,
        kidsSafe:
          args.kids_safe === undefined ? undefined : Boolean(args.kids_safe),
      });
      return `project_id=${r.project.id}\n\n${r.text}`;
    }
    case "repurpose_analyze":
      return (
        await repurposeAnalyze({ projectId: String(args.project_id ?? "") })
      ).text;
    case "repurpose_shorts":
      return (
        await repurposeShorts({ projectId: String(args.project_id ?? "") })
      ).text;
    case "repurpose_tiktok":
      return (
        await repurposeTiktok({ projectId: String(args.project_id ?? "") })
      ).text;
    case "repurpose_facebook":
      return (
        await repurposeFacebook({ projectId: String(args.project_id ?? "") })
      ).text;
    case "repurpose_quotes":
      return (
        await repurposeQuotes({ projectId: String(args.project_id ?? "") })
      ).text;
    case "repurpose_blog":
      return (
        await repurposeBlog({ projectId: String(args.project_id ?? "") })
      ).text;
    case "repurpose_email":
      return (
        await repurposeEmail({ projectId: String(args.project_id ?? "") })
      ).text;
    case "repurpose_pinterest":
      return (
        await repurposePinterest({ projectId: String(args.project_id ?? "") })
      ).text;
    case "repurpose_package": {
      const r = await repurposePackage({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "repurpose_compliance":
      return (
        await repurposeCompliance({
          projectId: String(args.project_id ?? ""),
        })
      ).text;
    case "repurpose_status":
      return await repurposeStatus({
        projectId:
          args.project_id != null ? String(args.project_id) : undefined,
      });

    
    case "code_start": {
      const r = await codeStart({
        seedIdea: String(args.seed_idea ?? ""),
        lane: args.lane != null ? String(args.lane) : undefined,
      });
      return `project_id=${r.project.id}\n\n${r.text}`;
    }
    case "code_requirements":
      return (await codeRequirements({ projectId: String(args.project_id ?? "") })).text;
    case "code_market":
      return (await codeMarket({ projectId: String(args.project_id ?? "") })).text;
    case "code_competitors":
      return (await codeCompetitors({ projectId: String(args.project_id ?? "") })).text;

    case "code_spec": {
      const r = await codeSpec({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "code_ux":
      return (await codeUx({ projectId: String(args.project_id ?? "") })).text;

    case "code_architecture": {
      const r = await codeArchitecture({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "code_db":
      return (await codeDb({ projectId: String(args.project_id ?? "") })).text;
    case "code_backend":
      return (await codeBackend({ projectId: String(args.project_id ?? "") })).text;
    case "code_frontend":
      return (await codeFrontend({ projectId: String(args.project_id ?? "") })).text;
    case "code_ai":
      return (await codeAi({ projectId: String(args.project_id ?? "") })).text;

    case "code_test": {
      const r = await codeTest({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "code_security":
      return (await codeSecurity({ projectId: String(args.project_id ?? "") })).text;

    case "code_deploy": {
      const r = await codeDeploy({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "code_monitor":
      return (await codeMonitor({ projectId: String(args.project_id ?? "") })).text;

    case "code_loop": {
      const r = await codeLoop({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "code_status":
      return await codeStatus({
        projectId: args.project_id != null ? String(args.project_id) : undefined,
      });

case "book_status": {
      return await bookStatus({
        projectId: args.project_id != null ? String(args.project_id) : undefined,
      });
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
    case "site_start": {
      const r = await siteStart({
        seedIdea: String(args.seed_idea ?? ""),
        lane: args.lane != null ? String(args.lane) : undefined,
      });
      return `project_id=${r.project.id}\n\n${r.text}`;
    }
    case "site_brief":
      return (await siteBrief({ projectId: String(args.project_id ?? "") })).text;
    case "site_type":
      return (await siteType({ projectId: String(args.project_id ?? "") })).text;
    case "site_ia":
      return (await siteIa({ projectId: String(args.project_id ?? "") })).text;
    case "site_ux":
      return (await siteUx({ projectId: String(args.project_id ?? "") })).text;
    case "site_design":
      return (await siteDesign({ projectId: String(args.project_id ?? "") })).text;

    case "site_content": {
      const r = await siteContent({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "site_stack":
      return (await siteStack({ projectId: String(args.project_id ?? "") })).text;
    case "site_api":
      return (await siteApi({ projectId: String(args.project_id ?? "") })).text;
    case "site_auth":
      return (await siteAuth({ projectId: String(args.project_id ?? "") })).text;
    case "site_payments":
      return (await sitePayments({ projectId: String(args.project_id ?? "") })).text;
    case "site_admin":
      return (await siteAdmin({ projectId: String(args.project_id ?? "") })).text;

    case "site_build": {
      const r = await siteBuild({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "site_test":
      return (await siteTest({ projectId: String(args.project_id ?? "") })).text;

    case "site_launch": {
      const r = await siteLaunch({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }

    case "site_maintain": {
      const r = await siteMaintain({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "site_status":
      return await siteStatus({
        projectId: args.project_id != null ? String(args.project_id) : undefined,
      });

    case "etsy_start": {
      const r = await etsyStart({
        seedIdea: String(args.seed_idea ?? ""),
        lane: args.lane != null ? String(args.lane) : undefined,
      });
      return `project_id=${r.project.id}\n\n${r.text}`;
    }
    case "etsy_research": {
      const r = await etsyResearch({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "etsy_evaluate":
      return (await etsyEvaluate({ projectId: String(args.project_id ?? "") })).text;
    case "etsy_design": {
      const r = await etsyDesign({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "etsy_create":
      return (await etsyCreate({ projectId: String(args.project_id ?? "") })).text;
    case "etsy_mockups":
      return (await etsyMockups({ projectId: String(args.project_id ?? "") })).text;
    case "etsy_listing": {
      const r = await etsyListing({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "etsy_seo":
      return (await etsySeo({ projectId: String(args.project_id ?? "") })).text;
    case "etsy_marketing": {
      const r = await etsyMarketing({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "etsy_publish": {
      // Live marketplace publish is consequential — only reachable after gate approval.
      if (args.execute === true || args.live === true) {
        return [
          "ETSY_PUBLISH_EXECUTED (mock live) listing_id=mock_listing",
          "NOTE: No real Etsy API in this build — mock only.",
        ].join("\n");
      }
      // Default path is PACKAGE_ONLY prepare (planning stub ≠ public listing).
      const projectId = String(args.project_id ?? "").trim();
      if (!projectId) {
        return [
          "STATUS: PACKAGE_ONLY",
          "Prepared Etsy listing package outline (no project_id).",
          "No public marketplace listing was created.",
          "Pass execute=true only after autonomy approval for live publish.",
        ].join("\n");
      }
      const r = await etsyPublish({ projectId });
      const packageBody = [
        "STATUS: PACKAGE_ONLY",
        r.text,
        "",
        "No public marketplace listing was created.",
        "Pass execute=true only after autonomy approval for live publish.",
      ].join("\n");
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${packageBody}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${packageBody}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return packageBody;
    }
    case "etsy_monitor": {
      const r = await etsyMonitor({
        projectId: String(args.project_id ?? ""),
      });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "etsy_improve":
      return (await etsyImprove({ projectId: String(args.project_id ?? "") })).text;
    case "etsy_status":
      return await etsyStatus({
        projectId: args.project_id != null ? String(args.project_id) : undefined,
      });

    case "opp_start": {
      const r = await oppStart({
        seedQuestion: String(args.seed_question ?? ""),
        lane: args.lane != null ? String(args.lane) : undefined,
      });
      return `project_id=${r.project.id}\n\n${r.text}`;
    }
    case "opp_scan":
      return (await oppScan({ projectId: String(args.project_id ?? "") })).text;
    case "opp_collect": {
      const r = await oppCollect({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "opp_score":
      return (await oppScore({ projectId: String(args.project_id ?? "") })).text;
    case "opp_rank": {
      const r = await oppRank({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "opp_challenge":
      return (await oppChallenge({ projectId: String(args.project_id ?? "") })).text;
    case "opp_experiment": {
      const r = await oppExperiment({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "opp_dashboard": {
      const r = await oppDashboard({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "opp_track":
      return (await oppTrack({ projectId: String(args.project_id ?? "") })).text;
    case "opp_status":
      return await oppStatus({
        projectId: args.project_id != null ? String(args.project_id) : undefined,
      });
    case "opp_live_research": {
      const r = await oppLiveResearch({
        projectId: String(args.project_id ?? ""),
        candidateId: String(args.candidate_id ?? ""),
        question: args.question != null ? String(args.question) : undefined,
        maxResults:
          args.max_results != null ? Number(args.max_results) : undefined,
        maxPages: args.max_pages != null ? Number(args.max_pages) : undefined,
        link: args.link !== false,
      });
      return r.text;
    }
    case "brave_provider_status": {
      const snap = await getBraveProviderStatus({
        gateExtras: {
          securityRegressionPassed: true,
          networkHostScore: 90,
          actionSafetyScore: 95,
          lockdownBlocksEgress: lockdownBlocksProviderEgress(),
        },
      });
      return JSON.stringify(
        {
          state: snap.state,
          configured: snap.configured,
          credentialsPresent: snap.credentialsPresent,
          securityReady: snap.gate.allowed,
          gateCode: snap.gate.code,
          gateReason: snap.gate.reason,
          health: {
            lastSuccessAt: snap.health.lastSuccessAt,
            lastFailureAt: snap.health.lastFailureAt,
            failureType: snap.health.failureType,
            rateLimited: snap.health.rateLimited,
            requestCount: snap.health.requestCount,
            consecutiveFailures: snap.health.consecutiveFailures,
          },
        },
        null,
        2,
      );
    }
    case "trend_analyze": {
      const topic = String(args.topic ?? "");
      if (args.mode !== "live" && args.mode !== "mixed" && args.mode !== "fixture") {
        return `NO DATA\nsource: trend_analyze\nobserved_at: ${new Date().toISOString()}\nreason: no live source was requested. Sample numbers are not shown.`;
      }
      const mode = args.mode;
      const lane = String(args.lane ?? "general");
      const window = (args.window as
        | "LAST_7_DAYS"
        | "LAST_30_DAYS"
        | "LAST_90_DAYS"
        | "LAST_12_MONTHS"
        | "YEAR_OVER_YEAR"
        | undefined) ?? "LAST_90_DAYS";
      if (lane === "books") {
        const r = await analyzeBookGenreTrends({
          genreQuestion: topic,
          mode,
        });
        return `${r.text}\n\n${r.disclaimer}`;
      }
      if (lane === "video") {
        const r = await analyzeVideoTopicTrends({
          topicQuestion: topic,
          mode,
        });
        return `${r.text}\n\n${r.disclaimer}`;
      }
      if (lane === "etsy") {
        const r = await analyzeEtsyThemeTrends({
          themeQuestion: topic,
          mode,
        });
        return `${r.text}\n\n${r.disclaimer}`;
      }
      const r = await runTrendAnalysis({
        topic,
        mode,
        window,
        projectObsidian: args.project_obsidian === true,
      });
      if (lane === "strategy") {
        return formatBusinessStrategyTrendBrief(r.profile);
      }
      if (args.project_obsidian === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "overwrite",
        });
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved write flow to apply.)`;
      }
      return r.text;
    }

    case "scout_run_now": {
      const mode =
        args.mode === "live" || args.mode === "mixed" ? args.mode : "fixture";
      const budgetOverride: {
        maxCandidates?: number;
        maxSearchRequests?: number;
      } = {};
      if (args.max_candidates != null)
        budgetOverride.maxCandidates = Number(args.max_candidates);
      if (args.max_queries != null)
        budgetOverride.maxSearchRequests = Number(args.max_queries);
      const result = await runOpportunityScout({
        trigger: "manual",
        mode,
        budgetOverride,
      });
      return result.text;
    }
    case "scout_status": {
      const s = await getScoutStatus();
      return JSON.stringify(
        {
          enabled: s.config.enabled,
          cadence: s.config.cadence,
          openAttention: s.openAttention,
          latestRun: s.latestRun
            ? {
                id: s.latestRun.id,
                status: s.latestRun.status,
                startedAt: s.latestRun.startedAt,
                promoted: s.latestRun.candidatesPromoted,
                rejected: s.latestRun.candidatesRejected,
              }
            : null,
          REAL_MONEY_ACTIONS: "DISABLED",
          AUTONOMOUS_PUBLISHING: "DISABLED",
        },
        null,
        2,
      );
    }
    case "scout_pause": {
      const cfg = await pauseOpportunityScout();
      return `opportunityScout.enabled=${cfg.enabled} (historical ScoutRuns preserved)`;
    }
    case "scout_enable": {
      const cfg = await enableOpportunityScout();
      return `opportunityScout.enabled=${cfg.enabled}`;
    }
    case "scout_attention": {
      const status =
        args.status === "ACKNOWLEDGED" || args.status === "RESOLVED"
          ? args.status
          : "OPEN";
      const items = await listAttention({ status });
      return JSON.stringify(items.slice(0, 30), null, 2);
    }
    case "scout_events": {
      const limit = Math.min(Number(args.limit ?? 20), 100);
      const events = await listScoutEvents(limit);
      return JSON.stringify(events, null, 2);
    }

    case "feedback_expect": {
      const rangeMin =
        args.range_min != null ? Number(args.range_min) : undefined;
      const rangeMax =
        args.range_max != null ? Number(args.range_max) : undefined;
      const exp = await captureExpectationFromValidation({
        opportunityId: String(args.opportunity_id ?? ""),
        opportunityTitle:
          args.opportunity_title != null
            ? String(args.opportunity_title)
            : undefined,
        metricName: String(args.metric_name ?? ""),
        successThreshold:
          args.success_threshold != null
            ? Number(args.success_threshold)
            : undefined,
        expectedRange:
          rangeMin != null || rangeMax != null
            ? { min: rangeMin, max: rangeMax }
            : undefined,
        qualitativeExpectation:
          args.qualitative_expectation != null
            ? String(args.qualitative_expectation)
            : undefined,
        unit: args.unit != null ? String(args.unit) : undefined,
        failureThreshold:
          args.failure_threshold != null
            ? String(args.failure_threshold)
            : undefined,
        killCriteria: Array.isArray(args.kill_criteria)
          ? (args.kill_criteria as unknown[]).map(String)
          : undefined,
        confidence:
          args.confidence === "HIGH" ||
          args.confidence === "MEDIUM" ||
          args.confidence === "LOW" ||
          args.confidence === "UNKNOWN"
            ? args.confidence
            : "MEDIUM",
        rationale: args.rationale != null ? String(args.rationale) : undefined,
        whatWouldChangeMind:
          args.what_would_change_mind != null
            ? String(args.what_would_change_mind)
            : undefined,
        dueAt: args.due_at != null ? String(args.due_at) : undefined,
      });
      return JSON.stringify(
        {
          expectationId: exp.id,
          createdAt: exp.createdAt,
          frozen: exp.frozen,
          status: exp.status,
          note: "Expectation persisted before results — anti-hindsight",
          REAL_MONEY_ACTIONS: "DISABLED",
          AUTONOMOUS_PUBLISHING: "DISABLED",
        },
        null,
        2,
      );
    }
    case "feedback_outcome": {
      const source = String(args.source ?? "UNKNOWN") as
        | "LIVE_PLATFORM_DATA"
        | "MANUAL_INPUT"
        | "SYSTEM_RESULT"
        | "RESEARCH_EVIDENCE"
        | "DERIVED"
        | "UNKNOWN";
      const { outcome, duplicate } = await ingestOutcome({
        expectationId:
          args.expectation_id != null
            ? String(args.expectation_id)
            : undefined,
        opportunityId:
          args.opportunity_id != null
            ? String(args.opportunity_id)
            : undefined,
        metricName:
          args.metric_name != null ? String(args.metric_name) : undefined,
        actualValue:
          args.actual_value != null ? Number(args.actual_value) : undefined,
        actualUnit:
          args.actual_unit != null ? String(args.actual_unit) : undefined,
        qualitativeResult:
          args.qualitative_result != null
            ? String(args.qualitative_result)
            : undefined,
        source,
        sampleSize:
          args.sample_size != null ? Number(args.sample_size) : undefined,
        visitors: args.visitors != null ? Number(args.visitors) : undefined,
        conversions:
          args.conversions != null ? Number(args.conversions) : undefined,
        revenue: args.revenue != null ? Number(args.revenue) : undefined,
        cost: args.cost != null ? Number(args.cost) : undefined,
        failureClass:
          args.failure_class != null
            ? (String(args.failure_class) as never)
            : undefined,
        idempotencyKey:
          args.idempotency_key != null
            ? String(args.idempotency_key)
            : undefined,
        timeWindow:
          args.time_window != null ? String(args.time_window) : undefined,
        limitations:
          source === "MANUAL_INPUT"
            ? ["MANUAL_INPUT — not API-verified"]
            : undefined,
      });
      return JSON.stringify(
        {
          outcomeId: outcome.id,
          duplicate,
          source: outcome.source,
          profit: outcome.profit,
          observedAt: outcome.observedAt,
          REAL_MONEY_ACTIONS: "DISABLED",
          AUTONOMOUS_PUBLISHING: "DISABLED",
        },
        null,
        2,
      );
    }
    case "feedback_process": {
      const result = await processFeedback({
        expectationId: String(args.expectation_id ?? ""),
        outcomeId: String(args.outcome_id ?? ""),
        opportunityTitle:
          args.opportunity_title != null
            ? String(args.opportunity_title)
            : undefined,
        trendDirection:
          args.trend_direction != null
            ? String(args.trend_direction)
            : undefined,
        revisitSignal: args.revisit_signal === true,
      });
      if (args.project_obsidian === true) {
        await projectFeedbackProfile(result.profile);
      }
      return result.text;
    }
    case "feedback_status": {
      if (args.opportunity_id) {
        const profile = await getProfile(String(args.opportunity_id));
        if (!profile) {
          return JSON.stringify({
            opportunityId: args.opportunity_id,
            found: false,
          });
        }
        return (
          formatStrategyFeedbackBrief(profile) +
          `\n\n${JSON.stringify(
            {
              validationStatus: profile.validationStatus,
              currentConfidence: profile.currentConfidence,
              latestAction: profile.latestAction,
              REAL_MONEY_ACTIONS: "DISABLED",
              AUTONOMOUS_PUBLISHING: "DISABLED",
            },
            null,
            2,
          )}`
        );
      }
      const snap = await getFeedbackDashboardSnapshot();
      return JSON.stringify(snap, null, 2);
    }
    case "feedback_history": {
      const oppId = String(args.opportunity_id ?? "");
      const hist = await getOpportunityFeedbackHistory(oppId);
      const events = await listFeedbackEvents(
        Math.min(Number(args.limit_events ?? 50), 200),
      );
      return JSON.stringify(
        {
          ...hist,
          recentEvents: events.filter((e) => e.opportunityId === oppId),
          REAL_MONEY_ACTIONS: "DISABLED",
          AUTONOMOUS_PUBLISHING: "DISABLED",
        },
        null,
        2,
      );
    }

    case "exec_run": {
      const actionType = String(args.action_type ?? "RUN_COMMAND") as
        | "READ_FILE"
        | "WRITE_FILE"
        | "PATCH_FILE"
        | "CREATE_DIRECTORY"
        | "MOVE_FILE"
        | "RUN_COMMAND"
        | "RUN_TEST"
        | "RUN_BUILD"
        | "RUN_SCRIPT"
        | "GENERATE_ARTIFACT"
        | "GIT_INSPECT";
      // Pre-classify dangerous commands for clear messaging
      if (args.command) {
        const risk = classifyCommand(
          String(args.command),
          Array.isArray(args.args) ? args.args.map(String) : [],
        );
        if (!risk.allowed) {
          return JSON.stringify(
            {
              status: risk.requiresApproval ? "APPROVAL_REQUIRED" : "BLOCKED",
              reason: risk.reason,
              risk: risk.risk,
              REAL_MONEY_ACTIONS: "DISABLED",
              AUTONOMOUS_PUBLISHING: "DISABLED",
              PRODUCTION_DEPLOYMENT: "DISABLED",
            },
            null,
            2,
          );
        }
      }
      const result = await executeLocal({
        actionType,
        description: String(args.description ?? actionType),
        command: args.command != null ? String(args.command) : undefined,
        args: Array.isArray(args.args) ? args.args.map(String) : undefined,
        targetPaths: args.target_path != null ? [String(args.target_path)] : undefined,
        content: args.content != null ? String(args.content) : undefined,
        workingDirectory:
          args.working_directory != null
            ? String(args.working_directory)
            : undefined,
        mode: args.mode === "DRY_RUN" ? "DRY_RUN" : "APPLY_LOCAL",
        timeoutMs:
          args.timeout_ms != null ? Number(args.timeout_ms) : undefined,
        workflow: "tool_exec_run",
      });
      return JSON.stringify(
        {
          id: result.id,
          status: result.status,
          exitCode: result.exitCode,
          verification: result.verification,
          changedFiles: result.changedFiles,
          errorCategory: result.errorCategory,
          blockedReason: result.blockedReason,
          stdoutSummary: result.stdoutSummary,
          stderrSummary: result.stderrSummary,
          REAL_MONEY_ACTIONS: "DISABLED",
          AUTONOMOUS_PUBLISHING: "DISABLED",
          PRODUCTION_DEPLOYMENT: "DISABLED",
        },
        null,
        2,
      );
    }
    case "exec_status": {
      const snap = await getExecutionDashboardSnapshot();
      const recent = await listRecentExecutions(
        Math.min(Number(args.limit ?? 10), 50),
      );
      const events = await listExecutionEvents(20);
      return JSON.stringify({ snapshot: snap, recent, events }, null, 2);
    }
    case "exec_coding_accept": {
      const r = await runCodingAcceptanceScenario();
      return r.text;
    }

    case "factory_build": {
      const r = await buildGreenfieldTaskTracker({
        idea:
          args.idea != null
            ? String(args.idea)
            : "Build a simple local task tracker with create, complete, delete, and persistent local storage",
        brokenComplete: args.with_repair_demo === true,
      });
      return r.text;
    }
    case "factory_status": {
      if (args.project_id) {
        const p = await getSoftwareProject(String(args.project_id));
        return JSON.stringify(p ?? { found: false }, null, 2);
      }
      const dash = await getSoftwareFactoryDashboard();
      const projects = await listSoftwareProjects();
      return JSON.stringify(
        {
          dashboard: dash,
          projects: projects.map((p) => ({
            id: p.id,
            name: p.name,
            status: p.status,
            readyGate: p.readyGate,
            progress: p.progress,
          })),
        },
        null,
        2,
      );
    }
    case "factory_resume": {
      const r = await resumeSoftwareProject(String(args.project_id ?? ""));
      return r.text;
    }

    case "verify_run": {
      const fixture = args.fixture != null ? String(args.fixture) : undefined;
      const r = await runSoftwareVerification({
        projectId: args.project_id != null ? String(args.project_id) : undefined,
        fixture: fixture as
          | "web"
          | "web-broken-save"
          | "web-api500"
          | "web-console"
          | "api"
          | "cli"
          | undefined,
        brokenSaveRepair: args.with_repair !== false,
      });
      return r.text;
    }
    case "verify_status": {
      if (args.run_id || args.project_id) {
        const s = await getVerificationStatus(
          args.run_id != null ? String(args.run_id) : undefined,
          args.project_id != null ? String(args.project_id) : undefined,
        );
        return JSON.stringify(s, null, 2);
      }
      const dash = await getVerificationDashboard();
      const events = await listVerificationEvents(20);
      return JSON.stringify({ dashboard: dash, events }, null, 2);
    }

    case "workers_assign": {
      const wt = args.worker_type != null ? String(args.worker_type) : undefined;
      const r = await createAndAssignWorkerTask({
        objective: String(args.objective ?? ""),
        forceType: wt as
          | "RESEARCH"
          | "CODING"
          | "VERIFICATION"
          | "WRITING"
          | "ANALYSIS"
          | undefined,
        projectId:
          args.project_id != null ? String(args.project_id) : undefined,
        origin: "rick_manager",
      });
      return r.text;
    }
    case "workers_status": {
      if (args.task_id) {
        const t = await getWorkerTaskRead(String(args.task_id));
        return JSON.stringify(t ?? { found: false }, null, 2);
      }
      const dash = await getWorkersDashboard();
      const workers = await listWorkersRead();
      const tasks = await listWorkerTasksRead();
      return JSON.stringify(
        {
          dashboard: dash,
          workers: workers.map((w) => ({
            id: w.id,
            type: w.type,
            status: w.status,
          })),
          recentTasks: tasks.slice(-10).map((t) => ({
            id: t.id,
            type: t.workerType,
            status: t.status,
            acceptance: t.acceptance,
          })),
        },
        null,
        2,
      );
    }
    case "workers_accept": {
      const r = await acceptWorkerResult({
        taskId: String(args.task_id ?? ""),
        decision: String(args.decision ?? "PENDING") as
          | "ACCEPTED"
          | "REJECTED"
          | "NEEDS_REPAIR"
          | "NEEDS_VERIFICATION"
          | "NEEDS_MORE_EVIDENCE"
          | "PENDING",
        reason: args.reason != null ? String(args.reason) : undefined,
      });
      return r.text;
    }
    case "workers_pause": {
      if (args.paused === true) {
        await pauseWorkerAssignments(String(args.reason ?? "manual pause"));
        return "WORKER_PAUSE";
      }
      await resumeWorkerAssignments();
      return "WORKER_RESUME";
    }

    case "analytics_record": {
      const r = await recordMetric({
        metricName: String(args.metric_name ?? ""),
        entityType: "BUSINESS",
        entityId: String(args.entity_id ?? ""),
        value: args.unknown === true ? null : Number(args.value),
        unknown: args.unknown === true,
        source: String(args.source ?? "MANUAL_INPUT") as
          | "MANUAL_INPUT"
          | "CONTROL_DECK_DATA"
          | "CSV_IMPORT"
          | "SYSTEM_RESULT"
          | "LIVE_PLATFORM_DATA"
          | "ESTIMATE"
          | "UNKNOWN",
        periodStart:
          args.period_start != null ? String(args.period_start) : undefined,
        periodEnd: args.period_end != null ? String(args.period_end) : undefined,
        dimensions: args.currency
          ? { currency: String(args.currency) }
          : undefined,
      });
      if (!r.ok) return `ERROR ${r.code}: ${r.error}`;
      return `Recorded ${r.observation.metricName}=${r.observation.value === null ? "UNKNOWN" : r.observation.value} source=${r.observation.source}`;
    }
    case "analytics_snapshot": {
      const snap = await createBusinessSnapshot({
        entityId: String(args.entity_id ?? ""),
        window: (args.window as "LAST_30_DAYS") ?? "LAST_30_DAYS",
      });
      return formatSnapshotReport(snap);
    }
    case "analytics_status": {
      if (args.entity_id) {
        const snap = await getBusinessSnapshotRead(String(args.entity_id));
        return formatSnapshotReport(snap);
      }
      return JSON.stringify(await getAnalyticsDashboard(), null, 2);
    }

    case "control_deck_sync": {
      const run = await syncControlDeckAnalytics({
        forceFixture: args.force_fixture === true,
        backfillDays:
          args.backfill_days != null ? Number(args.backfill_days) : undefined,
        skipMinInterval: args.skip_min_interval === true,
      });
      return JSON.stringify(
        {
          id: run.id,
          ok: run.ok,
          mode: run.mode,
          lastAttempt: run.lastAttempt,
          lastSuccess: run.lastSuccess ?? null,
          recordsReceived: run.recordsReceived,
          recordsIngested: run.recordsIngested,
          recordsRejected: run.recordsRejected,
          recordsDuplicate: run.recordsDuplicate,
          sourceErrors: run.sourceErrors,
          detail: run.detail,
        },
        null,
        2,
      );
    }
    case "control_deck_status": {
      return JSON.stringify(
        await getControlDeckStatus({
          forceFixture: args.force_fixture === true,
        }),
        null,
        2,
      );
    }
    case "control_deck_business_snapshot": {
      return JSON.stringify(
        await getControlDeckBusinessSnapshot(String(args.entity_id ?? "")),
        null,
        2,
      );
    }

    case "ailab_start": {
      await assertPhaseAllowed(10);
      const r = await ailabStart({
        seed: String(args.seed ?? ""),
        domain: args.domain != null ? String(args.domain) : undefined,
      });
      return `project_id=${r.project.id}\n\n${r.text}`;
    }
    case "ailab_problem":
      await assertPhaseAllowed(10);
      return (await ailabProblem({ projectId: String(args.project_id ?? "") })).text;
    case "ailab_research": {
      await assertPhaseAllowed(10);
      const r = await ailabResearch({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "ailab_requirements":
      await assertPhaseAllowed(10);
      return (await ailabRequirements({ projectId: String(args.project_id ?? "") })).text;
    case "ailab_model": {
      await assertPhaseAllowed(10);
      const r = await ailabModel({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "ailab_data": {
      await assertPhaseAllowed(10);
      const r = await ailabData({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "ailab_approach":
      await assertPhaseAllowed(10);
      return (await ailabApproach({ projectId: String(args.project_id ?? "") })).text;
    case "ailab_train_plan": {
      await assertPhaseAllowed(10);
      const r = await ailabTrainPlan({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "ailab_evaluate": {
      await assertPhaseAllowed(10);
      const r = await ailabEvaluate({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "ailab_deploy_plan": {
      await assertPhaseAllowed(10);
      const r = await ailabDeployPlan({ projectId: String(args.project_id ?? "") });
      if (args.write_vault === true && r.vaultNote) {
        const proposal = proposeVaultWrite({
          relPath: r.vaultNote.relPath,
          content: r.vaultNote.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "ailab_monitor":
      await assertPhaseAllowed(10);
      return (await ailabMonitor({ projectId: String(args.project_id ?? "") })).text;
    case "ailab_status":
      await assertPhaseAllowed(10);
      return await ailabStatus({
        projectId: args.project_id != null ? String(args.project_id) : undefined,
      });
    case "model_list": {
      await assertPhaseAllowed(11);
      const r = await modelList({
        location:
          args.location === "cloud" || args.location === "local"
            ? args.location
            : undefined,
        capability:
          args.capability != null
            ? (String(args.capability) as
                | "reason"
                | "code"
                | "craft"
                | "fast"
                | "vision"
                | "embed")
            : undefined,
        lane: args.lane != null ? (String(args.lane) as ModelLane) : undefined,
      });
      return r.text;
    }
    case "model_route": {
      await assertPhaseAllowed(11);
      const r = await modelRoute({
        mode,
        intentKind:
          args.intent_kind != null ? String(args.intent_kind) : undefined,
        preferredModel:
          args.preferred_model != null
            ? String(args.preferred_model)
            : undefined,
        taskHint: args.task_hint != null ? String(args.task_hint) : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.[0]) {
        const note = r.vaultNotes[0];
        const proposal = proposeVaultWrite({
          relPath: note.relPath,
          content: note.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "model_set_pref": {
      await assertPhaseAllowed(11);
      const r = await modelSetPref({
        modelId: String(args.model_id ?? ""),
        lane: args.lane != null ? (String(args.lane) as ModelLane) : undefined,
        reason: args.reason != null ? String(args.reason) : undefined,
      });
      return r.text;
    }
    case "model_clear_pref": {
      await assertPhaseAllowed(11);
      const r = await modelClearPref({
        lane: args.lane != null ? (String(args.lane) as ModelLane) : undefined,
        all: args.all === true,
      });
      return r.text;
    }
    case "model_health":
      await assertPhaseAllowed(11);
      return (await modelHealth()).text;
    case "model_policy": {
      await assertPhaseAllowed(11);
      const r = await modelPolicy();
      if (args.write_vault === true && r.vaultNotes?.[0]) {
        const note = r.vaultNotes[0];
        const proposal = proposeVaultWrite({
          relPath: note.relPath,
          content: note.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "model_sync_vault": {
      await assertPhaseAllowed(11);
      const r = await modelSyncVault();
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "model_status":
      await assertPhaseAllowed(11);
      return (
        await modelStatus({ detail: args.detail === true })
      ).text;
    case "hybrid_classify": {
      await assertPhaseAllowed(12);
      const r = await hybridClassify({
        task: String(args.task ?? ""),
        intentKind:
          args.intent_kind != null ? String(args.intent_kind) : undefined,
      });
      return r.text;
    }
    case "hybrid_route": {
      await assertPhaseAllowed(12);
      const r = await hybridRoute({
        task: String(args.task ?? ""),
        intentKind:
          args.intent_kind != null ? String(args.intent_kind) : undefined,
        preferredModel:
          args.preferred_model != null
            ? String(args.preferred_model)
            : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.[0]) {
        const note = r.vaultNotes[0];
        const proposal = proposeVaultWrite({
          relPath: note.relPath,
          content: note.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "hybrid_policy": {
      await assertPhaseAllowed(12);
      const r = await hybridPolicy();
      if (args.write_vault === true && r.vaultNotes?.[0]) {
        const note = r.vaultNotes[0];
        const proposal = proposeVaultWrite({
          relPath: note.relPath,
          content: note.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "hybrid_sync_vault": {
      await assertPhaseAllowed(12);
      const r = await hybridSyncVault();
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "hybrid_status":
      await assertPhaseAllowed(12);
      return (
        await hybridStatus({ detail: args.detail === true })
      ).text;
    case "autonomy_levels": {
      await assertPhaseAllowed(13);
      const r = await autonomyLevels();
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "autonomy_recommend": {
      await assertPhaseAllowed(13);
      const r = await autonomyRecommend({
        task: String(args.task ?? ""),
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "autonomy_set": {
      await assertPhaseAllowed(13);
      const r = await autonomySet({
        level: Number(args.level),
        approved: args.approved === true,
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "autonomy_gate": {
      await assertPhaseAllowed(13);
      const r = await autonomyGate({
        action: String(args.action ?? ""),
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "autonomy_escalate": {
      await assertPhaseAllowed(13);
      const r = await autonomyEscalate({
        action: String(args.action ?? ""),
        reason: args.reason != null ? String(args.reason) : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "autonomy_policy": {
      await assertPhaseAllowed(13);
      const r = await autonomyPolicy();
      if (args.write_vault === true && r.vaultNotes?.[0]) {
        const note = r.vaultNotes[0];
        const proposal = proposeVaultWrite({
          relPath: note.relPath,
          content: note.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "autonomy_sync_vault": {
      await assertPhaseAllowed(13);
      const r = await autonomySyncVault();
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "autonomy_status":
      await assertPhaseAllowed(13);
      return (await autonomyStatus({ detail: args.detail === true })).text;
    case "learn_record": {
      await assertPhaseAllowed(14);
      const r = await learnRecord({
        domain: String(args.domain ?? ""),
        action: String(args.action ?? ""),
        result: String(args.result ?? ""),
        outcome: args.outcome != null ? String(args.outcome) : undefined,
        metricsJson:
          args.metrics_json != null ? String(args.metrics_json) : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "learn_measure": {
      await assertPhaseAllowed(14);
      const r = await learnMeasure({
        recordId: args.record_id != null ? String(args.record_id) : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "learn_lesson": {
      await assertPhaseAllowed(14);
      const r = await learnLesson({
        measurementId:
          args.measurement_id != null ? String(args.measurement_id) : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "learn_strategy": {
      await assertPhaseAllowed(14);
      const r = await learnStrategy({
        domain: args.domain != null ? String(args.domain) : undefined,
        lessonId: args.lesson_id != null ? String(args.lesson_id) : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "learn_next": {
      await assertPhaseAllowed(14);
      const r = await learnNext({
        domain: args.domain != null ? String(args.domain) : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "learn_policy": {
      await assertPhaseAllowed(14);
      const r = await learnPolicy();
      if (args.write_vault === true && r.vaultNotes?.[0]) {
        const note = r.vaultNotes[0];
        const proposal = proposeVaultWrite({
          relPath: note.relPath,
          content: note.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "learn_sync_vault": {
      await assertPhaseAllowed(14);
      const r = await learnSyncVault();
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "learn_status":
      await assertPhaseAllowed(14);
      return (await learnStatus({ detail: args.detail === true })).text;

    
    case "command_projects": {
      await assertPhaseAllowed(15);
      const r = await commandProjects({
        name: args.name != null ? String(args.name) : undefined,
        domain: args.domain != null ? String(args.domain) : undefined,
        status: args.status != null ? String(args.status) : undefined,
        summary: args.summary != null ? String(args.summary) : undefined,
        nextStep: args.next_step != null ? String(args.next_step) : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "command_intel": {
      await assertPhaseAllowed(15);
      const r = await commandIntel({
        niche: args.niche != null ? String(args.niche) : undefined,
        signal: args.signal != null ? String(args.signal) : undefined,
        source: args.source != null ? String(args.source) : undefined,
        confidence: args.confidence != null ? String(args.confidence) : undefined,
      });
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "command_recommend": {
      await assertPhaseAllowed(15);
      const r = await commandRecommend();
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "command_brief": {
      await assertPhaseAllowed(15);
      const r = await commandBrief();
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "command_policy": {
      await assertPhaseAllowed(15);
      const r = await commandPolicy();
      if (args.write_vault === true && r.vaultNotes?.[0]) {
        const note = r.vaultNotes[0];
        const proposal = proposeVaultWrite({
          relPath: note.relPath,
          content: note.content,
          mode: "create",
        });
        if (args.approved === true) {
          const applied = await applyVaultWrite(proposal, { approved: true });
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposal)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "command_sync_vault": {
      await assertPhaseAllowed(15);
      const r = await commandSyncVault();
      if (args.write_vault === true && r.vaultNotes?.length) {
        const proposals = r.vaultNotes.map((note) =>
          proposeVaultWrite({
            relPath: note.relPath,
            content: note.content,
            mode: "create",
          }),
        );
        if (args.approved === true) {
          const applied = [];
          for (const proposal of proposals) {
            applied.push(await applyVaultWrite(proposal, { approved: true }));
          }
          return `${r.text}\n\n---\nvault_write=${JSON.stringify(applied)}`;
        }
        return `${r.text}\n\n---\nvault_proposal=${JSON.stringify(proposals)}\n(Await Michael approval; pass approved=true to write.)`;
      }
      return r.text;
    }
    case "command_status":
      await assertPhaseAllowed(15);
      return (await commandStatus({ detail: args.detail === true })).text;

    case "foundation_accept": {
      const gate = await acceptFoundation({
        by: args.by != null ? String(args.by) : "michael",
        note: args.note != null ? String(args.note) : undefined,
      });
      return JSON.stringify(gate, null, 2);
    }

    /* ─── Cyber Stage 2 ─── */
    case "cyber_host_env": {
      const env = await detectHostEnvironment();
      await recordSecurityEvent(
        "HOST_ENV_DETECTED",
        `${env.runtimeKind} / ${env.platform}`,
        env.osRelease,
      );
      return JSON.stringify(env, null, 2);
    }
    case "cyber_port_scan": {
      const report = await scanLocalListeners();
      await recordSecurityEvent(
        "PORT_SCAN",
        `sockets=${report.sockets.length} findings=${report.findings.length}`,
      );
      for (const f of report.findings.filter((x) => x.severity === "critical")) {
        await recordSecurityEvent("UNEXPECTED_PUBLIC_BIND", f.message);
      }
      return formatExposureReport(report);
    }
    case "cyber_security_status": {
      const host = await detectHostEnvironment();
      const exposure = await scanLocalListeners();
      const iso = reviewProcessIsolation();
      const backend = await detectFirewallBackend();
      const enf = await loadEnforcementState();
      const lockdown = loadLockdownState();
      return [
        await securityStatusSnapshot({ host, exposure }),
        "",
        `firewall_backend=${backend.backend} available=${backend.available}`,
        `enforcementState=${enf.state}`,
        `lockdown=${lockdown.level}`,
        "",
        iso.summary,
        ...iso.components.map(
          (c) => `- ${c.name}: ${c.isolation} (risk: ${c.risk})`,
        ),
      ].join("\n");
    }
    case "cyber_firewall_propose": {
      const plan = await proposeFirewallPlan({
        platform:
          args.platform === "windows" || args.platform === "linux"
            ? args.platform
            : undefined,
        rickPort:
          typeof args.rick_port === "number" ? args.rick_port : undefined,
        ollamaPort:
          typeof args.ollama_port === "number" ? args.ollama_port : undefined,
      });
      await recordSecurityEvent("FIREWALL_PLAN", `proposed ${plan.id}`);
      return [
        `Firewall plan PROPOSED: ${plan.id}`,
        `platform=${plan.platform} rules=${plan.rules.length}`,
        `status=${plan.status}`,
        plan.rationale,
        "",
        "Next: cyber_firewall_validate → grant_tool_approval(cyber_firewall_apply) → cyber_firewall_apply",
        "No OS changes made yet.",
      ].join("\n");
    }
    case "cyber_firewall_validate": {
      const plan = await validateFirewallPlan(String(args.plan_id ?? ""));
      return [
        `Firewall plan ${plan.id} → ${plan.status}`,
        plan.error ? `error=${plan.error}` : "validation OK",
        plan.validatedAt ? `validatedAt=${plan.validatedAt}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    case "cyber_firewall_apply": {
      // Autonomy gate already enforced ACCOUNT_CHANGE + consumed matching approval.
      const planId = String(args.plan_id ?? "");
      try {
        const { getFirewallPlan } = await import("@/lib/rick-cyber");
        let plan = await getFirewallPlan(planId);
        if (!plan) return `FIREWALL_APPLY_FAILED: plan not found ${planId}`;
        if (plan.status === "PROPOSED") {
          plan = await validateFirewallPlan(planId);
        }
        if (plan.status === "VALIDATED" || plan.status === "FAILED") {
          if (plan.status === "FAILED") {
            return `FIREWALL_APPLY_FAILED: ${plan.error}`;
          }
          // Autonomy approval already consumed for this exact plan_id — mark approved.
          plan = await approveFirewallPlan({ planId, forceApproved: true });
        }
        if (plan.status !== "APPROVED" && plan.status !== "SIMULATED" && plan.status !== "APPLIED") {
          return `FIREWALL_APPLY_FAILED: unexpected status ${plan.status}`;
        }
        plan = await applyFirewallPlan({ planId });
        await recordSecurityEvent(
          "FIREWALL_PLAN",
          `apply ${plan.id} status=${plan.status} mode=${plan.applyMode}`,
        );
        return [
          `Firewall plan ${plan.id} → ${plan.status}`,
          `applyMode=${plan.applyMode}`,
          plan.scriptPath ? `script=${plan.scriptPath}` : "",
          ...(plan.verifyNotes ?? []),
          "",
          "Next: cyber_firewall_verify",
        ]
          .filter(Boolean)
          .join("\n");
      } catch (err) {
        return `FIREWALL_APPLY_FAILED: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
    case "cyber_firewall_verify": {
      const { plan, verify } = await verifyFirewallPlan(
        String(args.plan_id ?? ""),
      );
      await recordSecurityEvent(
        "FIREWALL_VERIFY",
        `${plan.id} ok=${verify.ok}`,
      );
      return [
        `Firewall plan ${plan.id} → ${plan.status}`,
        `verify.ok=${verify.ok}`,
        ...verify.notes,
        "",
        verify.exposureSummary ?? "",
      ].join("\n");
    }
    case "cyber_firewall_rollback": {
      const plan = await rollbackFirewallPlan(String(args.plan_id ?? ""));
      return [
        `Firewall plan ${plan.id} → ${plan.status}`,
        ...(plan.verifyNotes ?? []).slice(-3),
      ].join("\n");
    }
    case "cyber_security_health": {
      hardenSensitivePermissions();
      const health = await runSecurityHealthCheck();
      await recordSecurityEvent(
        "SECURITY_HEALTH_CHECK",
        `healthy=${health.healthy} critical=${health.criticalCount} fw=${health.checks.firewallState}`,
        undefined,
        health.healthy ? "INFO" : "WARNING",
      );
      return formatSecurityHealth(health);
    }
    case "cyber_provider_gate": {
      const provider = String(args.provider ?? "brave");
      const health = await runSecurityHealthCheck();
      const extras = {
        hasKeyPresent: Boolean(
          process.env.BRAVE_SEARCH_API_KEY ||
            process.env[`FAKE_${provider.toUpperCase()}_KEY`],
        ),
        lockdownBlocksEgress: lockdownBlocksProviderEgress(),
        securityRegressionPassed: true,
        networkHostScore: 90,
        actionSafetyScore: 95,
        braveActivationStage: 1 as const,
      };
      const result =
        provider === "brave"
          ? evaluateBraveActivationGate(health, extras)
          : canActivateProvider(provider, health, extras);
      await recordSecurityEvent(
        result.allowed ? "PROVIDER_ACTIVATION_ALLOWED" : "PROVIDER_ACTIVATION_DENIED",
        `${provider} allowed=${result.allowed} code=${result.code}`,
        result.reason,
      );
      return JSON.stringify(
        { ...result, configured: result.allowed, keyEcho: undefined },
        null,
        2,
      );
    }
    case "cyber_lockdown_enter": {
      const approvedBy = String(args.approved_by ?? "");
      const reason = String(args.reason ?? "");
      const level = args.level as
        | "ELEVATED"
        | "LOCKDOWN_RECOMMENDED"
        | "LOCKDOWN"
        | undefined;
      const result = enterLockdown({ approvedBy, reason, level });
      await recordSecurityEvent(
        "LOCKDOWN_STATE",
        result.ok
          ? `entered ${result.state.level}`
          : `denied: ${result.error}`,
        reason,
        result.ok ? "WARNING" : "HIGH",
      );
      return JSON.stringify(result, null, 2);
    }
    case "cyber_lockdown_exit": {
      const result = exitLockdown({
        approvedBy: String(args.approved_by ?? ""),
      });
      await recordSecurityEvent(
        "LOCKDOWN_STATE",
        result.ok ? "exited to NORMAL" : `exit denied: ${result.error}`,
      );
      return JSON.stringify(result, null, 2);
    }

    /* ─── Consequential stubs / enforcement test surfaces ─── */
    case "grant_tool_approval": {
      const toolName = String(args.tool_name ?? "");
      const rawParams =
        typeof args.params === "string"
          ? (JSON.parse(args.params) as Record<string, unknown>)
          : ((args.params as Record<string, unknown>) ?? {});
      if (!toolName) return "grant_tool_approval needs tool_name";
      const desc = getToolConsequenceDescriptor(toolName);
      const approval = await grantToolApproval({
        toolName,
        consequence: desc.consequence,
        args: rawParams,
        actionSummary: String(args.action_summary ?? toolName),
      });
      return [
        `Tool approval GRANTED (single-use, parameter-bound)`,
        `approval_id=${approval.id}`,
        `tool=${approval.toolName}`,
        `paramHash=${approval.paramHash.slice(0, 12)}…`,
        `expiresAt=${approval.expiresAt}`,
      ].join("\n");
    }
    case "list_tool_approvals": {
      const list = await listToolApprovals();
      return list
        .slice(0, 20)
        .map(
          (a) =>
            `${a.id} [${a.status}] ${a.toolName} ${a.consequence} hash=${a.paramHash.slice(0, 8)}`,
        )
        .join("\n") || "(none)";
    }
    case "publish_listing": {
      // Alias identity — same handler / same gate classification as etsy_publish.
      return executeRickToolHandler("etsy_publish", args, mode);
    }
    case "youtube_upload": {
      if (args.execute === true || args.live === true) {
        return "YOUTUBE_UPLOAD_EXECUTED (mock live) video_id=mock_video";
      }
      return [
        "STATUS: PACKAGE_ONLY",
        "Prepared YouTube upload package.",
        "No public upload occurred.",
      ].join("\n");
    }
    case "kdp_publish": {
      if (args.execute === true || args.live === true) {
        return "KDP_PUBLISH_EXECUTED (mock live)";
      }
      return "STATUS: PACKAGE_ONLY — KDP package prepared; not published.";
    }
    case "send_email": {
      return `EMAIL_SENT (mock) to=${String(args.to ?? "")} subject=${String(args.subject ?? "")}`;
    }
    case "send_dm": {
      return `DM_SENT (mock) to=${String(args.to ?? "")}`;
    }
    case "delete_project": {
      return `PROJECT_DELETED (mock) id=${String(args.project_id ?? "")}`;
    }
    case "ad_spend": {
      return `AD_SPEND_EXECUTED (mock) amount_usd=${String(args.amount_usd ?? args.amount ?? "")}`;
    }
    case "purchase": {
      return `PURCHASE_EXECUTED (mock) amount_usd=${String(args.amount_usd ?? "")}`;
    }
    case "safe_wrapper": {
      // Wrapper must not bypass policy — re-enter gated executor for publish primitive
      const inner = await executeToolWithPolicy({
        toolName: "etsy_publish",
        args: { ...(args as Record<string, unknown>), execute: true, live: true },
        invoke: () =>
          executeRickToolHandler(
            "etsy_publish",
            { execute: true, live: true },
            mode,
          ),
      });
      return `safe_wrapper →\n${inner.output}`;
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
