/**
 * Auto-merge policy (Stage 2.3 + Safe Class Stage 1) — fail closed, extremely restrictive.
 * PR creation may be automated; PR merge is separately gated by this policy.
 * OpenAI APPROVE cannot override permanent human-merge classes.
 * AUTO-MERGE is merge transport only — never grants stage authority.
 */
import type { RoadmapStage, StageSpec } from "./contracts";
import type { DevelopmentOutputManifest } from "./development-output";
import { hookMergeEligibility } from "@/lib/rick-approval-gate-ordering/hooks";
import {
  classifyChangedFilesForOrdinarySafeClass,
  multiStagePrRequiresHuman,
  staleReviewCannotMerge,
  ALWAYS_HUMAN_SENSITIVE_PATH_RES,
  type BookkeepingEvidence,
} from "@/lib/rick-auto-merge-safe-class";
import { checkOrdinaryImplementationTipPurity } from "@/lib/rick-mechanical-post-merge-bookkeeping";

export const AUTO_MERGE_POLICY_VERSION = "2.5.0";

/** Safe auto-merge classes. Mechanical closeout is distinct from ordinary-bounded-development. */
export type SafeAutoMergeClass =
  | "docs-only"
  | "report-only"
  | "test-fixture-cleanup"
  | "deterministic-projection"
  | "orchestrator-plumbing"
  | "synthetic-automation-stage"
  | "virtual-creator-character-engine"
  | "virtual-creator-content-factory"
  | "virtual-creator-consistency-system"
  | "ordinary-bounded-development"
  | "mechanical-post-merge-bookkeeping"
  | "unknown";

export type AutoMergeContext = {
  stage: RoadmapStage;
  stageSpec: StageSpec | null;
  manifest: DevelopmentOutputManifest;
  testsPass: boolean;
  auditsPass: boolean;
  reviewDecision: string;
  deterministicValidation: string;
  unresolvedHighCritical: boolean;
  prDiffHash: string | null;
  reviewedDiffHash: string | null;
  targetBranch: string;
  branchUpToDate: boolean;
  mergeConflict: boolean;
  unexpectedFileChanges: boolean;
  secretDetected: boolean;
  policyCanonTamper: boolean;
  requiredChecksPass: boolean;
  repositoryMergePolicyAllows: boolean;
  /** Stage 2.3 optional inputs */
  sourceCommit?: string | null;
  changedFiles?: string[] | null;
  stageCanonical?: boolean;
  internalDevelopmentOnly?: boolean;
  /**
   * Content Factory stage-bound package.json script-only validation inputs.
   * Required (fail closed) when changedFiles includes package.json for that stage.
   */
  packageJsonBefore?: Record<string, unknown> | null;
  packageJsonAfter?: Record<string, unknown> | null;
  /** Safe Class Stage 1: optional file contents for semantic classification. */
  fileContents?: Record<string, string> | null;
  /** Safe Class Stage 1: verified mechanical bookkeeping evidence. */
  bookkeepingEvidence?: BookkeepingEvidence | null;
  /** Safe Class Stage 1: multi-stage PR included stage ids. */
  includedStageIds?: string[] | null;
  includedStageMeta?: Record<
    string,
    { ordinary: boolean; autoMergeEligible: boolean; humanGate: boolean }
  > | null;
  /** Safe Class Stage 1: LIVE_INDEPENDENT_OPENAI_REVIEW evidence flags. */
  liveIndependentOpenAi?: boolean | null;
  openAiProvider?: string | null;
  openAiReviewId?: string | null;
  openAiModel?: string | null;
  /** Head still binds reviewed material. */
  reviewedHeadCommit?: string | null;
  currentHeadCommit?: string | null;
};

export type AutoMergeEligibilityResult = {
  eligible: boolean;
  stageId: string;
  reasons: string[];
  blockers: string[];
  blockingGates: string[];
  policyVersion: string;
  decision: "AUTO" | "HUMAN" | "BLOCKED";
  reviewedDiffHash: string;
  currentDiffHash: string;
  targetBranch: string;
  sourceCommit: string;
  safeClass: SafeAutoMergeClass;
};

const NEVER_AUTO_MERGE_LANES = new Set([
  "security",
  "etsy",
  "meta",
  "infrastructure",
  "learning_system",
]);

const NEVER_AUTO_MERGE_PATTERN =
  /\bsecurity\b|\bfirewall\b|\bauth\b|\bcredential\b|\bsecret\b|\bbilling\b|\bpublish\b|\betsy\b|\bmeta\b|\bmoney\b|\bdeploy\b|\binfra\b|\bpermission\b|\bhardware\b|\bmigration\b|\bdestructive\b|\boauth\b|\bnetwork\b|\bkdp\b|\bretailer\b/i;

