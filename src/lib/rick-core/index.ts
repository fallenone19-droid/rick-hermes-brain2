export type {
  IntentKind,
  IntentResult,
  Task,
  Plan,
  ApprovalRequest,
} from "@/lib/rick-core/types";
export {
  classifyIntent,
  brainstormAcceptanceReply,
  isFactoryStray,
  strayReply,
} from "@/lib/rick-core/intent";
export {
  RICK_CORE_TOOLS,
  buildRickSystemPrompt,
  executeRickTool,
  executeRickToolHandler,
} from "@/lib/rick-core/tools";
export { VAULT_DIRECTORIES, vaultNoteStub, resolveVaultRoot } from "@/lib/rick-core/obsidian";
export { verifyCoreFoundation, formatVerify } from "@/lib/rick-core/verify";
export { routeModel } from "@/lib/rick-core/models";
export {
  queueResearchQuestion,
  webResearchHook,
  listResearchQueue,
  markResearchDone,
} from "@/lib/rick-core/research";
export {
  runResearch,
  promoteQueuedResearch,
  scoreNicheOnly,
  compareNiches,
  formatOpportunityCard,
} from "@/lib/rick-research/pipeline";
