/**
 * Stage 10 — Obsidian research vault sync helpers.
 *
 * Writes go through proposeVaultWrite → applyVaultWrite (approval discipline).
 * System research projections are reproducible SYSTEM RESEARCH PROJECTION
 * content, but still require approved=true to touch disk (same as other vault writes).
 *
 * Cloud/Local: projected notes live in the shared Obsidian vault and become
 * visible after the vault's existing sync. Stage 9 JSON store is NOT synced
 * by Stage 10.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  applyVaultWrite,
  proposeVaultWrite,
  resolveVaultRoot,
  type VaultWriteProposal,
} from "@/lib/rick-core/obsidian";
import {
  getResearchRun,
  listResearchRuns,
  loadStoredResearchRun,
} from "@/lib/rick-research/research-history";
import {
  RESEARCH_HISTORY_INDEX_REL,
  RESEARCH_VAULT_MANUAL_EDIT_POLICY,
  RESEARCH_VAULT_RUNS_REL,
  RESEARCH_VAULT_TOPICS_REL,
  RESEARCH_VAULT_USER_NOTES_REL,
  buildResearchHistoryIndex,
  buildTopicNoteStub,
  projectResearchRun,
  researchRunNoteRelPath,
  topicNoteRelPath,
  type ResearchVaultFile,
  type ResearchVaultProjection,
} from "@/lib/rick-research/obsidian-research";
import type { ResearchRun } from "@/lib/rick-research/types";
import { assertSafeResearchRunId } from "@/lib/rick-research/persistent-research-run";

export { RESEARCH_VAULT_MANUAL_EDIT_POLICY };

export type ProjectToVaultResult = {
  projection: ResearchVaultProjection;
  proposals: VaultWriteProposal[];
  applied: Array<{ ok: boolean; path: string; message: string }>;
  policy: string;
};

function assertUnderVaultRoot(relPath: string): string {
  const root = path.resolve(resolveVaultRoot());
  const full = path.resolve(root, relPath);
  if (!full.startsWith(root + path.sep) && full !== root) {
    throw new Error(`UNSAFE_PATH: escapes vault root (${relPath})`);
  }
  if (relPath.includes("..")) {
    throw new Error(`UNSAFE_PATH: ${relPath}`);
  }
  return relPath;
}

/** Propose vault writes for a projection (does not write until approved). */
export function proposeResearchVaultProjection(
  projection: ResearchVaultProjection,
): VaultWriteProposal[] {
  return projection.files.map((f) => {
    assertUnderVaultRoot(f.relPath);
    return proposeVaultWrite({
      relPath: f.relPath,
      content: f.content,
      mode: "overwrite",
    });
  });
}

/**
 * Apply projection files to the vault.
 * Requires approved=true — does not bypass propose/approve discipline.
 */
export async function applyResearchVaultProjection(
  projection: ResearchVaultProjection,
  opts?: { approved?: boolean },
): Promise<Array<{ ok: boolean; path: string; message: string }>> {
  const proposals = proposeResearchVaultProjection(projection);
  const results = [];
  for (const p of proposals) {
    results.push(await applyVaultWrite(p, { approved: opts?.approved === true }));
  }
  return results;
}

/**
 * Project a ResearchRun (in-memory or loaded) to the shared vault.
 */
export async function projectResearchRunToVault(
  runOrId: ResearchRun | string,
  opts?: { approved?: boolean; researchStoreRoot?: string },
): Promise<ProjectToVaultResult> {
  let run: ResearchRun | null;
  if (typeof runOrId === "string") {
    run = await getResearchRun(runOrId, opts?.researchStoreRoot);
    if (!run) {
      throw new Error(`Research run not found: ${runOrId}`);
    }
  } else {
    run = runOrId;
  }
  const projection = projectResearchRun(run);
  const proposals = proposeResearchVaultProjection(projection);
  const applied =
    opts?.approved === true
      ? await applyResearchVaultProjection(projection, { approved: true })
      : proposals.map((p) => ({
          ok: false,
          path: p.relPath,
          message: "Awaiting approval (pass approved=true to write).",
        }));
  return {
    projection,
    proposals,
    applied,
    policy: RESEARCH_VAULT_MANUAL_EDIT_POLICY,
  };
}

