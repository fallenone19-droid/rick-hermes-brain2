export type {
  CanonFact,
  CharacterCanon,
  CharacterIdentity,
  CharacterStatus,
  CharacterStore,
  ConsistencyFinding,
  ConsistencyKind,
  ConsistencySeverity,
  ContentContextPackage,
  VersionSnapshot,
  VisualBible,
  VoiceBible,
} from "./types";

export { CHARACTER_ENGINE_SAFETY } from "./types";

export {
  CHARACTER_STORE_RELATIVE,
  characterStorePath,
  emptyStore,
  hashEntity,
  loadCharacterStore,
  pushVersion,
  saveCharacterStore,
  sha256,
  shortId,
} from "./store";

export {
  acceptCanonical,
  addCanonFact,
  applyRetcon,
  assertNoLivePersonClaim,
  assertSafetyLocked,
  buildContentContextPackage,
  checkConsistency,
  createCharacter,
  getCharacter,
  isTransparencyRequired,
  listCharacters,
  rollbackToVersion,
  setVisualBible,
  setVoiceBible,
  updateCharacterStatus,
} from "./engine";
export type { CreateCharacterInput } from "./engine";

export {
  formatCharacterEngineReport,
  runCharacterEngineAcceptance,
} from "./acceptance";
export type { AcceptanceCheck, AcceptanceReport } from "./acceptance";
