import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { routeLogLine, routeRequest, type RouteDecision, type RouteRequest } from "@/lib/rick-compute-routing/routing";
import { brainHealth, type BrainHealth } from "./brain";
import { runToolkitEvals, type ToolkitEvalResult } from "./evals";
import { memorySearch, memoryStore, type MemoryHit } from "./memory";
import { trace } from "./trace";
import { runRubricSelfCheck } from "@/lib/rick-evals/run";

/**
 * #22 routing with the real "is a local model answering?" signal. Nothing calls this yet: wiring it into worker launching
 * is a core-loop change (RED gate). Until then it is the tested adapter the loop PR will call.
 */
export async function routeWithToolkit(
  req: Omit<RouteRequest, "localAvailable">,
  opts: { repoRoot?: string; hermesHome?: string; jobId?: string; baseUrl?: string; engine?: string; timeoutMs?: number; fetchImpl?: typeof fetch; now?: Date } = {},
): Promise<{ decision: RouteDecision; health: BrainHealth; logLine: string }> {
  const health = await brainHealth({ repoRoot: opts.repoRoot, baseUrl: opts.baseUrl, engine: opts.engine, timeoutMs: opts.timeoutMs, fetchImpl: opts.fetchImpl });
  const full: RouteRequest = { ...req, localAvailable: health.available };
  const decision = routeRequest(full);
  const logLine = routeLogLine(full, decision, opts.now);
  if (opts.hermesHome && opts.jobId) {
    trace(
      { jobId: opts.jobId, event: "route", detail: { provider: decision.provider, reason: decision.reason, localAvailable: health.available, taskType: req.taskType } },
      { hermesHome: opts.hermesHome, repoRoot: opts.repoRoot, now: opts.now },
    );
  }
  return { decision, health, logLine };
}

export type EvalsCrossCheck = { toolkit: ToolkitEvalResult; builtinOk: boolean; builtinCases: number; agree: boolean };

/**
 * rick-evals runs Rick's existing golden cases through the configured engine, and the in-repo graders run the same
 * cases: the two must agree on pass / fail. A disagreement means a rubric port drifted.
 */
export function evalsCrossCheck(opts: { repoRoot?: string; engine?: string } = {}): EvalsCrossCheck {
  const toolkit = runToolkitEvals({ repoRoot: opts.repoRoot, engine: opts.engine });
  const report = runRubricSelfCheck();
  const builtinCases = report.areas.flatMap((a) => a.cases).length;
  return { toolkit, builtinOk: report.ok, builtinCases, agree: toolkit.ok === report.ok };
}

export type KnowledgeChunk = { id: string; text: string; source: string };

/** Split a markdown file into chunks at "#"-headings, each at most `max` characters. Pure. */
export function chunkMarkdown(source: string, text: string, max = 1500): KnowledgeChunk[] {
  const parts = text.split(/\n(?=#{1,3} )/).map((p) => p.trim()).filter(Boolean);
  const out: KnowledgeChunk[] = [];
  for (const part of parts) {
    for (let i = 0; i < part.length; i += max) {
      const body = part.slice(i, i + max);
      out.push({ id: `${source}#${crypto.createHash("sha1").update(body).digest("hex").slice(0, 10)}`, text: body, source });
    }
  }
  return out;
}

/** Default knowledge sources: lessons and skills notes. Read only. */
export function defaultKnowledgeFiles(repoRoot = process.cwd()): string[] {
  const files: string[] = [];
  const lessons = path.join(repoRoot, "lessons", "LESSONS.md");
  if (fs.existsSync(lessons)) files.push(lessons);
  const skills = path.join(repoRoot, "RickVault", "07 Knowledge", "Skills");
  if (fs.existsSync(skills)) for (const f of fs.readdirSync(skills).sort()) if (f.endsWith(".md") && !f.startsWith("_")) files.push(path.join(skills, f));
  return files;
}

/**
 * Index lessons / skills notes into rick-memory (collection "knowledge"). READ ONLY on the sources: files are read, never
 * written; the index lives in the toolkit's own data folder.
 */
export function indexKnowledge(opts: { files?: string[]; repoRoot?: string; dataDir?: string; mock?: boolean } = {}): { files: number; chunks: number } {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const files = opts.files ?? defaultKnowledgeFiles(repoRoot);
  const chunks = files.flatMap((f) => chunkMarkdown(path.relative(repoRoot, f) || path.basename(f), fs.readFileSync(f, "utf8")));
  for (let i = 0; i < chunks.length; i += 200) {
    memoryStore(
      chunks.slice(i, i + 200).map((c) => ({ id: c.id, text: c.text, metadata: { source: c.source } })),
      { repoRoot, dataDir: opts.dataDir, collection: "knowledge", mock: opts.mock },
    );
  }
  return { files: files.length, chunks: chunks.length };
}

export function searchKnowledge(query: string, k = 5, opts: { repoRoot?: string; dataDir?: string; mock?: boolean } = {}): MemoryHit[] {
  return memorySearch(query, k, { repoRoot: opts.repoRoot, dataDir: opts.dataDir, collection: "knowledge", mock: opts.mock }).hits;
}