/**
 * Rebuild all derived research vault notes/indexes from Stage 9 canonical runs.
 * Idempotent: same paths overwritten; no duplicates.
 */
export async function rebuildResearchVaultProjection(opts?: {
  approved?: boolean;
  researchStoreRoot?: string;
  removeOrphans?: boolean;
}): Promise<{
  projected: string[];
  indexPath: string;
  orphans: string[];
  corrupt: string[];
  applied: Array<{ ok: boolean; path: string; message: string }>;
}> {
  const summaries = await listResearchRuns({}, opts?.researchStoreRoot);
  const projected: string[] = [];
  const corrupt: string[] = [];
  const allFiles: ResearchVaultFile[] = [];
  const topicMap = new Map<
    string,
    Array<{ id: string; goal: string; mode: string; status: string }>
  >();

  for (const s of summaries) {
    const loaded = await loadStoredResearchRun(s.id, opts?.researchStoreRoot);
    if (!loaded.ok) {
      corrupt.push(s.id);
      continue;
    }
    const proj = projectResearchRun(loaded.run);
    for (const f of proj.files) {
      if (f.kind === "run") {
        allFiles.push(f);
        projected.push(f.relPath);
      } else if (f.kind === "topic") {
        // Collect topic links across runs — merge later
        const topic = f.relPath.split("/").pop()?.replace(/\.md$/, "") ?? "";
        const human = topic.replace(/_/g, " ");
        const list = topicMap.get(human) ?? [];
        list.push({
          id: loaded.run.id,
          goal:
            loaded.run.researchPlan?.normalizedGoal ??
            loaded.run.question,
          mode: loaded.run.mode,
          status: loaded.run.status,
        });
        topicMap.set(human, list);
      }
    }
  }

  for (const [topic, runs] of topicMap) {
    try {
      allFiles.push({
        relPath: topicNoteRelPath(topic),
        content: buildTopicNoteStub(topic, runs),
        kind: "topic",
      });
    } catch {
      /* skip */
    }
  }

  const origin = process.env.RICK_DEPLOYMENT_ORIGIN?.trim().toLowerCase();
  const indexContent = buildResearchHistoryIndex(
    summaries.map((s) => ({
      id: s.id,
      goal: s.goal,
      originalRequest: s.originalRequest,
      mode: s.mode,
      status: s.status,
      updatedAt: s.updatedAt,
      origin:
        origin === "cloud" || origin === "local" ? origin : undefined,
    })),
  );
  allFiles.push({
    relPath: RESEARCH_HISTORY_INDEX_REL,
    content: indexContent,
    kind: "index",
  });

  // User notes stub — never overwrite existing user annotations
  const userNotesReadme = `${RESEARCH_VAULT_USER_NOTES_REL}/README.md`;
  const vaultRoot = resolveVaultRoot();
  const userNotesFull = path.join(vaultRoot, userNotesReadme);
  let userNotesExists = false;
  try {
    await fs.access(userNotesFull);
    userNotesExists = true;
  } catch {
    /* create stub */
  }
  if (!userNotesExists) {
    allFiles.push({
      relPath: userNotesReadme,
      content: [
        "---",
        'rick_type: research_user_notes',
        "generated_by: rick_eyes",
        "---",
        "",
        "# User Notes",
        "",
        "Put Michael's annotations here (or companion `*.notes.md` files).",
        "Generated run notes under `Runs/` may be overwritten on rebuild.",
        "",
      ].join("\n"),
      kind: "user_notes_stub",
    });
  }

  // Orphan detection: generated run notes without canonical run
  const orphans: string[] = [];
  const runsDir = path.join(vaultRoot, RESEARCH_VAULT_RUNS_REL);
  try {
    const names = await fs.readdir(runsDir);
    const canonical = new Set(summaries.map((s) => s.id));
    for (const name of names) {
      if (!name.endsWith(".md")) continue;
      const id = name.replace(/\.md$/, "");
      if (!canonical.has(id)) {
        orphans.push(`${RESEARCH_VAULT_RUNS_REL}/${name}`);
        if (opts?.removeOrphans && opts.approved) {
          // Only remove when explicitly requested + approved
          await fs.unlink(path.join(runsDir, name)).catch(() => undefined);
        }
      }
    }
  } catch {
    /* no runs dir yet */
  }

  const projection: ResearchVaultProjection = {
    runId: "_rebuild",
    files: allFiles,
    generatedAt: new Date().toISOString(),
    sourceRunVersion: 1,
    projectionVersion: 1,
    sourceHash: "rebuild",
  };

  const applied =
    opts?.approved === true
      ? await applyResearchVaultProjection(projection, { approved: true })
      : proposeResearchVaultProjection(projection).map((p) => ({
          ok: false,
          path: p.relPath,
          message: "Awaiting approval",
        }));

  return {
    projected,
    indexPath: RESEARCH_HISTORY_INDEX_REL,
    orphans,
    corrupt,
    applied,
  };
}

