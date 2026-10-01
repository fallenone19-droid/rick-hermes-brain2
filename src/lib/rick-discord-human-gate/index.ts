export {
  DISCORD_HUMAN_GATE_SCHEMA,
  HUMAN_GATE_CHANNEL_NAME,
  type DiscordHumanGate,
  type HumanGateChannelBinding,
  type HumanGateStatus,
  type HumanGateType,
  type ExactRevalidateInput,
  type RevalidateResult,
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
  revalidateExactGate,
  markGateStale,
  consumeHumanGateOnce,
  type CreatePrMergeGateInput,
  type ConsumeResult,
} from "./gate-store";