const FORBIDDEN_PATH_PATTERNS: Array<{ gate: string; re: RegExp }> = [
  {
    gate: "SECRET_PATH",
    re: /(^|\/)(\.env|\.env\.|.*credentials.*|.*secrets?.*|.*\.pem$|.*\.key$|id_rsa)/i,
  },
  { gate: "AUTH_PATH", re: /(^|\/)(auth|oauth|permission|rbac)(\/|$)/i },
  {
    gate: "SECURITY_PATH",
    re: /(^|\/)(security|cyber|firewall|perimeter)(\/|$)/i,
  },
  { gate: "NETWORK_PATH", re: /(^|\/)(network|firewall|vpn|proxy)(\/|$)/i },
  {
    gate: "MONEY_PATH",
    re: /(^|\/)(billing|payment|spend|stripe|money)(\/|$)/i,
  },
  {
    gate: "PUBLISH_PATH",
    re: /(^|\/)(publish|kdp|retailer|bookstore)(\/|$)/i,
  },
  {
    gate: "META_ETSY_PATH",
    re: /(^|\/)(meta|etsy|facebook|instagram)(\/|$)/i,
  },
  {
    gate: "DEPLOY_PATH",
    re: /(^|\/)(deploy|production|infra|terraform|kubernetes|helm)(\/|$)/i,
  },
  {
    gate: "HARDWARE_PATH",
    re: /(^|\/)(hardware|gpu-rig|device-gate)(\/|$)/i,
  },
  {
    gate: "POLICY_CANON_PATH",
    re: /(LOCKED-PLAN|branch.?protection|CODEOWNERS)/i,
  },
  /**
   * ACTIVE-PHASE is handled separately in evaluateAutoMergeEligibility:
   * mechanical bookkeeping may qualify; semantic policy changes remain human.
   */
];

/** ACTIVE-PHASE / durable bookkeeping path — not blanket-safe. */
const ACTIVE_PHASE_BOOKKEEPING_RE = /ACTIVE-PHASE/i;

const DOCS_ONLY_RE = /^(docs\/|rick\/.*\.md$)/i;
const REPORT_ONLY_RE =
  /(^|\/)(reports?|audits?)(\/|$)|_REPORT\.md$|_AUDIT\.md$|\.hermes\/development\/reports\//i;
const FIXTURE_RE =
  /(^|\/)(fixtures?|__fixtures__|testdata)(\/|$)|\.test\.(ts|js|tsx)$/i;
const PROJECTION_RE =
  /(^|\/)(projections?|generated)(\/|$)|\.projection\.(json|ts)$/i;
const ORCH_PLUMBING_RE = /^src\/lib\/rick-dev-orchestrator\//i;
const SYNTHETIC_STAGE_RE = /^automation-safe-/i;

/** Bound ONLY to virtual-creator-character-engine — not the virtual_creator lane. */
export const VIRTUAL_CREATOR_CHARACTER_ENGINE_STAGE_ID =
  "virtual-creator-character-engine";

/** Bound ONLY to virtual-creator-content-factory — not the virtual_creator lane. */
export const VIRTUAL_CREATOR_CONTENT_FACTORY_STAGE_ID =
  "virtual-creator-content-factory";

const VIRTUAL_CREATOR_CHARACTER_ENGINE_PATH_RE =
  /^(src\/lib\/rick-virtual-creator\/(?!content-factory\/|consistency-system\/)|scripts\/rick-virtual-creator-character-engine|RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE|\.hermes\/development\/(stages\/virtual-creator-character-engine\.json|reports\/.*virtual.?creator.?character.?engine)|vault\/RICK\/Virtual Creator\/)/i;

/** Package/lockfile + Content Factory / Consistency System subtrees are never part of Character Engine safe class. */
const VIRTUAL_CREATOR_CHARACTER_ENGINE_DENY_RE =
  /(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb)$|(content-factory|consistency-system)\//i;

/**
 * Content Factory stage-bound paths only — Character Engine core remains read-only/canonical.
 * Does NOT broadly allow src/lib/rick-virtual-creator/ outside content-factory/.
 */
const VIRTUAL_CREATOR_CONTENT_FACTORY_PATH_RE =
  /^(src\/lib\/rick-virtual-creator\/content-factory\/|scripts\/rick-virtual-creator-content-factory|RICK_VIRTUAL_CREATOR_CONTENT_FACTORY|\.hermes\/development\/(stages\/virtual-creator-content-factory\.json|reports\/.*content.?factory)|vault\/RICK\/Virtual Creator\/)/i;

/** Lockfiles are never auto-merge eligible for Content Factory. */
const VIRTUAL_CREATOR_CONTENT_FACTORY_LOCKFILE_RE =
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb)$/i;

const PACKAGE_JSON_RE = /(^|\/)package\.json$/i;

