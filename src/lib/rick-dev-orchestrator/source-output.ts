/**
 * Source output classification for development stages (Stage 2.2).
 * Distinguishes expected stage output from unexpected dirt / runtime-only.
 */
import type { StageSpec } from "./contracts";
import { detectScopeCreep } from "./evidence";
import {
  isManagedStatePath,
  normalizeRepoRelPath,
} from "./managed-state";

export type SourceOutputClass =
  | "RUNTIME_STATE_ONLY"
  | "SOURCE_CHANGE_EXPECTED"
  | "UNEXPECTED_SOURCE_CHANGE"
  | "NO_CHANGE";

export type SourceOutputClassification = {
  classification: SourceOutputClass;
  changedFiles: string[];
  managedOnly: string[];
  unexpectedFiles: string[];
  outOfScopeFiles: string[];
  secretLikeFiles: string[];
  reasons: string[];
  blocked: boolean;
};

const SECRET_PATH_PATTERN =
  /(^|\/)(\.env|\.env\..*|.*credentials.*|.*secret.*|.*\.pem|.*\.key|id_rsa)($|\/)/i;

const SECRET_CONTENT_HINT =
  /(api[_-]?key|secret[_-]?key|BEGIN (RSA |OPENSSH )?PRIVATE KEY|aws_secret|password\s*=\s*['"][^'"]+['"])/i;

const GENERATED_JUNK =
  /(^|\/)(node_modules|\.next|dist|coverage|\.turbo)(\/|$)/i;

/**
 * Classify dirty/changed paths relative to an executing stage's declared scope.
 */
export function classifySourceOutput(opts: {
  changedFiles: string[];
  stageSpec: StageSpec | null;
  /** When true, stage declared it may produce source changes */
  expectsSourceChanges?: boolean;
  /** Optional file contents for secret scan (path → content snippet) */
  fileContents?: Record<string, string>;
}): SourceOutputClassification {
  const reasons: string[] = [];
  const files = [...new Set(opts.changedFiles.map(normalizeRepoRelPath))].filter(
    Boolean,
  );

  if (files.length === 0) {
    return {
      classification: "NO_CHANGE",
      changedFiles: [],
      managedOnly: [],
      unexpectedFiles: [],
      outOfScopeFiles: [],
      secretLikeFiles: [],
      reasons: ["No changed files"],
      blocked: false,
    };
  }

  const managedOnly: string[] = [];
  const sourceFiles: string[] = [];
  for (const f of files) {
    if (isManagedStatePath(f)) managedOnly.push(f);
    else sourceFiles.push(f);
  }

  if (sourceFiles.length === 0) {
    return {
      classification: "RUNTIME_STATE_ONLY",
      changedFiles: files,
      managedOnly,
      unexpectedFiles: [],
      outOfScopeFiles: [],
      secretLikeFiles: [],
      reasons: ["Only managed runtime state paths changed"],
      blocked: false,
    };
  }

  const secretLikeFiles: string[] = [];
  const junkFiles: string[] = [];
  for (const f of sourceFiles) {
    if (SECRET_PATH_PATTERN.test(f) || GENERATED_JUNK.test(f)) {
      if (SECRET_PATH_PATTERN.test(f)) secretLikeFiles.push(f);
      if (GENERATED_JUNK.test(f)) junkFiles.push(f);
    }
    const content = opts.fileContents?.[f];
    if (content && SECRET_CONTENT_HINT.test(content)) {
      secretLikeFiles.push(f);
    }
  }

  const scopeFlags = detectScopeCreep(sourceFiles, opts.stageSpec);
  const allow = opts.stageSpec?.scopeAllowPrefixes || [];
  const outOfScopeFiles: string[] = [];
  if (allow.length > 0) {
    for (const f of sourceFiles) {
      const ok = allow.some(
        (p) => f === p || f.startsWith(p) || f.includes(p),
      );
      if (!ok && !isManagedStatePath(f)) {
        outOfScopeFiles.push(f);
      }
    }
  }

  if (secretLikeFiles.length > 0) {
    reasons.push(`Secret-like paths/content: ${secretLikeFiles.join(",")}`);
  }
  if (junkFiles.length > 0) {
    reasons.push(`Generated junk: ${junkFiles.join(",")}`);
  }
  if (outOfScopeFiles.length > 0) {
    reasons.push(`Out of scope: ${outOfScopeFiles.join(",")}`);
  }
  if (scopeFlags.length > 0) {
    reasons.push(...scopeFlags);
  }

  const unexpectedFiles = [
    ...new Set([
      ...secretLikeFiles,
      ...junkFiles,
      ...outOfScopeFiles,
      ...scopeFlags.map((s) => s.replace(/^SCOPE_CREEP_DETECTED:\s*/, "").split(" ")[0] || ""),
    ]),
  ].filter(Boolean);

  if (
    secretLikeFiles.length > 0 ||
    junkFiles.length > 0 ||
    outOfScopeFiles.length > 0 ||
    scopeFlags.length > 0
  ) {
    return {
      classification: "UNEXPECTED_SOURCE_CHANGE",
      changedFiles: files,
      managedOnly,
      unexpectedFiles,
      outOfScopeFiles,
      secretLikeFiles: [...new Set(secretLikeFiles)],
      reasons,
      blocked: true,
    };
  }

  if (opts.expectsSourceChanges === false) {
    return {
      classification: "UNEXPECTED_SOURCE_CHANGE",
      changedFiles: files,
      managedOnly,
      unexpectedFiles: sourceFiles,
      outOfScopeFiles: [],
      secretLikeFiles: [],
      reasons: ["Stage did not declare expected source changes"],
      blocked: true,
    };
  }

  reasons.push("In-scope source changes for current stage");
  return {
    classification: "SOURCE_CHANGE_EXPECTED",
    changedFiles: files,
    managedOnly,
    unexpectedFiles: [],
    outOfScopeFiles: [],
    secretLikeFiles: [],
    reasons,
    blocked: false,
  };
}
