/**
 * Managed-state policy — orchestrator runtime files vs unexpected worktree dirt.
 *
 * Exact paths / tightly scoped prefixes only. Never allow all of .hermes/development/.
 * Static canonical config (roadmap, stage specs, scorecard, AGENTS.md, etc.) is NOT managed.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { DEV_ROOT } from "./persistence";

/** Repo-relative exact files the orchestrator may mutate at runtime. */
export const MANAGED_STATE_EXACT_REL_PATHS = [
  ".hermes/development/AUTOMATION_STATE.json",
  ".hermes/development/CURRENT_CHECKPOINT.json",
  ".hermes/development/PENDING_REVIEW.json",
  ".hermes/development/PENDING_APPROVAL.json",
  ".hermes/development/APPROVAL_AUDIT.jsonl",
  ".hermes/development/AUTO_APPROVAL_LEDGER.jsonl",
  ".hermes/development/DEVELOPMENT_OUTPUT.json",
  ".hermes/development/LAST_RUN.json",
  ".hermes/development/RUN_HISTORY.jsonl",
  ".hermes/development/resume-state.json",
  ".hermes/development/stage-runs.json",
  ".hermes/development/STAGE_RUNTIME.json",
  "RICK_DEVELOPMENT_CHECKPOINT.md",
  ".hermes/memory/rick-progress.jsonl",
  ".hermes/development/WAKE_LEDGER.jsonl",
  ".hermes/development/LAST_WAKE.json",
  ".hermes/development/USAGE_EFFICIENCY.json",
  ".hermes/development/REPAIR_LEDGER.json",
  ".hermes/development/HUMAN_ESCALATION.json",
  ".hermes/development/SOAK_EVENTS.jsonl",
  ".hermes/development/SOAK_SUMMARY.json",
] as const;

/** Repo-relative directory prefixes (trailing slash) — files underneath only. */
export const MANAGED_STATE_DIR_PREFIXES = [
  ".hermes/development/reports/",
  ".hermes/development/reviews/",
  ".hermes/development/supervisor/",
] as const;

/** Explicitly NOT managed — documented for tests / audits. */
export const STATIC_CANONICAL_REL_PATHS = [
  ".hermes/development/RICK_BUILD_ROADMAP.json",
  ".hermes/development/SCORECARD.json",
  ".hermes/development/CURSOR_AUTOMATION_INSTRUCTIONS.md",
  "AGENTS.md",
  "package.json",
  "rick/LOCKED-PLAN.md",
] as const;

export type WorktreeClassification =
  | "CLEAN"
  | "MANAGED_STATE_DIRTY"
  | "UNEXPECTED_DIRTY"
  | "MANAGED_STATE_INVALID";

export type DirtyPathClass = {
  relPath: string;
  managed: boolean;
};

export type ClassifyDirtyResult = {
  classification: WorktreeClassification;
  managedFiles: string[];
  unexpectedFiles: string[];
  validationErrors: string[];
};

/** Normalize git porcelain path to repo-relative POSIX-ish path. */
export function normalizeRepoRelPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "").trim();
}

/**
 * Parse `git status --porcelain` lines into repo-relative paths.
 * Handles `??`, XY status, and rename ` -> `.
 */
export function parsePorcelainPaths(porcelainLines: string[]): string[] {
  const out: string[] = [];
  for (const raw of porcelainLines) {
    const line = raw.trimEnd();
    if (!line) continue;
    if (line === "GIT_STATUS_FAILED") {
      out.push("GIT_STATUS_FAILED");
      continue;
    }
    let filePart: string;
    if (line.startsWith("?? ")) {
      filePart = line.slice(3);
    } else if (line.includes(" -> ")) {
      filePart = line.slice(line.lastIndexOf(" -> ") + 4);
    } else if (line.length >= 3) {
      // "XY path" — first two chars status, then space or path
      filePart = line.slice(2).trim();
      if (filePart.startsWith(" ")) filePart = filePart.trim();
    } else {
      filePart = line;
    }
    // Quoted paths from git
    if (
      (filePart.startsWith('"') && filePart.endsWith('"')) ||
      (filePart.startsWith("'") && filePart.endsWith("'"))
    ) {
      filePart = filePart.slice(1, -1);
    }
    out.push(normalizeRepoRelPath(filePart));
  }
  return out;
}