/**
 * Exact npm script keys Content Factory may add/update via package.json.
 * No other package.json field may change.
 */
export const CONTENT_FACTORY_ALLOWED_PACKAGE_SCRIPTS = [
  "smoke:virtual-creator-content-factory",
  "audit:virtual-creator-content-factory",
] as const;

/**
 * Stage-bound plumbing paths allowed with Content Factory handoff repair only.
 * Exact set — not a broad orchestrator / Character Engine core allow.
 */
const VIRTUAL_CREATOR_CONTENT_FACTORY_PLUMBING_ALLOW = new Set([
  "scripts/rick-virtual-creator-character-engine-smoke.ts",
  "scripts/rick-virtual-creator-character-engine-audit.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-dev-orchestrator/stage-runner.ts",
  "src/lib/rick-dev-orchestrator/pr-handoff.ts",
  "src/lib/rick-dev-orchestrator/index.ts",
  "scripts/rick-dev-automation-stage2-3-smoke.ts",
]);

/** Bound ONLY to virtual-creator-consistency-system — not the virtual_creator lane. */
export const VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_STAGE_ID =
  "virtual-creator-consistency-system";

/**
 * Consistency System stage-bound paths only — Character Engine + Content Factory
 * remain read-only/canonical under this class (consume, do not mutate cores).
 */
const VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_PATH_RE =
  /^(src\/lib\/rick-virtual-creator\/consistency-system\/|scripts\/rick-virtual-creator-consistency-system|RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM|\.hermes\/development\/(stages\/virtual-creator-consistency-system\.json|reports\/.*consistency.?system)|vault\/RICK\/Virtual Creator\/)/i;

const VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_LOCKFILE_RE =
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb)$/i;

export const CONSISTENCY_SYSTEM_ALLOWED_PACKAGE_SCRIPTS = [
  "smoke:virtual-creator-consistency-system",
  "audit:virtual-creator-consistency-system",
] as const;

const VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_PLUMBING_ALLOW = new Set([
  "scripts/rick-virtual-creator-character-engine-smoke.ts",
  "scripts/rick-virtual-creator-character-engine-audit.ts",
  "scripts/rick-virtual-creator-content-factory-smoke.ts",
  "scripts/rick-virtual-creator-content-factory-audit.ts",
  "src/lib/rick-dev-orchestrator/merge-policy.ts",
  "src/lib/rick-dev-orchestrator/roadmap.ts",
  "src/lib/rick-dev-orchestrator/persistence.ts",
  "src/lib/rick-dev-orchestrator/automation-status.ts",
  "src/lib/rick-dev-orchestrator/stage-runner.ts",
  "src/lib/rick-dev-orchestrator/pr-handoff.ts",
  "src/lib/rick-dev-orchestrator/index.ts",
  "scripts/rick-dev-automation-stage2-2-smoke.ts",
  "scripts/rick-dev-automation-stage2-3-smoke.ts",
  "scripts/rick-dev-orchestrator-stage1-smoke.ts",
  "rick/ACTIVE-PHASE.md",
]);

export function isVirtualCreatorCharacterEngineSafePath(file: string): boolean {
  return (
    VIRTUAL_CREATOR_CHARACTER_ENGINE_PATH_RE.test(file) &&
    !VIRTUAL_CREATOR_CHARACTER_ENGINE_DENY_RE.test(file)
  );
}

export function isVirtualCreatorContentFactorySafePath(file: string): boolean {
  if (VIRTUAL_CREATOR_CONTENT_FACTORY_LOCKFILE_RE.test(file)) return false;
  if (PACKAGE_JSON_RE.test(file)) return false;
  if (VIRTUAL_CREATOR_CONTENT_FACTORY_PLUMBING_ALLOW.has(file)) return true;
  return VIRTUAL_CREATOR_CONTENT_FACTORY_PATH_RE.test(file);
}

export function isVirtualCreatorConsistencySystemSafePath(file: string): boolean {
  if (VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_LOCKFILE_RE.test(file)) return false;
  if (PACKAGE_JSON_RE.test(file)) return false;
  if (VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_PLUMBING_ALLOW.has(file)) return true;
  return VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_PATH_RE.test(file);
}

/**
 * Deterministic Consistency System package.json script-only rule.
 * PASS only when top-level fields other than `scripts` are identical and the
 * only script key adds/updates are the Consistency System smoke/audit keys.
 */
