/**
 * Rick Software Factory Stage 1 — public API.
 */
export * from "./types";
export {
  createSoftwareProject,
  planSoftwareProject,
  buildGreenfieldTaskTracker,
  addFeatureToExistingProject,
  runBlockedDependencyProject,
  resumeSoftwareProject,
  recommendLocalPrototypeFromOpportunity,
  formatResult,
} from "./engine";
export {
  generateRequirements,
  generateArchitecture,
  inferProjectType,
} from "./planning";
export {
  getProject,
  listProjects,
  listMilestones,
  getMilestone,
  saveProject,
  __resetFactoryStore,
  assertScoutPrototypeBudget,
  consumeScoutPrototype,
  wasProcessed,
} from "./persistence";
export { emitFactoryEvent, listFactoryEvents, __resetFactoryEvents } from "./events";
export {
  listSoftwareProjects,
  getSoftwareProject,
  listSoftwareMilestones,
  listCodingTasks,
  getBuildStatus,
  getAcceptanceStatus,
  listSoftwareArtifacts,
  getSoftwareFactoryDashboard,
} from "./read-model";
export { projectFactoryNote, formatFactoryNote } from "./obsidian";