/**
 * Discover projected research notes in the shared vault (read-only).
 * Does NOT treat notes as canonical ResearchRun state.
 */
export async function discoverVaultResearchProjections(): Promise<
  Array<{
    runId: string;
    relPath: string;
    generated: boolean;
    mode?: string;
    status?: string;
    orphanHint?: boolean;
  }>
> {
  const root = resolveVaultRoot();
  const dir = path.join(root, RESEARCH_VAULT_RUNS_REL);
  const out: Array<{
    runId: string;
    relPath: string;
    generated: boolean;
    mode?: string;
    status?: string;
    orphanHint?: boolean;
  }> = [];
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    if (!name.endsWith(".md")) continue;
    const runId = name.replace(/\.md$/, "");
    try {
      assertSafeResearchRunId(runId);
    } catch {
      continue;
    }
    const relPath = `${RESEARCH_VAULT_RUNS_REL}/${name}`;
    const raw = await fs.readFile(path.join(dir, name), "utf8");
    const generated = /generated_by:\s*rick_eyes/.test(raw);
    const mode = raw.match(/^mode:\s*"?([^"\n]+)"?/m)?.[1];
    const status = raw.match(/^status:\s*"?([^"\n]+)"?/m)?.[1];
    const canon = await getResearchRun(runId);
    out.push({
      runId,
      relPath,
      generated,
      mode,
      status,
      orphanHint: !canon,
    });
  }
  return out;
}

/**
 * CRITICAL: never import Obsidian Markdown back into ResearchRun.
 * This helper exists to document/enforce the one-way boundary.
 */
export function importVaultNoteIntoResearchRun(_markdown: string): never {
  void _markdown;
  throw new Error(
    "MANUAL_EDIT_NOT_IMPORTED: Obsidian research projections are one-way. " +
      RESEARCH_VAULT_MANUAL_EDIT_POLICY,
  );
}

/** Scan vault research area for a forbidden secret string. */
export async function vaultResearchContainsSecret(
  secret: string,
): Promise<boolean> {
  if (!secret) return false;
  const root = resolveVaultRoot();
  const base = path.join(root, "RICK/Research");
  async function walk(dir: string): Promise<boolean> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (await walk(full)) return true;
      } else if (e.name.endsWith(".md")) {
        const raw = await fs.readFile(full, "utf8");
        if (raw.includes(secret)) return true;
      }
    }
    return false;
  }
  return walk(base);
}

export function getResearchVaultRunsRel(): string {
  return RESEARCH_VAULT_RUNS_REL;
}

export function getResearchHistoryIndexRel(): string {
  return RESEARCH_HISTORY_INDEX_REL;
}

export { researchRunNoteRelPath, RESEARCH_VAULT_TOPICS_REL };
