/**
 * Rick Human-Gate Policy — public API (SSOT).
 */
export {
  HUMAN_GATE_POLICY_SCHEMA,
  HUMAN_GATE_POLICY_VERSION,
  type GatedPolicyKind,
  type AlonePolicyKind,
  type PolicyKind,
  type PolicyVerdict,
  type ClassifyHumanGateActionInput,
  type ClassifyHumanGateActionResult,
  type QuietHoursConfig,
  type QuietHoursSnapshot,
  type HumanGateQueueItem,
  type HumanGateBatchMember,
  type HumanGateBatch,
  type AloneActivityRecord,
  type PolicyDocumentSection,
  type HumanGatePolicyDocument,
} from "./types";

export {
  QUIET_HOURS,
  GATED_POLICY_KINDS,
  ALONE_POLICY_KINDS,
  GATED_POLICY_LINES,
  ALONE_POLICY_LINES,
  buildHumanGatePolicyDocument,
  policyKindFromRequestedAction,
} from "./policy";

export { classifyHumanGateAction } from "./classify";

export {
  indianapolisParts,
  isQuietHours,
  nextQuietHoursFlushAt,
  alreadyPostedStaysClickableDuringQuietHours,
  snapshotQuietHours,
  mayPostGateNow,
} from "./quiet-hours";

export {
  newBatchId,
  policyKindForGate,
  toBatchMember,
  groupSameKindForBatch,
  buildHumanGateBatch,
  applyBatchRevalidationDrops,
  buildBatchGateMessageContent,
  batchContentSha256,
  type BatchableGateLike,
} from "./batch";

export {
  humanGatePolicyStoreRoot,
  enqueueQuietHoursGate,
  listQuietHoursQueue,
  saveHumanGateBatch,
  loadHumanGateBatch,
  listHumanGateBatches,
  flushQuietHoursQueueToBatches,
} from "./queue";

export { logAloneActivity, listAloneActivity } from "./alone-activity";

export {
  enforceHumanGatePolicy,
  requiresHumanGate,
  type EnforceHumanGatePolicyInput,
  type EnforceHumanGatePolicyResult,
} from "./enforce";

export {
  getPolicyDocument,
  renderPolicyDocumentHtml,
  renderQueueHtml,
  renderBatchesHtml,
  renderAloneActivityHtml,
  buildQuietHoursBannerHtml,
  type HumanGatePolicyCcView,
} from "./presentation";

export {
  encodeBatchCustomId,
  decodeBatchCustomId,
  buildBatchGateComponents,
  planSameKindDispatch,
  type SameKindDispatchPlan,
} from "./dispatch-plan";

export {
  approveHumanGateBatch,
  type BatchMemberRevalidateFn,
  type BatchApproveResult,
} from "./batch-approve";
