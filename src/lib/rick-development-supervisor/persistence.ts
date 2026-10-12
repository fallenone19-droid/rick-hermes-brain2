/**
 * Durable supervisor state — survives process restart.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import {
  DEFAULT_MAX_REVISION_CYCLES,
  DEVELOPMENT_SUPERVISOR_POLICY_VERSION,
  type SupervisorPersistedState,
  type SupervisorReceipt,
} from "./types";
import { rickRepoRoot } from "../rick-repo-root";

function resolveSupervisorRoot(): string {
  const override = process.env.RICK_SUPERVISOR_ROOT?.trim();
  if (override) return path.resolve(override);
  return path.join(rickRepoRoot(), ".hermes", "development", "supervisor");
}

/** Mutable root so fixture smoke can isolate without wiping production closeout state. */
export let SUPERVISOR_ROOT = resolveSupervisorRoot();
export let SUPERVISOR_STATE_PATH = path.join(SUPERVISOR_ROOT, "STATE.json");
export let SUPERVISOR_RECEIPTS_DIR = path.join(SUPERVISOR_ROOT, "receipts");
export let SUPERVISOR_LINEAR_DIR = path.join(SUPERVISOR_ROOT, "linear");
export let SUPERVISOR_REVIEWS_DIR = path.join(SUPERVISOR_ROOT, "reviews");

function refreshSupervisorPaths(): void {
  SUPERVISOR_ROOT = resolveSupervisorRoot();
  SUPERVISOR_STATE_PATH = path.join(SUPERVISOR_ROOT, "STATE.json");
  SUPERVISOR_RECEIPTS_DIR = path.join(SUPERVISOR_ROOT, "receipts");
  SUPERVISOR_LINEAR_DIR = path.join(SUPERVISOR_ROOT, "linear");
  SUPERVISOR_REVIEWS_DIR = path.join(SUPERVISOR_ROOT, "reviews");
}

/** Test-only: redirect supervisor store (does not touch production path). */
export function __setSupervisorRootForTests(root: string | null): void {
  if (root) {
    process.env.RICK_SUPERVISOR_ROOT = root;
  } else {
    delete process.env.RICK_SUPERVISOR_ROOT;
  }
  refreshSupervisorPaths();
}

export function emptySupervisorState(
  partial?: Partial<SupervisorPersistedState>,
): SupervisorPersistedState {
  return {
    schemaVersion: 1,
    policyVersion: DEVELOPMENT_SUPERVISOR_POLICY_VERSION,
    currentStageId: null,
    executionStatus: "PENDING",
    supervisorStatus: "NONE",
    externalStageStatus: "NOT_PASS",
    reviewCycle: 0,
    maxRevisionCycles: DEFAULT_MAX_REVISION_CYCLES,
    latestReviewId: null,
    latestReviewedDiffHash: null,
    latestDecision: null,
    revisionInstructions: null,
    nextStage: null,
    linearIssueId: null,
    linearIssueUrl: null,
    linearProvider: null,
    latestReviewProvider: null,
    latestReviewModel: null,
    approvalState: {
      status: "NONE",
      stageId: null,
      approvalId: null,
      approvedAt: null,
      consumedAt: null,
    },
    notificationState: { lastDeliveryKeys: [] },
    knownLimitations: [],
    productionCloseout: null,
    updatedAt: new Date().toISOString(),
    ...partial,
  };
}

async function ensureDirs(): Promise<void> {
  await fs.mkdir(SUPERVISOR_ROOT, { recursive: true });
  await fs.mkdir(SUPERVISOR_RECEIPTS_DIR, { recursive: true });
  await fs.mkdir(SUPERVISOR_LINEAR_DIR, { recursive: true });
  await fs.mkdir(SUPERVISOR_REVIEWS_DIR, { recursive: true });
}

export async function loadSupervisorState(): Promise<SupervisorPersistedState> {
  await ensureDirs();
  try {
    const raw = await fs.readFile(SUPERVISOR_STATE_PATH, "utf8");
    return emptySupervisorState(JSON.parse(raw) as SupervisorPersistedState);
  } catch {
    return emptySupervisorState();
  }
}

export async function saveSupervisorState(
  state: SupervisorPersistedState,
): Promise<void> {
  await ensureDirs();
  await writeAtomicJson(SUPERVISOR_STATE_PATH, {
    ...state,
    updatedAt: new Date().toISOString(),
  });
}

export async function saveSupervisorReceipt(
  receipt: SupervisorReceipt,
): Promise<string> {
  await ensureDirs();
  const file = path.join(
    SUPERVISOR_RECEIPTS_DIR,
    `${receipt.stageId}__${receipt.receiptId}.json`,
  );
  await writeAtomicJson(file, receipt);
  return file;
}

export async function saveSupervisorReviewRecord(
  reviewId: string,
  body: unknown,
): Promise<string> {
  await ensureDirs();
  const file = path.join(SUPERVISOR_REVIEWS_DIR, `${reviewId}.json`);
  await writeAtomicJson(file, body);
  return file;
}

export async function __resetSupervisorStore(): Promise<void> {
  await fs.rm(SUPERVISOR_ROOT, { recursive: true, force: true });
  await ensureDirs();
}
