/**
 * Rick Execution Engine Stage 1 — public API.
 */
export * from "./types";
export {
  projectRoot,
  executionWorkRoot,
  executionFixturesRoot,
  allowedRoots,
  resolveExecutionPath,
  isProtectedPath,
  ensureExecutionDirs,
  sha256,
} from "./roots";
export { classifyCommand } from "./classifier";
export {
  safeReadFile,
  safeWriteFile,
  safePatchFile,
  safeCreateDirectory,
  safeMoveFile,
} from "./files";
export { runSafeCommand, parseTestOutput } from "./runner";
export { runVerificationPlan } from "./verify";
export {
  executeLocal,
  executeWithRepair,
  classifyCommand as classifyExecutionCommand,
} from "./engine";
export {
  prepareCodingFixture,
  runCodingAcceptanceScenario,
  runUnfixableRepairScenario,
  booksConsumerPrepareManuscriptDir,
  videoConsumerPrepareShotList,
  dataConsumerTransformJson,
} from "./consumers";
export { registerArtifact } from "./artifacts";
export { recordExecutionFeedback } from "./feedback-bridge";
export { emitExecutionEvent, listExecutionEvents } from "./events";
export {
  listActiveExecutions,
  listRecentExecutions,
  listFailedExecutions,
  listChangedFiles,
  getExecutionDashboardSnapshot,
} from "./read-model";
export {
  __resetExecutionStore,
  recoverOrphanedExecutions,
  listResults,
  listArtifacts,
  listReliability,
  listFileChanges,
  saveResult,
  newExecId,
  getRequest,
  getResult,
} from "./persistence";
export { projectExecutionResult, formatExecutionNote } from "./obsidian";
