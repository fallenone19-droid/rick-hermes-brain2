/**
 * Stage 9 — durable ResearchRun persistence (canonical application store).
 *
 * Storage root (configurable):
 *   process.cwd()/.hermes/memory/research/   OR  $RICK_RESEARCH_STORE_ROOT
 *
 * Layout:
 *   runs/<safeId>.json   — canonical run documents
 *   index.json           — derived listing index (rebuildable)
 *
 * Cloud/Local note: this store is per-deployment. It does NOT sync across
 * Cloud Rick and Local Rick. Stage 10 Obsidian addresses shared representation.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  ResearchMode,
  ResearchRun,
  ResearchRunListOptions,
  ResearchRunStatus,
  ResearchRunSummary,
  StoredRunLoadResult,
} from "@/lib/rick-research/types";
import { RESEARCH_RUN_SCHEMA_VERSION } from "@/lib/rick-research/types";
import { nowIso } from "@/lib/rick-research/ids";
import {
  assertSafeResearchRunId,
  prepareRunForPersistence,
  summarizeResearchRun,
  validatePersistedResearchRun,
} from "@/lib/rick-research/persistent-research-run";

export type ResearchRunRepository = {
  save(run: ResearchRun): Promise<ResearchRun>;
  getById(id: string): Promise<ResearchRun | null>;
  list(options?: ResearchRunListOptions): Promise<ResearchRunSummary[]>;
  delete?(id: string): Promise<boolean>;
  rebuildIndex(): Promise<ResearchRunSummary[]>;
  storageStats(): Promise<{ runCount: number; approxBytes: number; root: string }>;
};

type IndexFile = {
  version: 1;
  updatedAt: string;
  runs: ResearchRunSummary[];
};

function researchStoreRoot(): string {
  const env = process.env.RICK_RESEARCH_STORE_ROOT?.trim();
  if (env) return path.resolve(env);
  return path.join(process.cwd(), ".hermes", "memory", "research");
}

function runsDir(root = researchStoreRoot()): string {
  return path.join(root, "runs");
}

function indexPath(root = researchStoreRoot()): string {
  return path.join(root, "index.json");
}

function runFilePath(id: string, root = researchStoreRoot()): string {
  const safe = assertSafeResearchRunId(id);
  return path.join(runsDir(root), `${safe}.json`);
}

/** Atomic write: temp file → rename (avoids truncate-corrupt on crash). */
export async function writeAtomicFile(
  filePath: string,
  content: string,
): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const base = path.basename(filePath);
  const tmp = path.join(
    dir,
    `.${base}.${process.pid}.${Date.now().toString(36)}.tmp`,
  );
  await fs.writeFile(tmp, content, "utf8");
  await fs.rename(tmp, filePath);
}

let writeChain: Promise<void> = Promise.resolve();

/** Serialize writes within one process to reduce concurrent corruption. */
function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeChain.then(fn, fn);
  writeChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function deriveStatus(run: ResearchRun): ResearchRunStatus | "interrupted" {
  if (run.status === "running" || run.status === "planned") {
    return "interrupted";
  }
  return run.status;
}