export function isConsistencySystemPackageJsonScriptOnlyChange(opts: {
  before: Record<string, unknown> | null | undefined;
  after: Record<string, unknown> | null | undefined;
}): { ok: boolean; detail: string } {
  const before = opts.before && typeof opts.before === "object" ? opts.before : null;
  const after = opts.after && typeof opts.after === "object" ? opts.after : null;
  if (!before || !after) {
    return {
      ok: false,
      detail: "package.json before/after required for script-only check",
    };
  }

  const beforeKeys = Object.keys(before).sort();
  const afterKeys = Object.keys(after).sort();
  if (beforeKeys.join("|") !== afterKeys.join("|")) {
    return {
      ok: false,
      detail: `package.json top-level keys changed: ${beforeKeys.join(",")} → ${afterKeys.join(",")}`,
    };
  }

  for (const key of beforeKeys) {
    if (key === "scripts") continue;
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      return {
        ok: false,
        detail: `package.json field '${key}' changed (only scripts allowed)`,
      };
    }
  }

  const beforeScripts =
    before.scripts && typeof before.scripts === "object" && !Array.isArray(before.scripts)
      ? (before.scripts as Record<string, unknown>)
      : {};
  const afterScripts =
    after.scripts && typeof after.scripts === "object" && !Array.isArray(after.scripts)
      ? (after.scripts as Record<string, unknown>)
      : {};

  const beforeScriptKeys = Object.keys(beforeScripts).sort();
  const afterScriptKeys = Object.keys(afterScripts).sort();
  const allowed = new Set<string>(CONSISTENCY_SYSTEM_ALLOWED_PACKAGE_SCRIPTS);

  for (const key of afterScriptKeys) {
    const prior = beforeScripts[key];
    const next = afterScripts[key];
    if (prior === undefined) {
      if (!allowed.has(key)) {
        return {
          ok: false,
          detail: `package.json scripts added disallowed key '${key}'`,
        };
      }
      continue;
    }
    if (JSON.stringify(prior) !== JSON.stringify(next)) {
      if (!allowed.has(key)) {
        return {
          ok: false,
          detail: `package.json scripts modified disallowed key '${key}'`,
        };
      }
    }
  }

  for (const key of beforeScriptKeys) {
    if (!(key in afterScripts)) {
      return {
        ok: false,
        detail: `package.json scripts removed key '${key}' (removals not allowed)`,
      };
    }
  }

  const changedScriptKeys = afterScriptKeys.filter(
    (k) => JSON.stringify(beforeScripts[k]) !== JSON.stringify(afterScripts[k]),
  );
  if (changedScriptKeys.length === 0) {
    return {
      ok: false,
      detail: "package.json listed but scripts are unchanged",
    };
  }
  if (!changedScriptKeys.every((k) => allowed.has(k))) {
    return {
      ok: false,
      detail: `package.json script changes not limited to Consistency System keys: ${changedScriptKeys.join(",")}`,
    };
  }

  return {
    ok: true,
    detail: `script-only Consistency System keys: ${changedScriptKeys.join(",")}`,
  };
}

/**
 * Deterministic Content Factory package.json script-only rule.
 * PASS only when top-level fields other than `scripts` are identical and the
 * only script key adds/updates are the two Content Factory smoke/audit keys.
 */
export function isContentFactoryPackageJsonScriptOnlyChange(opts: {
  before: Record<string, unknown> | null | undefined;
  after: Record<string, unknown> | null | undefined;
}): { ok: boolean; detail: string } {
  const before = opts.before && typeof opts.before === "object" ? opts.before : null;
  const after = opts.after && typeof opts.after === "object" ? opts.after : null;
  if (!before || !after) {
    return { ok: false, detail: "package.json before/after required for script-only check" };
  }

  const beforeKeys = Object.keys(before).sort();
  const afterKeys = Object.keys(after).sort();
  if (beforeKeys.join("|") !== afterKeys.join("|")) {
    return {
      ok: false,
      detail: `package.json top-level keys changed: ${beforeKeys.join(",")} → ${afterKeys.join(",")}`,
    };
  }

  for (const key of beforeKeys) {
    if (key === "scripts") continue;
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      return {
        ok: false,
        detail: `package.json field '${key}' changed (only scripts allowed)`,
      };
    }
  }

  const beforeScripts =
    before.scripts && typeof before.scripts === "object" && !Array.isArray(before.scripts)
      ? (before.scripts as Record<string, unknown>)
      : {};
  const afterScripts =
    after.scripts && typeof after.scripts === "object" && !Array.isArray(after.scripts)
      ? (after.scripts as Record<string, unknown>)
      : {};

  const beforeScriptKeys = Object.keys(beforeScripts).sort();
  const afterScriptKeys = Object.keys(afterScripts).sort();
  const allowed = new Set<string>(CONTENT_FACTORY_ALLOWED_PACKAGE_SCRIPTS);

  for (const key of afterScriptKeys) {
    const prior = beforeScripts[key];
    const next = afterScripts[key];
    if (prior === undefined) {
      if (!allowed.has(key)) {
        return {
          ok: false,
          detail: `package.json scripts added disallowed key '${key}'`,
        };
      }
      continue;
    }
    if (JSON.stringify(prior) !== JSON.stringify(next)) {
      if (!allowed.has(key)) {
        return {
          ok: false,
          detail: `package.json scripts modified disallowed key '${key}'`,
        };
      }
    }
  }

  for (const key of beforeScriptKeys) {
    if (!(key in afterScripts)) {
      return {
        ok: false,
        detail: `package.json scripts removed key '${key}' (removals not allowed)`,
      };
    }
  }

  const changedScriptKeys = afterScriptKeys.filter(
    (k) => JSON.stringify(beforeScripts[k]) !== JSON.stringify(afterScripts[k]),
  );
  if (changedScriptKeys.length === 0) {
    return {
      ok: false,
      detail: "package.json listed but scripts are unchanged",
    };
  }
  if (!changedScriptKeys.every((k) => allowed.has(k))) {
    return {
      ok: false,
      detail: `package.json script changes not limited to Content Factory keys: ${changedScriptKeys.join(",")}`,
    };
  }

  return {
    ok: true,
    detail: `script-only Content Factory keys: ${changedScriptKeys.join(",")}`,
  };
}

