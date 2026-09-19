/**
 * Night Shift observability read model (Phase 11) — read-only.
 * No authority / tenant / security policy changes.
 */
import fs from "node:fs";
import path from "node:path";
import type { NightShiftSessionState } from "./task-types";
import { COMPLETED_FINGERPRINT_REGISTRY } from "./completed-fingerprints";

export type NightShiftStatusSnapshot = {
  schema: "rick.night-shift.status.v1";
  generatedAt: string;
  sessionId: string | null;
  sessionStatus: string | null;
  sessionStart: string | null;
  activeWorkMs: number | null;
  hourlyPolling: "OFF";
  currentTaskId: string | null;
  currentPhase: string | null;
  currentBranch: string | null;
  currentPr: number | null;
  activeWorkerId: string | null;
  openaiReviewId: string | null;
  openaiDecision: string | null;
  queueDepthReady: number;
  queueDepthParkedHuman: number;
  queueDepthBlocked: number;
  completedTaskCount: number;
  parkedHumanTaskIds: string[];
  blockReasons: string[];
  nextSelectedTaskId: string | null;
  completedFingerprintCount: number;
  parkedHumanRefs: string[];
  walls: NightShiftSessionState["walls"] | null;
  handoffPath: string | null;
  backlogPath: string | null;
};

const DEFAULT_WALLS = {
  STAGE_605_STATUS: "PARKED_HUMAN" as const,
  TI_D6C_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6D_STATUS: "NOT_AUTHORIZED" as const,
  TI_D6E_STATUS: "NOT_AUTHORIZED" as const,
  TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D" as const,
  BUSINESS_OPERATIONS_GATE: "CLOSED" as const,
  TENANT_ISOLATION_VERIFIED: "NO" as const,
  AUTHORITY_EXPANSION: "NO" as const,
};

export function buildStatusFromSession(
  session: NightShiftSessionState | null,
  opts?: { handoffPath?: string | null; backlogPath?: string | null },
): NightShiftStatusSnapshot {
  const running = session?.tasks.find(
    (t) => t.state === "RUNNING" || t.state === "REPAIRING",
  );
  const ready = session?.tasks.filter((t) => t.state === "READY") || [];
  const parked =
    session?.tasks.filter((t) => t.state === "PARKED_HUMAN") || [];
  const blocked =
    session?.tasks.filter(
      (t) =>
        t.state === "BLOCKED_DEPENDENCY" || t.state === "BLOCKED_EXTERNAL",
    ) || [];

  return {
    schema: "rick.night-shift.status.v1",
    generatedAt: new Date().toISOString(),
    sessionId: session?.sessionId ?? null,
    sessionStatus: session?.status ?? null,
    sessionStart: session?.sessionStart ?? null,
    activeWorkMs: session?.activeWorkMs ?? null,
    hourlyPolling: "OFF",
    currentTaskId: running?.taskId ?? null,
    currentPhase: running?.phase ?? null,
    currentBranch: running?.currentBranch ?? null,
    currentPr: running?.currentPr ?? null,
    activeWorkerId: running?.ownerWorkerId ?? null,
    openaiReviewId: running?.openaiReviewId ?? null,
    openaiDecision: running?.openaiDecision ?? null,
    queueDepthReady: ready.length,
    queueDepthParkedHuman: parked.length,
    queueDepthBlocked: blocked.length,
    completedTaskCount: session?.completedTaskIds.length ?? 0,
    parkedHumanTaskIds: session?.parkedHumanTaskIds ?? [],
    blockReasons: blocked
      .map((t) => t.blockReason)
      .filter((x): x is string => Boolean(x)),
    nextSelectedTaskId: ready[0]?.taskId ?? null,
    completedFingerprintCount:
      COMPLETED_FINGERPRINT_REGISTRY.fingerprints.length,
    parkedHumanRefs: [
      ...(COMPLETED_FINGERPRINT_REGISTRY.parkedHumanRefs || []),
    ],
    walls: session?.walls ?? { ...DEFAULT_WALLS },
    handoffPath: opts?.handoffPath ?? null,
    backlogPath: opts?.backlogPath ?? null,
  };
}

/** Load optional persisted session JSON if present (read-only). */
export function loadSessionFile(
  filePath: string,
): NightShiftSessionState | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (data?.schema !== "rick.night-shift.session.v1") return null;
    return data as NightShiftSessionState;
  } catch {
    return null;
  }
}

export function findCanonicalHandoff(repoRoot: string): string | null {
  const dir = path.join(repoRoot, "rick/reviews/night-shift");
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter(
      (n) =>
        n.startsWith("RICK_NIGHT_SHIFT_HANDOFF__") &&
        (n.includes("IN_PROGRESS") || n.endsWith(".md")),
    )
    .sort();
  const active = files.find((f) => f.includes("IN_PROGRESS"));
  if (active) return path.join(dir, active);
  return files.length ? path.join(dir, files[files.length - 1]) : null;
}

export function loadNightShiftStatus(repoRoot = process.cwd()): NightShiftStatusSnapshot {
  const sessionPath = path.join(
    repoRoot,
    "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
  );
  const session = loadSessionFile(sessionPath);
  const handoffPath = findCanonicalHandoff(repoRoot);
  const backlogPath = path.join(
    repoRoot,
    "rick/reviews/night-shift/NIGHT_SHIFT_ACTIVE_BACKLOG.md",
  );
  return buildStatusFromSession(session, {
    handoffPath,
    backlogPath: fs.existsSync(backlogPath) ? backlogPath : null,
  });
}