async function readIndex(root = researchStoreRoot()): Promise<IndexFile | null> {
  try {
    const raw = await fs.readFile(indexPath(root), "utf8");
    const parsed = JSON.parse(raw) as IndexFile;
    if (parsed?.version !== 1 || !Array.isArray(parsed.runs)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeIndex(
  summaries: ResearchRunSummary[],
  root = researchStoreRoot(),
): Promise<void> {
  const file: IndexFile = {
    version: 1,
    updatedAt: nowIso(),
    runs: summaries,
  };
  await writeAtomicFile(indexPath(root), `${JSON.stringify(file, null, 2)}\n`);
}

export async function rebuildResearchIndex(
  root = researchStoreRoot(),
): Promise<ResearchRunSummary[]> {
  await fs.mkdir(runsDir(root), { recursive: true });
  const names = await fs.readdir(runsDir(root)).catch(() => [] as string[]);
  const summaries: ResearchRunSummary[] = [];
  for (const name of names) {
    if (!name.endsWith(".json") || name.startsWith(".")) continue;
    const id = name.replace(/\.json$/, "");
    const loaded = await loadStoredResearchRun(id, root);
    if (loaded.ok) {
      const s = summarizeResearchRun(loaded.run);
      s.derivedStatus = deriveStatus(loaded.run);
      summaries.push(s);
    }
  }
  summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  await writeIndex(summaries, root);
  return summaries;
}

/**
 * Load + validate a stored run. Isolates corrupt files.
 */
export async function loadStoredResearchRun(
  id: string,
  root = researchStoreRoot(),
): Promise<StoredRunLoadResult> {
  try {
    assertSafeResearchRunId(id);
  } catch (e) {
    return {
      ok: false,
      id,
      code: "UNSAFE_ID",
      message: String(e),
    };
  }

  const file = runFilePath(id, root);
  let raw: string;
  try {
    raw = await fs.readFile(file, "utf8");
  } catch {
    return { ok: false, id, code: "NOT_FOUND", message: `No run file for ${id}` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return {
      ok: false,
      id,
      code: "CORRUPT",
      message: `Invalid JSON: ${String(e)}`,
    };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, id, code: "CORRUPT", message: "Run is not an object" };
  }

  const obj = parsed as Record<string, unknown>;
  const version = obj.version;
  if (typeof version === "number" && version > RESEARCH_RUN_SCHEMA_VERSION) {
    return {
      ok: false,
      id,
      code: "UNSUPPORTED_RESEARCH_RUN_VERSION",
      message: `UNSUPPORTED_RESEARCH_RUN_VERSION: ${version}`,
    };
  }
  if (version != null && version !== RESEARCH_RUN_SCHEMA_VERSION && version !== 1) {
    // Only v1 supported today; unknown older non-1 also rejected
    if (typeof version !== "number" || version < 1) {
      return {
        ok: false,
        id,
        code: "UNSUPPORTED_RESEARCH_RUN_VERSION",
        message: `UNSUPPORTED_RESEARCH_RUN_VERSION: ${String(version)}`,
      };
    }
  }

  const validation = validatePersistedResearchRun(obj);
  if (!validation.ok) {
    return {
      ok: false,
      id,
      code: validation.fatal ? "VALIDATION_FAILED" : "CORRUPT",
      message: validation.errors.join("; "),
    };
  }

  const run = validation.run!;
  if (validation.warnings.length) {
    run.persistenceWarnings = [
      ...(run.persistenceWarnings ?? []),
      ...validation.warnings,
    ];
  }
  return { ok: true, run };
}

export async function saveResearchRun(
  run: ResearchRun,
  root = researchStoreRoot(),
): Promise<ResearchRun> {
  return withWriteLock(async () => {
    const prepared = prepareRunForPersistence(run);
    const file = runFilePath(prepared.id, root);
    await writeAtomicFile(file, `${JSON.stringify(prepared, null, 2)}\n`);

    // Update derived index (canonical file wins on drift)
    const summary = summarizeResearchRun(prepared);
    summary.derivedStatus = deriveStatus(prepared);
    const index = await readIndex(root);
    if (!index) {
      await rebuildResearchIndex(root);
      return prepared;
    }
    const rest = index.runs.filter((r) => r.id !== prepared.id);
    rest.push(summary);
    rest.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    await writeIndex(rest, root);
    return prepared;
  });
}

export async function getResearchRun(
  id: string,
  root = researchStoreRoot(),
): Promise<ResearchRun | null> {
  const loaded = await loadStoredResearchRun(id, root);
  return loaded.ok ? loaded.run : null;
}

export async function listResearchRuns(
  options: ResearchRunListOptions = {},
  root = researchStoreRoot(),
): Promise<ResearchRunSummary[]> {
  let index = await readIndex(root);
  if (!index) {
    const rebuilt = await rebuildResearchIndex(root);
    index = { version: 1, updatedAt: nowIso(), runs: rebuilt };
  } else {
    // Detect index drift for a sample: if any summary missing file, rebuild
    // Canonical wins — verify counts on first few by reloading when text filter needs accuracy
  }

  // Prefer canonical summaries from index; repair drift lazily when listing
  let summaries = [...index.runs];

  // If index empty but files exist, rebuild
  if (summaries.length === 0) {
    const names = await fs.readdir(runsDir(root)).catch(() => [] as string[]);
    if (names.some((n) => n.endsWith(".json"))) {
      summaries = await rebuildResearchIndex(root);
    }
  }

  // Sort: updatedAt DESC (documented)
  summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  if (options.status) {
    summaries = summaries.filter((s) => {
      if (options.status === "interrupted") {
        return s.derivedStatus === "interrupted" || s.status === "running" || s.status === "planned";
      }
      return s.status === options.status;
    });
  }
  if (options.mode) {
    summaries = summaries.filter((s) => s.mode === options.mode);
  }
  if (options.createdAfter) {
    summaries = summaries.filter((s) => s.createdAt >= options.createdAfter!);
  }
  if (options.createdBefore) {
    summaries = summaries.filter((s) => s.createdAt <= options.createdBefore!);
  }
  if (options.text?.trim()) {
    const q = options.text.trim().toLowerCase();
    summaries = summaries.filter(
      (s) =>
        (s.goal ?? "").toLowerCase().includes(q) ||
        (s.originalRequest ?? "").toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q),
    );
  }
  if (options.limit && options.limit > 0) {
    summaries = summaries.slice(0, options.limit);
  }
  return summaries;
}

export async function findResearchRuns(
  text: string,
  root = researchStoreRoot(),
): Promise<ResearchRunSummary[]> {
  return listResearchRuns({ text }, root);
}

export async function deleteResearchRun(
  id: string,
  root = researchStoreRoot(),
): Promise<boolean> {
  return withWriteLock(async () => {
    assertSafeResearchRunId(id);
    const file = runFilePath(id, root);
    try {
      await fs.unlink(file);
    } catch {
      return false;
    }
    const index = await readIndex(root);
    if (index) {
      await writeIndex(
        index.runs.filter((r) => r.id !== id),
        root,
      );
    }
    return true;
  });
}

export async function researchStorageStats(
  root = researchStoreRoot(),
): Promise<{ runCount: number; approxBytes: number; root: string }> {
  await fs.mkdir(runsDir(root), { recursive: true });
  const names = await fs.readdir(runsDir(root)).catch(() => [] as string[]);
  let bytes = 0;
  let count = 0;
  for (const name of names) {
    if (!name.endsWith(".json") || name.startsWith(".")) continue;
    count += 1;
    try {
      const st = await fs.stat(path.join(runsDir(root), name));
      bytes += st.size;
    } catch {
      /* ignore */
    }
  }
  try {
    const st = await fs.stat(indexPath(root));
    bytes += st.size;
  } catch {
    /* ignore */
  }
  return { runCount: count, approxBytes: bytes, root };
}

/**
 * Repair index entries that disagree with canonical run files.
 * Canonical run always wins.
 */
export async function repairResearchIndexDrift(
  root = researchStoreRoot(),
): Promise<ResearchRunSummary[]> {
  return rebuildResearchIndex(root);
}

export function createFileResearchRunRepository(
  root = researchStoreRoot(),
): ResearchRunRepository {
  return {
    save: (run) => saveResearchRun(run, root),
    getById: (id) => getResearchRun(id, root),
    list: (opts) => listResearchRuns(opts, root),
    delete: (id) => deleteResearchRun(id, root),
    rebuildIndex: () => rebuildResearchIndex(root),
    storageStats: () => researchStorageStats(root),
  };
}

export function getResearchStoreRoot(): string {
  return researchStoreRoot();
}

export function formatResearchHistory(
  summaries: ResearchRunSummary[],
): string {
  if (!summaries.length) return "Recent research\n\n(none)";
  const lines = ["Recent research", ""];
  summaries.forEach((s, i) => {
    const status =
      s.derivedStatus === "interrupted"
        ? "interrupted (was running/planned)"
        : s.status;
    lines.push(
      `${i + 1}. ${s.goal ?? s.originalRequest ?? s.id}`,
      `   Status: ${status}`,
      `   Mode: ${s.mode.toUpperCase()}`,
      `   Date: ${s.updatedAt.slice(0, 10)}`,
      `   Evidence: ${s.evidenceCount}  Claims: ${s.claimCount}  Syntheses: ${s.synthesisCount}`,
    );
    if (s.warningCount) lines.push(`   Warnings: ${s.warningCount}`);
    lines.push("");
  });
  return lines.join("\n");
}

export function formatResearchRunDetail(run: ResearchRun): string {
  return [
    `Research run:`,
    run.id,
    ``,
    `Goal:`,
    run.researchPlan?.normalizedGoal ?? run.question,
    ``,
    `Status: ${run.status}${run.status === "running" || run.status === "planned" ? " (incomplete / may be interrupted after restart)" : ""}`,
    `Mode: ${run.mode.toUpperCase()}`,
    `Schema version: ${run.version ?? RESEARCH_RUN_SCHEMA_VERSION}`,
    ``,
    `Plan: ${run.researchPlan?.subquestions.length ?? 0} subquestions`,
    `Executed queries: ${run.executedQueries?.length ?? run.queries.length}`,
    `Evidence: ${run.evidence.length}`,
    `Claims: ${run.extractedClaims?.length ?? 0}`,
    `Syntheses: ${run.syntheses?.length ?? 0}`,
    `Unknowns: ${run.unknowns.length}`,
    `Warnings: ${run.warnings.length}`,
    ``,
    `Created: ${run.createdAt}`,
    `Updated: ${run.updatedAt ?? run.createdAt}`,
    run.completedAt ? `Completed: ${run.completedAt}` : null,
    run.error ? `Error: ${run.error}` : null,
  ]
    .filter((l) => l != null)
    .join("\n");
}

/** Scan store files for a forbidden secret string (tests). */
export async function researchStoreContainsSecret(
  secret: string,
  root = researchStoreRoot(),
): Promise<boolean> {
  if (!secret) return false;
  const dir = runsDir(root);
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const raw = await fs.readFile(path.join(dir, name), "utf8");
    if (raw.includes(secret)) return true;
  }
  try {
    const idx = await fs.readFile(indexPath(root), "utf8");
    if (idx.includes(secret)) return true;
  } catch {
    /* ignore */
  }
  return false;
}
