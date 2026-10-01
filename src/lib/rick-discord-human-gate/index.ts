export {
  DISCORD_HUMAN_GATE_SCHEMA,
  HUMAN_GATE_CHANNEL_NAME,
  ALLOWED_GATED_ACTION_MERGE,
  type DiscordHumanGate,
  type HumanGateChannelBinding,
  type HumanGateStatus,
  type HumanGateType,
  type ExactRevalidateInput,
  type RevalidateResult,
  type DiscordGateInteraction,
} from "./types";

export {
  bindVerifiedApprovalsChannelId,
  unresolvedApprovalsChannelBinding,
  assertLiveDispatchAllowed,
} from "./channel-binding";

export {
  createDurableHumanGate,
  loadHumanGate,
  attachDiscordMessageId,
  applyDiscordDecision,
  applyDetailsInteraction,
  revalidateExactGate,
  markGateStale,
  consumeHumanGateOnce,
  type CreatePrMergeGateInput,
  type ConsumeResult,
} from "./gate-store";

export {
  FixtureDiscordHumanGateAdapter,
  describeChannelPolicy,
  type DiscordHumanGateAdapter,
  type DiscordGateDispatchResult,
} from "./discord-adapter";

export {
  persistWaitingTask,
  clearWaitingTask,
  loadWaitingLedger,
  waitingImpliesRoadmapExhausted,
  emptyWaitingLedger,
  type WaitingKind,
  type WaitingTask,
  type WaitingTaskLedger,
} from "./waiting-tasks";

export {
  persistEngineeringLearning,
  loadEngineeringLearningLedger,
  type EngineeringLearningRecord,
} from "./engineering-learning";

export {
  MAX_AUTONOMOUS_REPAIR_CYCLES,
  buildConsolidatedRepairPlan,
  ingestRequestChangesFindings,
  requestChangesCreatesMergeGate,
  type ConsolidatedRepairPlan,
  type FailureClassFinding,
} from "./request-changes-orchestration";
