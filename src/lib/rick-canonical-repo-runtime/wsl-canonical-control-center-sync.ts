/**
 * Re-export WSL canonical Control Center sync helpers (implementation lives in
 * control-center/lib/wsl-canonical-cc-sync.js for node --test compatibility).
 */
export {
  DEFAULT_WSL_CANONICAL_RUNTIME,
  DEFAULT_WSL_CANONICAL_CONTROL_CENTER,
  CONTROL_CENTER_DEPLOYED_MANIFEST,
  RUNTIME_SYNC_MANIFEST,
  CC_TOP_LEVEL_FILES,
  CC_SYNC_DIRS,
  CC_PRESERVE_NAMES,
  CC_REQUIRED_AFTER_SYNC,
  CC_SAMPLE_HASH_RELS,
  computeControlCenterPayloadHash,
  readJsonFile,
  deployWslCanonicalControlCenterFromStaging,
  samplePayloadHashes,
  hashesMatchWherePresent,
  verifyFinalCanonicalSync,
  analyzeSyncHermesWslCcCopy,
} from "../../../control-center/lib/wsl-canonical-cc-sync.js";
