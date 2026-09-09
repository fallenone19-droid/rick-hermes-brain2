/**
 * Quota / rate-limit recovery — Rick Development Automation Live Acceptance plumbing.
 *
 * Provider usage limits, exhausted quotas, and rate limiting are environmental
 * conditions, not a FAIL of the stage under development. When detected mid-run
 * we PAUSE (PAUSED_RECOVERABLE) instead of failing, preserve all completed work,
 * and persist a small resume-state file so a later run (with capacity restored)
 * can pick the stage back up without rolling anything back or re-approving by
 * inference.
 */
import path from "node:path";
import type { BuildRoadmap, CommandResult } from "./contracts";
import { DEV_ROOT, readJson, writeJson } from "./persistence";
import { buildCheckpoint, writeHumanCheckpoint } from "./checkpoint";
import { ensureCanonicalRoadmap, getStage } from "./roadmap";
import { ensureScorecard } from "./scorecard";

export const RESUME_STATE_PATH = path.join(DEV_ROOT, "resume-state.json");

export type QuotaPauseKind =
  | "USAGE_LIMIT"
  | "PROVIDER_QUOTA_EXHAUSTED"
  | "RATE_LIMITED";

export type ResumeState = {
  stageId: string;
  runId: string;
  kind: QuotaPauseKind;
  pausedAt: string;
  completedWorkPreserved: true;
  detail?: string;
};

/**
 * Ordered pattern groups. Order matters: RATE_LIMITED before generic quota
 * wording (e.g. "rate limit exceeded" should not also read as a generic FAIL).
 * Deliberately narrow — must NOT match ordinary stage FAIL text such as
 * "FAIL intentional" or plain non-2xx tool errors.
 */
const QUOTA_PATTERNS: Array<{ kind: QuotaPauseKind; patterns: RegExp[] }> = [
  {
    kind: "RATE_LIMITED",
    patterns: [
      /\b429\b/i,
      /rate[\s_-]?limit(ed|ing)?/i,
      /too many requests/i,
      /retry[\s_-]?after/i,
    ],
  },
  {
    kind: "PROVIDER_QUOTA_EXHAUSTED",
    patterns: [
      /insufficient_quota/i,
      /quota[\s_-]?exceeded/i,
      /quota[\s_-]?exhausted/i,
      /out of quota/i,
      /exceeded your current quota/i,
      /billing hard limit/i,
      /you exceeded your current (api )?quota/i,
    ],
  },
  {
    kind: "USAGE_LIMIT",
    patterns: [
      /usage limit/i,
      /usage cap reached/i,
      /monthly (usage )?limit/i,
      /plan limit reached/i,
      /message limit reached/i,
      /you.?ve hit your usage limit/i,
      /daily limit reached/i,
    ],
  },
];

/**
 * Detect a provider/usage quota condition in free-form tool/command text.
 * Returns null for ordinary stage failures (e.g. assertion failures, non-zero
 * exit with app-level errors) — those remain real FAIL results.
 */
export function detectQuotaError(text: string): QuotaPauseKind | null {
  if (!text) return null;
  for (const group of QUOTA_PATTERNS) {
    if (group.patterns.some((re) => re.test(text))) {
      return group.kind;
    }
  }
  return null;
}

/** Scan a batch of command results (smoke/audit/regression) for a quota condition. */
export function detectQuotaFromResults(
  results: CommandResult[] | null | undefined,
): { kind: QuotaPauseKind; detail: string } | null {
  if (!results) return null;
  for (const r of results) {
    const kind = detectQuotaError(r.summary);
    if (kind) {
      return { kind, detail: `${r.command}: ${r.summary}`.slice(0, 500) };
    }
  }
  return null;
}

export async function loadResumeState(): Promise<ResumeState | null> {
  return readJson<ResumeState>(RESUME_STATE_PATH);
}

export async function saveResumeState(state: ResumeState): Promise<void> {
  await writeJson(RESUME_STATE_PATH, state);
}

export async function clearResumeState(): Promise<void> {
  const fs = await import("node:fs/promises");
  try {
    await fs.unlink(RESUME_STATE_PATH);
  } catch {
    /* already absent — fine */
  }
}

