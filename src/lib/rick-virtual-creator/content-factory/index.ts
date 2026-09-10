export type {
  CaptionPackage,
  ContentBrief,
  ContentFactoryStore,
  ContentFormat,
  ContentIdea,
  ContentPackage,
  ContentStatus,
  ContentVersionSnapshot,
  EvidenceLabel,
  ImagePromptPackage,
  RepairRecord,
  ScriptPackage,
  TrendInput,
  ValidationFinding,
  ValidationKind,
  ValidationSeverity,
  VideoPromptPackage,
} from "./types";

export { CONTENT_FACTORY_SAFETY } from "./types";

export {
  CONTENT_FACTORY_STORE_RELATIVE,
  contentFactoryStorePath,
  emptyContentFactoryStore,
  hashEntity,
  loadContentFactoryStore,
  pushContentVersion,
  saveContentFactoryStore,
  sha256,
  shortId,
} from "./store";

export {
  acceptInternal,
  assertContentFactorySafetyLocked,
  assertHonestTrendEvidence,
  buildContentPackage,
  createContentBrief,
  detectDuplicateIdea,
  getContentPackage,
  listContentPackages,
  proposeContentIdea,
  repairContentPackage,
  rollbackContentPackage,
  updateContentStatus,
  validateContentPackage,
} from "./engine";
export type { BuildPackageInput, CreateBriefInput } from "./engine";

export {
  formatContentFactoryReport,
  runContentFactoryAcceptance,
} from "./acceptance";
export type { AcceptanceCheck, AcceptanceReport } from "./acceptance";
