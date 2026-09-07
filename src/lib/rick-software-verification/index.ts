/**
 * Rick Software Verification Stage 2 — public API.
 * Local app launch + localhost browser/UI workflows + repair loop.
 */
export * from "./types";
export {
  runSoftwareVerification,
  formatVerificationReport,
  checkStaleVerification,
  testExternalNavigationBlocked,
} from "./engine";
export { workflowsForProject } from "./workflows";
export {
  detectChrome,
  launchLocalBrowser,
  type LocalBrowserSession,
} from "./browser";
export {
  startLocalApp,
  stopLocalApp,
  healthCheck,
  type AppHandle,
} from "./app-lifecycle";
export {
  prepareWebCrudFixture,
  prepareApiFixture,
  prepareCliFixture,
} from "./fixtures";
export {
  getRun,
  listRuns,
  latestRunForProject,
  listWorkflows,
  saveRun,
  recoverOrphanedVerificationRuns,
  __resetVerificationStore,
  getVerifiedHash,
  setVerifiedHash,
} from "./persistence";
export {
  emitVerificationEvent,
  listVerificationEvents,
  __resetVerificationEvents,
} from "./events";
export {
  getVerificationStatus,
  getVerificationDashboard,
  projectVerificationReport,
} from "./read-model";
export { projectVerificationNote, formatVerificationNote } from "./obsidian";
export { newVerificationId } from "./ids";
