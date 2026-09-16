/**
 * Path surface + semantic classification.
 * Semantic classification is authoritative for safety.
 */
import {
  ALWAYS_HUMAN_SENSITIVE_PATH_RES,
  SENSITIVE_CONTENT_MARKERS,
  type BookkeepingEvidence,
  type PathSurfaceClass,
  type SafeMergeClassification,
  type SemanticClass,
} from "./types";

const ORDINARY_APP_RE =
  /^(src\/lib\/rick-[a-z0-9-]+\/|scripts\/rick-[a-z0-9-]+|control-center\/|package\.json$)/i;
const BOOKKEEPING_PATH_RE =
  /(ACTIVE-PHASE\.md$|\.hermes\/development\/(AUTONOMOUS_CONTROLLER|CURRENT_CHECKPOINT|RICK_BUILD_ROADMAP)\.json$|\.hermes\/development\/audits\/|\.hermes\/development\/supervisor\/reviews\/|\.hermes\/development\/stages\/)/i;
const TESTS_SCRIPTS_RE =
  /(^|\/)(fixtures?|__fixtures__|testdata)(\/|$)|\.test\.(ts|js|tsx)$|scripts\/rick-.*-(smoke|audit)\.ts$/i;
const LEGACY_NARROW_RE =
  /^(docs\/|rick\/.*\.md$)|(^|\/)(reports?|audits?)(\/|$)|_REPORT\.md$|_AUDIT\.md$|\.hermes\/development\/reports\/|(^|\/)(fixtures?|__fixtures__|testdata)(\/|$)|\.projection\.(json|ts)$|^src\/lib\/rick-dev-orchestrator\//i;

export function classifyPathSurface(file: string): PathSurfaceClass {
  if (ALWAYS_HUMAN_SENSITIVE_PATH_RES.some((re) => re.test(file))) {
    return "SENSITIVE_SURFACE";
  }
  if (BOOKKEEPING_PATH_RE.test(file)) return "STAGE_BOOKKEEPING";
  if (TESTS_SCRIPTS_RE.test(file)) return "TESTS_SCRIPTS";
  if (LEGACY_NARROW_RE.test(file)) return "LEGACY_NARROW_SAFE";
  if (ORDINARY_APP_RE.test(file)) return "ORDINARY_APP";
  return "AMBIGUOUS";
}

export function bookkeepingEvidenceValid(
  evidence: BookkeepingEvidence | null | undefined,
): boolean {
  if (!evidence) return false;
  return (
    evidence.verifiedFromReceipts &&
    evidence.consistentWithHashes &&
    evidence.doesNotAlterAuthorityBehavior &&
    evidence.doesNotAlterPolicyMeaning
  );
}

export function classifySemantic(opts: {
  file: string;
  content?: string | null;
  bookkeepingEvidence?: BookkeepingEvidence | null;
}): SemanticClass {
  const surface = classifyPathSurface(opts.file);
  if (surface === "SENSITIVE_SURFACE") return "SENSITIVE_POLICY";

  const content = opts.content || "";
  if (content && SENSITIVE_CONTENT_MARKERS.some((re) => re.test(content))) {
    return "SENSITIVE_POLICY";
  }

  // Content-level policy meaning changes inside bookkeeping paths
  if (surface === "STAGE_BOOKKEEPING") {
    if (
      /BUSINESS_OPERATIONS_GATE\s*=\s*false|autoMergeEligible\s*:\s*true|humanGate\s*:\s*false|LOCKED-PLAN|Charter\s*L[34]/i.test(
        content,
      )
    ) {
      return "SENSITIVE_POLICY";
    }
    if (bookkeepingEvidenceValid(opts.bookkeepingEvidence)) {
      return "MECHANICAL_BOOKKEEPING";
    }
    // Without verified bookkeeping evidence, fail closed
    if (!content) return "AMBIGUOUS";
    // Content present and no sensitive markers — still require evidence for auto-merge
    return "AMBIGUOUS";
  }

  if (surface === "ORDINARY_APP" || surface === "TESTS_SCRIPTS") {
    return "ORDINARY_APP";
  }
  if (surface === "LEGACY_NARROW_SAFE") return "ORDINARY_APP";
  return "AMBIGUOUS";
}

export function classifyFileForAutoMerge(opts: {
  file: string;
  content?: string | null;
  bookkeepingEvidence?: BookkeepingEvidence | null;
}): SafeMergeClassification {
  const pathSurface = classifyPathSurface(opts.file);
  const semantic = classifySemantic(opts);
  if (semantic === "SENSITIVE_POLICY") {
    return {
      pathSurface,
      semantic,
      autoMergePathAllowed: false,
      reason: "semantic_sensitive_policy",
    };
  }
  if (semantic === "AMBIGUOUS") {
    return {
      pathSurface,
      semantic,
      autoMergePathAllowed: false,
      reason: "semantic_ambiguous_fail_closed",
    };
  }
  // Bookkeeping lands only via MECHANICAL_POST_MERGE_BOOKKEEPING — not ordinary Safe Class.
  if (semantic === "MECHANICAL_BOOKKEEPING") {
    return {
      pathSurface,
      semantic,
      autoMergePathAllowed: false,
      reason: "use_mechanical_post_merge_bookkeeping_class",
    };
  }
  return {
    pathSurface,
    semantic,
    autoMergePathAllowed: true,
    reason: "ordinary_app_or_tests",
  };
}

export function classifyChangedFilesForOrdinarySafeClass(opts: {
  files: string[];
  fileContents?: Record<string, string> | null;
  bookkeepingEvidence?: BookkeepingEvidence | null;
}): {
  ok: boolean;
  reason: string;
  classifications: SafeMergeClassification[];
} {
  if (!opts.files.length) {
    return { ok: false, reason: "no_files", classifications: [] };
  }
  const classifications = opts.files.map((file) =>
    classifyFileForAutoMerge({
      file,
      content: opts.fileContents?.[file] ?? null,
      bookkeepingEvidence: opts.bookkeepingEvidence,
    }),
  );
  const blocked = classifications.find((c) => !c.autoMergePathAllowed);
  if (blocked) {
    return {
      ok: false,
      reason: blocked.reason,
      classifications,
    };
  }
  return { ok: true, reason: "all_files_ordinary_implementation", classifications };
}

/** Multi-stage: any sensitive included stage ⇒ whole PR human. */
export function multiStagePrRequiresHuman(opts: {
  includedStageIds: string[];
  stageMeta: Record<
    string,
    { ordinary: boolean; autoMergeEligible: boolean; humanGate: boolean }
  >;
}): { allowAuto: boolean; reason: string } {
  if (!opts.includedStageIds.length) {
    return { allowAuto: false, reason: "no_stages" };
  }
  for (const id of opts.includedStageIds) {
    const m = opts.stageMeta[id];
    if (!m) return { allowAuto: false, reason: `missing_meta_${id}` };
    if (!m.ordinary || !m.autoMergeEligible || m.humanGate) {
      return { allowAuto: false, reason: `sensitive_or_ineligible_${id}` };
    }
  }
  return { allowAuto: true, reason: "all_included_stages_ordinary" };
}
