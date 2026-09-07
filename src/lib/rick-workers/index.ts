/**
 * Rick Multi-Agent Workers Stage 1 — public API.
 * Rick = manager. Workers = bounded specialists. No free swarm.
 */
export * from "./types";
export { cloneDefaultWorkers, DEFAULT_WORKERS } from "./registry";
export {
  routeWorkerTask,
  inferCapabilities,
  assertWorkerCanRun,
} from "./router";
export {
  toolAllowedForWorker,
  workerMayInvokeTool,
} from "./tool-scope";
export {
  canStartTask,
  snapshotConcurrency,
  dependenciesSatisfied,
} from "./concurrency";
export {
  listWorkers,
  getWorker,
  saveWorker,
  listTasks,
  getTask,
  saveTask,
  listResults,
  getResult,
  listReliability,
  recoverOrphanedWorkerTasks,
  getPauseState,
  setPauseState,
  getRoutingPref,
  setRoutingPref,
  __resetWorkersStore,
  recordReliabilityEvent,
} from "./persistence";
export {
  emitWorkerEvent,
  listWorkerEvents,
  __resetWorkerEvents,
} from "./events";
export {
  createAndAssignWorkerTask,
  runWorkerTask,
  acceptWorkerResult,
  retryWorkerTask,
  reassignWorkerTask,
  runCodingThenVerify,
  scoutDelegateBounded,
  pauseWorkerAssignments,
  resumeWorkerAssignments,
  formatWorkerTaskReport,
  getConcurrencySnapshot,
} from "./engine";
export {
  listWorkersRead,
  getWorkerRead,
  listWorkerTasksRead,
  getWorkerTaskRead,
  getWorkerReliabilityRead,
  getWorkersDashboard,
} from "./read-model";
export { projectWorkerNote } from "./obsidian";
export { newWorkerId } from "./ids";
