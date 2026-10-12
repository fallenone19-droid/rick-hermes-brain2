/**
 * Paths + JSON persistence for development orchestrator.
 * Canonical under .hermes/development/ — runtime memory stays separate.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "./atomic";
import type {
  BuildRoadmap,
  Checkpoint,
  Scorecard,
  StageRun,
  StageSpec,
} from "./contracts";
import { rickRepoRoot } from "../rick-repo-root";

export const DEV_ROOT = path.join(rickRepoRoot(), ".hermes", "development");
export const ROADMAP_PATH = path.join(DEV_ROOT, "RICK_BUILD_ROADMAP.json");
export const CHECKPOINT_PATH = path.join(DEV_ROOT, "CURRENT_CHECKPOINT.json");
export const SCORECARD_PATH = path.join(DEV_ROOT, "SCORECARD.json");
export const RUNS_PATH = path.join(DEV_ROOT, "stage-runs.json");
export const STAGES_DIR = path.join(DEV_ROOT, "stages");
export const REPORTS_DIR = path.join(DEV_ROOT, "reports");
export const HUMAN_CHECKPOINT = path.join(
  rickRepoRoot(),
  "RICK_DEVELOPMENT_CHECKPOINT.md",
);

async function ensureDirs(): Promise<void> {
  await fs.mkdir(DEV_ROOT, { recursive: true });
  await fs.mkdir(STAGES_DIR, { recursive: true });
  await fs.mkdir(REPORTS_DIR, { recursive: true });
}

export async function writeJson(file: string, data: unknown): Promise<void> {
  await ensureDirs();
  await writeAtomicJson(file, data);
}

export async function readJson<T>(file: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function loadRoadmap(): Promise<BuildRoadmap | null> {
  return readJson<BuildRoadmap>(ROADMAP_PATH);
}

export async function saveRoadmap(roadmap: BuildRoadmap): Promise<void> {
  await writeJson(ROADMAP_PATH, roadmap);
}

export async function loadCheckpoint(): Promise<Checkpoint | null> {
  return readJson<Checkpoint>(CHECKPOINT_PATH);
}

export async function saveCheckpoint(cp: Checkpoint): Promise<void> {
  await writeJson(CHECKPOINT_PATH, cp);
}

export async function loadScorecard(): Promise<Scorecard | null> {
  return readJson<Scorecard>(SCORECARD_PATH);
}

export async function saveScorecard(sc: Scorecard): Promise<void> {
  await writeJson(SCORECARD_PATH, sc);
}

export async function loadRuns(): Promise<StageRun[]> {
  return (await readJson<StageRun[]>(RUNS_PATH)) ?? [];
}

export async function saveRuns(runs: StageRun[]): Promise<void> {
  await writeJson(RUNS_PATH, runs.slice(0, 200));
}

export async function loadStageSpec(id: string): Promise<StageSpec | null> {
  return readJson<StageSpec>(path.join(STAGES_DIR, `${id}.json`));
}

export async function saveStageSpec(spec: StageSpec): Promise<void> {
  await writeJson(path.join(STAGES_DIR, `${spec.id}.json`), spec);
}

export async function writeReport(
  runId: string,
  content: string,
): Promise<string> {
  await ensureDirs();
  const file = path.join(REPORTS_DIR, `${runId}-STOP-PACKET.md`);
  await fs.writeFile(file, content, "utf8");
  return file;
}

/** Test helper */
export async function __resetDevOrchestratorStore(): Promise<void> {
  await ensureDirs();
  const extra = [
    path.join(DEV_ROOT, "AUTOMATION_STATE.json"),
    path.join(DEV_ROOT, "PENDING_REVIEW.json"),
    path.join(DEV_ROOT, "PENDING_APPROVAL.json"),
    path.join(DEV_ROOT, "APPROVAL_AUDIT.jsonl"),
    path.join(DEV_ROOT, "LAST_RUN.json"),
    path.join(DEV_ROOT, "RUN_HISTORY.jsonl"),
    path.join(DEV_ROOT, "resume-state.json"),
    // Stage 2.1+ overlays — must clear or fixture stages appear already PASS
    path.join(DEV_ROOT, "STAGE_RUNTIME.json"),
    path.join(DEV_ROOT, "DEVELOPMENT_OUTPUT.json"),
  ];
  for (const f of [
    ROADMAP_PATH,
    CHECKPOINT_PATH,
    SCORECARD_PATH,
    RUNS_PATH,
    HUMAN_CHECKPOINT,
    ...extra,
  ]) {
    try {
      await fs.unlink(f);
    } catch {
      /* missing ok */
    }
  }
}