export function isManagedStatePath(relPath: string): boolean {
  const p = normalizeRepoRelPath(relPath);
  if (p === "GIT_STATUS_FAILED") return false;
  if (
    (MANAGED_STATE_EXACT_REL_PATHS as readonly string[]).includes(p)
  ) {
    return true;
  }
  for (const prefix of MANAGED_STATE_DIR_PREFIXES) {
    if (p.startsWith(prefix) && p.length > prefix.length) {
      // Reject path traversal tricks
      if (p.includes("/../") || p.endsWith("/..")) return false;
      return true;
    }
  }
  return false;
}

async function readText(abs: string): Promise<string | null> {
  try {
    return await fs.readFile(abs, "utf8");
  } catch {
    return null;
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

/**
 * Structural validation for managed-state files that appear dirty.
 * Missing untracked-ok files that fail to parse → invalid.
 */
export async function validateManagedStateFile(
  relPath: string,
  cwd = process.cwd(),
): Promise<{ ok: boolean; detail: string }> {
  const p = normalizeRepoRelPath(relPath);
  const abs = path.join(cwd, p);

  if (p.endsWith(".jsonl")) {
    const text = await readText(abs);
    if (text === null) {
      return { ok: true, detail: "missing (ok for new file)" };
    }
    const lines = text.split("\n").filter((l) => l.trim());
    for (let i = 0; i < lines.length; i++) {
      try {
        JSON.parse(lines[i]!);
      } catch {
        return {
          ok: false,
          detail: `${p}: invalid JSONL at line ${i + 1}`,
        };
      }
    }
    return { ok: true, detail: "jsonl ok" };
  }

  if (p.startsWith(".hermes/development/reports/")) {
    const text = await readText(abs);
    if (text === null) return { ok: true, detail: "missing report ok" };
    if (text.length === 0) {
      return { ok: false, detail: `${p}: empty report` };
    }
    return { ok: true, detail: "report ok" };
  }

  if (p.startsWith(".hermes/development/reviews/")) {
    const text = await readText(abs);
    if (text === null) return { ok: true, detail: "missing review ok" };
    if (p.endsWith(".json")) {
      try {
        JSON.parse(text);
      } catch {
        return { ok: false, detail: `${p}: invalid JSON` };
      }
    }
    return { ok: true, detail: "review ok" };
  }

  if (p.startsWith(".hermes/development/supervisor/")) {
    const text = await readText(abs);
    if (text === null) return { ok: true, detail: "missing supervisor ok" };
    if (p.endsWith(".json")) {
      try {
        JSON.parse(text);
      } catch {
        return { ok: false, detail: `${p}: invalid JSON` };
      }
    }
    return { ok: true, detail: "supervisor ok" };
  }

  const text = await readText(abs);
  if (text === null) {
    return { ok: true, detail: "missing (ok)" };
  }

  if (p === "RICK_DEVELOPMENT_CHECKPOINT.md") {
    if (text.length === 0) {
      return { ok: false, detail: `${p}: empty checkpoint md` };
    }
    return { ok: true, detail: "human checkpoint ok" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, detail: `${p}: malformed JSON` };
  }

  switch (p) {
    case ".hermes/development/AUTOMATION_STATE.json": {
      if (!isPlainObject(parsed)) {
        return { ok: false, detail: `${p}: expected object` };
      }
      if (typeof parsed.schemaVersion !== "number") {
        return { ok: false, detail: `${p}: missing schemaVersion` };
      }
      if (typeof parsed.state !== "string") {
        return { ok: false, detail: `${p}: missing state` };
      }
      return { ok: true, detail: "automation state ok" };
    }
    case ".hermes/development/PENDING_APPROVAL.json": {
      if (!isPlainObject(parsed)) {
        return { ok: false, detail: `${p}: expected object` };
      }
      const status = parsed.status;
      const allowed = [
        "NONE",
        "REQUESTED",
        "APPROVED",
        "REJECTED",
        "EXPIRED",
        "CONSUMED",
      ];
      if (typeof status !== "string" || !allowed.includes(status)) {
        return { ok: false, detail: `${p}: invalid status` };
      }
      return { ok: true, detail: "pending approval ok" };
    }
    case ".hermes/development/PENDING_REVIEW.json": {
      if (!isPlainObject(parsed)) {
        return { ok: false, detail: `${p}: expected object` };
      }
      if (typeof parsed.status !== "string") {
        return { ok: false, detail: `${p}: missing status` };
      }
      return { ok: true, detail: "pending review ok" };
    }
    case ".hermes/development/LAST_RUN.json": {
      if (!isPlainObject(parsed)) {
        return { ok: false, detail: `${p}: expected object` };
      }
      if (typeof parsed.wakeId !== "string" && parsed.wakeId !== null) {
        return { ok: false, detail: `${p}: missing wakeId` };
      }
      return { ok: true, detail: "last run ok" };
    }
    case ".hermes/development/CURRENT_CHECKPOINT.json": {
      if (!isPlainObject(parsed)) {
        return { ok: false, detail: `${p}: expected object` };
      }
      if (typeof parsed.updatedAt !== "string") {
        return { ok: false, detail: `${p}: missing updatedAt` };
      }
      return { ok: true, detail: "checkpoint ok" };
    }
    case ".hermes/development/resume-state.json": {
      if (!isPlainObject(parsed)) {
        return { ok: false, detail: `${p}: expected object` };
      }
      return { ok: true, detail: "resume-state ok" };
    }
    case ".hermes/development/STAGE_RUNTIME.json": {
      if (!isPlainObject(parsed)) {
        return { ok: false, detail: `${p}: expected object` };
      }
      if (typeof parsed.schemaVersion !== "number") {
        return { ok: false, detail: `${p}: missing schemaVersion` };
      }
      if (!isPlainObject(parsed.stages)) {
        return { ok: false, detail: `${p}: missing stages object` };
      }
      return { ok: true, detail: "stage runtime ok" };
    }
    case ".hermes/memory/rick-progress.jsonl": {
      // Validated as jsonl earlier in this function when path ends with .jsonl
      return { ok: true, detail: "progress jsonl ok" };
    }
    case "RICK_DEVELOPMENT_CHECKPOINT.md": {
      if (typeof text !== "string" || text.length === 0) {
        return { ok: false, detail: `${p}: empty checkpoint md` };
      }
      return { ok: true, detail: "human checkpoint ok" };
    }
    case ".hermes/development/stage-runs.json": {
      if (!Array.isArray(parsed)) {
        return { ok: false, detail: `${p}: expected array` };
      }
      return { ok: true, detail: "stage-runs ok" };
    }
    default:
      return { ok: true, detail: "managed path ok" };
  }
}

export async function classifyDirtyWorktree(
  porcelainFiles: string[],
  cwd = process.cwd(),
): Promise<ClassifyDirtyResult> {
  const relPaths = parsePorcelainPaths(porcelainFiles);
  if (relPaths.length === 0) {
    return {
      classification: "CLEAN",
      managedFiles: [],
      unexpectedFiles: [],
      validationErrors: [],
    };
  }
  if (relPaths.includes("GIT_STATUS_FAILED")) {
    return {
      classification: "UNEXPECTED_DIRTY",
      managedFiles: [],
      unexpectedFiles: ["GIT_STATUS_FAILED"],
      validationErrors: ["git status failed"],
    };
  }

  const managedFiles: string[] = [];
  const unexpectedFiles: string[] = [];
  for (const p of relPaths) {
    if (isManagedStatePath(p)) managedFiles.push(p);
    else unexpectedFiles.push(p);
  }

  if (unexpectedFiles.length > 0) {
    return {
      classification: "UNEXPECTED_DIRTY",
      managedFiles,
      unexpectedFiles,
      validationErrors: [],
    };
  }

  const validationErrors: string[] = [];
  for (const p of managedFiles) {
    const v = await validateManagedStateFile(p, cwd);
    if (!v.ok) validationErrors.push(v.detail);
  }
  if (validationErrors.length > 0) {
    return {
      classification: "MANAGED_STATE_INVALID",
      managedFiles,
      unexpectedFiles: [],
      validationErrors,
    };
  }

  return {
    classification: "MANAGED_STATE_DIRTY",
    managedFiles,
    unexpectedFiles: [],
    validationErrors: [],
  };
}

/** Absolute helpers for callers that already hold DEV_ROOT paths. */
export function managedStateAbsPaths(cwd = process.cwd()): string[] {
  return MANAGED_STATE_EXACT_REL_PATHS.map((p) => path.join(cwd, p));
}

export function isUnderDevRoot(absOrRel: string): boolean {
  const n = normalizeRepoRelPath(
    path.isAbsolute(absOrRel)
      ? path.relative(process.cwd(), absOrRel)
      : absOrRel,
  );
  return n.startsWith(".hermes/development/");
}

void DEV_ROOT;