/**
 * Pause a run for a quota condition. Persists checkpoint with
 * PAUSED_RECOVERABLE and writes resume-state.json. Never marks the stage
 * FAIL and never rolls back already-completed valid work (prior PASS
 * commands/results in this run and prior stage PASS results untouched).
 * Stage 2.1: writes STAGE_RUNTIME only — static roadmap untouched.
 */
export async function pauseForQuota(opts: {
  roadmap: BuildRoadmap;
  stageId: string;
  runId: string;
  kind: QuotaPauseKind;
  detail: string;
}): Promise<{ roadmap: BuildRoadmap; resume: ResumeState }> {
  const { setStageRuntimeEntry, applyStageRuntimeOverlay } = await import(
    "./stage-runtime"
  );
  const stage = getStage(opts.roadmap, opts.stageId);
  let updatedRoadmap = opts.roadmap;
  if (stage) {
    const rt = await setStageRuntimeEntry(opts.stageId, {
      status: "PAUSED_RECOVERABLE",
      source: "quota",
    });
    updatedRoadmap = applyStageRuntimeOverlay(opts.roadmap, rt);
  }

  const resume: ResumeState = {
    stageId: opts.stageId,
    runId: opts.runId,
    kind: opts.kind,
    pausedAt: new Date().toISOString(),
    completedWorkPreserved: true,
    detail: opts.detail,
  };
  await saveResumeState(resume);

  const scorecard = await ensureScorecard();
  await writeHumanCheckpoint(
    buildCheckpoint({
      roadmap: updatedRoadmap,
      scorecard,
      lastRun: null,
      blockers: [
        `${opts.stageId}: PAUSED_RECOVERABLE (${opts.kind}) — completed work preserved, resume when capacity available`,
      ],
    }),
  );

  return { roadmap: updatedRoadmap, resume };
}

/**
 * A quota pause may only be resumed when capacity is (believed to be)
 * available again. Fixture/default resume assumes capacity is available
 * unless explicitly told otherwise.
 */
export function mayResumeFromQuotaPause(
  resume: ResumeState | null | undefined,
  opts?: { capacityAvailable?: boolean },
): boolean {
  if (!resume) return false;
  return opts?.capacityAvailable !== false;
}

/**
 * Resume a previously paused stage. If the stage was mid-run
 * (PAUSED_RECOVERABLE) it is restored to APPROVED so the runner can pick it
 * back up; if it already completed (PASS) while paused it is left alone.
 * Clears resume-state.json on success. Never invents an approval for a
 * stage that was not already APPROVED before the pause.
 * Stage 2.1: STAGE_RUNTIME only — static roadmap untouched.
 */
export async function resumeFromQuotaPause(opts?: {
  capacityAvailable?: boolean;
}): Promise<{ ok: boolean; resumed: boolean; detail: string }> {
  const resume = await loadResumeState();
  if (!mayResumeFromQuotaPause(resume, opts)) {
    return {
      ok: false,
      resumed: false,
      detail: resume
        ? "Capacity not available — remaining PAUSED_RECOVERABLE"
        : "No resume-state.json — nothing to resume",
    };
  }

  const {
    loadStageRuntime,
    setStageRuntimeEntry,
    applyStageRuntimeOverlay,
  } = await import("./stage-runtime");
  const roadmap = await ensureCanonicalRoadmap();
  const runtime = await loadStageRuntime();
  const effective = applyStageRuntimeOverlay(roadmap, runtime);
  const stage = getStage(effective, resume!.stageId);

  if (stage?.status === "PAUSED_RECOVERABLE") {
    await setStageRuntimeEntry(resume!.stageId, {
      status: "APPROVED",
      source: "quota",
    });
    await clearResumeState();
    return {
      ok: true,
      resumed: true,
      detail: `Resumed ${resume!.stageId} from ${resume!.kind} pause — restored to APPROVED in STAGE_RUNTIME (completed work preserved)`,
    };
  }

  // Already completed (e.g. PASS) while paused elsewhere — nothing to restore.
  await clearResumeState();
  return {
    ok: true,
    resumed: true,
    detail: stage
      ? `${resume!.stageId} already ${stage.status} — resume cleared, no restore needed`
      : `${resume!.stageId} not found in roadmap — resume cleared`,
  };
}