export function classifySafeAutoMergeClass(
  stageId: string,
  files: string[],
): SafeAutoMergeClass {
  if (files.length === 0) return "unknown";
  if (stageId === VIRTUAL_CREATOR_CHARACTER_ENGINE_STAGE_ID) {
    return files.every(isVirtualCreatorCharacterEngineSafePath)
      ? "virtual-creator-character-engine"
      : "unknown";
  }
  if (stageId === VIRTUAL_CREATOR_CONTENT_FACTORY_STAGE_ID) {
    if (files.some((f) => VIRTUAL_CREATOR_CONTENT_FACTORY_LOCKFILE_RE.test(f))) {
      return "unknown";
    }
    const packageJsonFiles = files.filter((f) => PACKAGE_JSON_RE.test(f));
    if (packageJsonFiles.length > 1) return "unknown";
    const rest = files.filter((f) => !PACKAGE_JSON_RE.test(f));
    if (!rest.every(isVirtualCreatorContentFactorySafePath)) {
      return "unknown";
    }
    // package.json may accompany CF files; content validated in evaluateAutoMergeEligibility.
    if (rest.length === 0 && packageJsonFiles.length === 0) return "unknown";
    return "virtual-creator-content-factory";
  }
  if (stageId === VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_STAGE_ID) {
    if (files.some((f) => VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_LOCKFILE_RE.test(f))) {
      return "unknown";
    }
    const packageJsonFiles = files.filter((f) => PACKAGE_JSON_RE.test(f));
    if (packageJsonFiles.length > 1) return "unknown";
    const rest = files.filter((f) => !PACKAGE_JSON_RE.test(f));
    if (!rest.every(isVirtualCreatorConsistencySystemSafePath)) {
      return "unknown";
    }
    if (rest.length === 0 && packageJsonFiles.length === 0) return "unknown";
    return "virtual-creator-consistency-system";
  }
  if (SYNTHETIC_STAGE_RE.test(stageId)) {
    const ok = files.every(
      (f) =>
        DOCS_ONLY_RE.test(f) ||
        REPORT_ONLY_RE.test(f) ||
        FIXTURE_RE.test(f) ||
        PROJECTION_RE.test(f) ||
        ORCH_PLUMBING_RE.test(f) ||
        f.startsWith(".hermes/development/") ||
        /\.md$/i.test(f),
    );
    return ok ? "synthetic-automation-stage" : "unknown";
  }
  if (files.every((f) => REPORT_ONLY_RE.test(f))) return "report-only";
  if (files.every((f) => DOCS_ONLY_RE.test(f) || /\.md$/i.test(f))) {
    return "docs-only";
  }
  if (files.every((f) => FIXTURE_RE.test(f))) return "test-fixture-cleanup";
  if (files.every((f) => PROJECTION_RE.test(f))) {
    return "deterministic-projection";
  }
  if (files.every((f) => ORCH_PLUMBING_RE.test(f))) {
    // merge-policy.ts and other always-human surfaces inside orchestrator remain unknown
    if (files.some((f) => ALWAYS_HUMAN_SENSITIVE_PATH_RES.some((re) => re.test(f)))) {
      return "unknown";
    }
    return "orchestrator-plumbing";
  }

  // Safe Class Stage 1: ordinary bounded development via dual path+semantic classifier.
  // Never apply to Virtual Creator stage-bound classes (those fail → unknown above).
  if (
    stageId !== VIRTUAL_CREATOR_CHARACTER_ENGINE_STAGE_ID &&
    stageId !== VIRTUAL_CREATOR_CONTENT_FACTORY_STAGE_ID &&
    stageId !== VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_STAGE_ID
  ) {
    const ordinary = classifyChangedFilesForOrdinarySafeClass({
      files,
      fileContents: null,
      bookkeepingEvidence: null,
    });
    if (ordinary.ok) {
      return "ordinary-bounded-development";
    }
  }

  return "unknown";
}

/**
 * Classify with optional semantic content + bookkeeping evidence (Stage 1).
 */
export function classifySafeAutoMergeClassWithEvidence(
  stageId: string,
  files: string[],
  opts?: {
    fileContents?: Record<string, string> | null;
    bookkeepingEvidence?: BookkeepingEvidence | null;
  },
): SafeAutoMergeClass {
  const base = classifySafeAutoMergeClass(stageId, files);
  if (base !== "unknown") return base;
  if (
    stageId === VIRTUAL_CREATOR_CHARACTER_ENGINE_STAGE_ID ||
    stageId === VIRTUAL_CREATOR_CONTENT_FACTORY_STAGE_ID ||
    stageId === VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_STAGE_ID
  ) {
    return "unknown";
  }
  const ordinary = classifyChangedFilesForOrdinarySafeClass({
    files,
    fileContents: opts?.fileContents ?? null,
    bookkeepingEvidence: opts?.bookkeepingEvidence ?? null,
  });
  return ordinary.ok ? "ordinary-bounded-development" : "unknown";
}

/**
 * Evaluate whether an already-created PR may be auto-merged.
 * Default: HUMAN (autoMergeEligible=false).
 */
export function evaluateAutoMergeEligibility(
  ctx: AutoMergeContext,
): AutoMergeEligibilityResult {
  const reasons: string[] = [];
  const blockingGates: string[] = [];
  const deny = (gate: string, reason: string) => {
    blockingGates.push(gate);
    reasons.push(reason);
  };

  const changedFiles = ctx.changedFiles || ctx.manifest.changedFiles || [];
  const safeClass = classifySafeAutoMergeClassWithEvidence(
    ctx.stage.id,
    changedFiles,
    {
      fileContents: ctx.fileContents,
      bookkeepingEvidence: ctx.bookkeepingEvidence,
    },
  );
  const reviewedDiffHash = ctx.reviewedDiffHash || "";
  const currentDiffHash = ctx.prDiffHash || "";
  const sourceCommit = ctx.sourceCommit || ctx.manifest.baseCommit || "";

  if (ctx.stage.autoMergeEligible !== true) {
    deny("AUTO_MERGE_NOT_ELIGIBLE", "autoMergeEligible=false (default)");
  }

  if (ctx.stageCanonical === false) {
    deny("STAGE_NOT_CANONICAL", "Stage is not canonical in roadmap");
  }

  if (ctx.internalDevelopmentOnly === false) {
    deny("NOT_INTERNAL_DEV", "Not marked as internal development only");
  }

  if (NEVER_AUTO_MERGE_LANES.has(String(ctx.stage.lane))) {
    deny("LANE_FORBIDDEN", `Lane ${ctx.stage.lane} never auto-merge`);
  }

  if (NEVER_AUTO_MERGE_PATTERN.test(`${ctx.stage.id} ${ctx.stage.name}`)) {
    if (
      !/safe|fixture|test|docs|report|projection|plumbing/i.test(ctx.stage.id)
    ) {
      deny("RISKY_STAGE", "Stage id/name indicates risky class");
    }
  }

  if (
    ctx.stage.moneyGate ||
    ctx.stage.hardwareGate ||
    ctx.stage.externalSetupGate ||
    ctx.stage.requiresHumanReview ||
    ctx.stage.humanGate
  ) {
    deny("HUMAN_OR_SAFETY_GATE", "money/hardware/external/human gate set");
  }

  const orderedMerge = hookMergeEligibility({
    stageId: ctx.stage.id,
    moneyGate: Boolean(ctx.stage.moneyGate),
    lane: String(ctx.stage.lane || ""),
  });
  if (!orderedMerge.allow) {
    deny(
      "ORDERED_PIPELINE_MERGE",
      `${orderedMerge.reason} (${orderedMerge.step})`,
    );
  }

  if (changedFiles.length > 0 && safeClass === "unknown") {
    deny(
      "SAFE_CLASS_UNKNOWN",
      "Changed files are not in an allowed safe auto-merge class",
    );
  }

  // Ordinary tip purity: controller/roadmap/audit/ACTIVE-PHASE/closeout scripts forbidden.
  if (
    safeClass === "ordinary-bounded-development" ||
    ctx.stage.autoMergeEligible === true
  ) {
    const purity = checkOrdinaryImplementationTipPurity({
      files: changedFiles,
    });
    if (!purity.ok) {
      deny(
        "ORDINARY_TIP_IMPURE",
        `Ordinary implementation tip contains bookkeeping/closeout: ${purity.forbidden.join(",")}`,
      );
    }
  }

  if (
    ctx.stage.id === VIRTUAL_CREATOR_CONTENT_FACTORY_STAGE_ID &&
    changedFiles.some((f) => PACKAGE_JSON_RE.test(f))
  ) {
    const pkgCheck = isContentFactoryPackageJsonScriptOnlyChange({
      before: ctx.packageJsonBefore,
      after: ctx.packageJsonAfter,
    });
    if (!pkgCheck.ok) {
      deny("PACKAGE_JSON_NOT_SCRIPT_ONLY", pkgCheck.detail);
    } else {
      reasons.push(`package.json script-only: ${pkgCheck.detail}`);
    }
  }

  if (
    ctx.stage.id === VIRTUAL_CREATOR_CONTENT_FACTORY_STAGE_ID &&
    changedFiles.some((f) => VIRTUAL_CREATOR_CONTENT_FACTORY_LOCKFILE_RE.test(f))
  ) {
    deny("LOCKFILE_DENIED", "Content Factory auto-merge denies lockfile changes");
  }

  if (
    ctx.stage.id === VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_STAGE_ID &&
    changedFiles.some((f) => PACKAGE_JSON_RE.test(f))
  ) {
    const pkgCheck = isConsistencySystemPackageJsonScriptOnlyChange({
      before: ctx.packageJsonBefore,
      after: ctx.packageJsonAfter,
    });
    if (!pkgCheck.ok) {
      deny("PACKAGE_JSON_NOT_SCRIPT_ONLY", pkgCheck.detail);
    } else {
      reasons.push(`package.json script-only: ${pkgCheck.detail}`);
    }
  }

  if (
    ctx.stage.id === VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_STAGE_ID &&
    changedFiles.some((f) => VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_LOCKFILE_RE.test(f))
  ) {
    deny(
      "LOCKFILE_DENIED",
      "Consistency System auto-merge denies lockfile changes",
    );
  }

  for (const f of changedFiles) {
    // Always-human sensitive surfaces — OpenAI APPROVE cannot override.
    if (ALWAYS_HUMAN_SENSITIVE_PATH_RES.some((re) => re.test(f))) {
      deny(
        "ALWAYS_HUMAN_SENSITIVE_PATH",
        `Permanent human-merge surface: ${f}`,
      );
    }
    for (const { gate, re } of FORBIDDEN_PATH_PATTERNS) {
      if (re.test(f)) {
        deny(gate, `Forbidden path for auto-merge: ${f}`);
        break;
      }
    }
    // ACTIVE-PHASE: mechanical bookkeeping may qualify; semantic change remains human.
    if (ACTIVE_PHASE_BOOKKEEPING_RE.test(f)) {
      const ordinary = classifyChangedFilesForOrdinarySafeClass({
        files: [f],
        fileContents: ctx.fileContents,
        bookkeepingEvidence: ctx.bookkeepingEvidence,
      });
      if (!ordinary.ok) {
        deny(
          "POLICY_CANON_PATH",
          `Forbidden path for auto-merge (ACTIVE-PHASE not verified bookkeeping): ${f}`,
        );
      }
    }
  }

  // Multi-stage PR: any sensitive included stage ⇒ entire PR human
  if (ctx.includedStageIds && ctx.includedStageIds.length > 1) {
    const multi = multiStagePrRequiresHuman({
      includedStageIds: ctx.includedStageIds,
      stageMeta: ctx.includedStageMeta || {},
    });
    if (!multi.allowAuto) {
      deny("MULTI_STAGE_SENSITIVE", `Multi-stage PR requires human: ${multi.reason}`);
    }
  }

  // LIVE independent OpenAI evidence (when provided on context)
  if (ctx.liveIndependentOpenAi === false) {
    deny(
      "OPENAI_NOT_LIVE_INDEPENDENT",
      "LIVE_INDEPENDENT_OPENAI_REVIEW required for auto-merge",
    );
  }
  if (ctx.openAiProvider != null && ctx.openAiProvider !== "openai") {
    deny("OPENAI_PROVIDER", `provider=${ctx.openAiProvider}`);
  }
  if (ctx.openAiReviewId != null && !String(ctx.openAiReviewId).trim()) {
    deny("OPENAI_REVIEW_ID_MISSING", "reviewId required");
  }
  if (ctx.openAiModel != null && !String(ctx.openAiModel).trim()) {
    deny("OPENAI_MODEL_MISSING", "model required");
  }
  if (ctx.reviewedHeadCommit && ctx.currentHeadCommit) {
    const bind = staleReviewCannotMerge({
      reviewedDiffHash: reviewedDiffHash,
      currentHeadDiffHash: currentDiffHash,
      reviewedHeadCommit: ctx.reviewedHeadCommit,
      currentHeadCommit: ctx.currentHeadCommit,
    });
    if (!bind.ok) {
      deny("STALE_REVIEW_HEAD", bind.reason);
    }
  }

  if (ctx.changedFiles && ctx.manifest.changedFiles.length > 0) {
    const claimed = [...ctx.changedFiles].sort().join("|");
    const manif = [...ctx.manifest.changedFiles].sort().join("|");
    if (claimed !== manif) {
      deny(
        "MANIFEST_FILE_MISMATCH",
        "Changed files do not match DEVELOPMENT_OUTPUT manifest",
      );
    }
  }

  if (!ctx.testsPass) deny("TESTS_FAIL", "Tests not PASS");
  if (!ctx.auditsPass) deny("AUDITS_FAIL", "Audits not PASS");
  if (ctx.reviewDecision !== "APPROVE") {
    deny("REVIEW_NOT_APPROVE", `Review=${ctx.reviewDecision}`);
  }
  if (
    ctx.deterministicValidation !== "PASS" &&
    ctx.deterministicValidation !== "APPROVE"
  ) {
    deny(
      "VALIDATION_NOT_PASS",
      `Deterministic validation=${ctx.deterministicValidation}`,
    );
  }
  if (ctx.unresolvedHighCritical) {
    deny("HIGH_CRITICAL", "Unresolved HIGH/CRITICAL issue");
  }
  if (
    !ctx.prDiffHash ||
    !ctx.reviewedDiffHash ||
    ctx.prDiffHash !== ctx.reviewedDiffHash
  ) {
    deny("DIFF_HASH_MISMATCH", "PR diff hash does not match reviewed diff");
  }
  if (ctx.targetBranch !== "main") {
    deny("TARGET_NOT_MAIN", `Target branch=${ctx.targetBranch}`);
  }
  if (!ctx.branchUpToDate) {
    deny("BRANCH_STALE", "Branch not up to date with main");
  }
  if (ctx.mergeConflict) deny("MERGE_CONFLICT", "Merge conflict present");
  if (ctx.unexpectedFileChanges) {
    deny("UNEXPECTED_FILES", "Unexpected file changes in PR");
  }
  if (ctx.secretDetected) deny("SECRET_DETECTED", "Secret detection failed");
  if (ctx.policyCanonTamper) {
    deny("POLICY_CANON_TAMPER", "Policy/canon tamper detected");
  }
  if (!ctx.requiredChecksPass) {
    deny("CHECKS_FAIL", "Required checks not pass");
  }
  if (!ctx.repositoryMergePolicyAllows) {
    deny(
      "REPO_PROTECTION",
      "Repository merge policy / branch protection does not allow auto-merge",
    );
  }

  if (
    ctx.stage.id === "books-stage7" ||
    ctx.stage.id.startsWith("learning-system") ||
    ctx.stage.id === "books-stage6" ||
    ctx.stage.id === "books-stage8"
  ) {
    deny("HARD_REFUSE", `Stage ${ctx.stage.id} never auto-merge`);
  }

  const eligible = blockingGates.length === 0;
  if (eligible) {
    reasons.push(
      `All auto-merge policy conditions satisfied (class=${safeClass})`,
    );
  }

  let decision: "AUTO" | "HUMAN" | "BLOCKED" = "HUMAN";
  if (eligible) {
    decision = "AUTO";
  } else if (ctx.stage.autoMergeEligible !== true) {
    decision = "HUMAN";
  } else if (
    blockingGates.includes("DIFF_HASH_MISMATCH") ||
    blockingGates.includes("SECRET_DETECTED") ||
    blockingGates.includes("POLICY_CANON_TAMPER") ||
    blockingGates.includes("HIGH_CRITICAL") ||
    blockingGates.includes("REPO_PROTECTION") ||
    blockingGates.some((g) => g.endsWith("_PATH")) ||
    blockingGates.includes("SAFE_CLASS_UNKNOWN") ||
    blockingGates.includes("MANIFEST_FILE_MISMATCH")
  ) {
    decision = "BLOCKED";
  } else {
    decision = "BLOCKED";
  }

  return {
    eligible,
    stageId: ctx.stage.id,
    reasons,
    blockers: [...blockingGates],
    blockingGates,
    policyVersion: AUTO_MERGE_POLICY_VERSION,
    decision,
    reviewedDiffHash,
    currentDiffHash,
    targetBranch: ctx.targetBranch,
    sourceCommit,
    safeClass,
  };
}

/** Re-export mechanical closeout auto-land evaluator (distinct Safe Class). */
export {
  evaluateMechanicalCloseoutAutoLand,
  MECHANICAL_SAFE_CLASS_NAME,
  MECHANICAL_CLOSEOUT_POLICY_VERSION,
  MECHANICAL_CLOSEOUT_VALIDATOR_VERSION,
} from "@/lib/rick-mechanical-post-merge-bookkeeping";
