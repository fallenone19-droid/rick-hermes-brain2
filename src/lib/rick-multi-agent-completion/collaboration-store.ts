/**
 * Canonical durable Multi-Agent collaboration store — Slice B.
 * ONE store. Extends Slice A registry/workers; does not replace them.
 */
import fs from "node:fs";
import path from "node:path";
import {
  CANONICAL_COLLABORATION_STORE_COUNT,
  COLLABORATION_STORE_PATH_REL,
  MULTI_AGENT_SLICE_B_AUTHORIZATION,
  MULTI_AGENT_SLICE_B_ID,
} from "./slice-b-walls";
import { MULTI_AGENT_SYSTEM_COMPLETION } from "./walls";
import type { PermanentSpecialistId } from "./roster";
import type { AuthorityClass } from "./authority";
import type { ReceiptState } from "./policy";
import type { BoundedWorker } from "./workers";

export type CollaborationRunStatus =
  | "QUEUED"
  | "RUNNING"
  | "WAITING"
  | "BLOCKED"
  | "REVIEW"
  | "COMPLETE"
  | "FAILED"
  | "CANCELLED"
  | "RECONCILE_REQUIRED";

export type ChainType = "SOFTWARE" | "RESEARCH" | "BOOK" | "VIDEO";

export type CollaborationQueueItem = {
  queueItemId: string;
  queueId: string;
  runId: string;
  taskId: string;
  ownerSpecialist: PermanentSpecialistId;
  status:
    | "assignment"
    | "queued"
    | "working"
    | "waiting"
    | "blocked"
    | "review"
    | "complete"
    | "cancelled"
    | "reconcile-required";
  tenantId: string;
  contextPacketId: string;
  authority: AuthorityClass;
  summary: string;
  createdAt: string;
  updatedAt: string;
};

export type CollaborationHandoffReceipt = {
  receiptId: string;
  runId: string;
  taskId: string;
  fromAgent: string;
  toAgent: string;
  action: string;
  requestedAt: string;
  attemptedAt: string | null;
  verifiedAt: string | null;
  status: ReceiptState;
  inputContextRef: string;
  outputRef: string | null;
  tenantId: string;
  authorityContext: AuthorityClass;
  modelUsed: string | null;
  toolsUsed: string[];
  workerId: string | null;
  grantsAuthority: false;
  containsSecrets: false;
};

export type CollaborationRun = {
  RUN_ID: string;
  PROJECT_ID: string;
  TASK_ID: string;
  TENANT_ID: string;
  REQUESTED_BY: "michael" | "rick";
  ORCHESTRATOR: "Rick";
  CHAIN_TYPE: ChainType;
  STARTED_AT: string;
  UPDATED_AT: string;
  COMPLETED_AT: string | null;
  CURRENT_OWNER: string;
  CURRENT_STEP: string;
  STATUS: CollaborationRunStatus;
  PARTICIPATING_AGENTS: PermanentSpecialistId[];
  WORKERS: string[];
  CONTEXT_PACKET_IDS: string[];
  QUEUE_ITEM_IDS: string[];
  AUTHORITY_CONTEXT: AuthorityClass;
  APPROVAL_STATE: "NONE_REQUIRED" | "APPROVAL_REQUIRED" | "BLOCKED";
  MODEL_ROUTING_RECEIPTS: string[];
  TOOL_ROUTING_RECEIPTS: string[];
  ACTION_RECEIPTS: string[];
  COLLABORATION_RECEIPTS: string[];
  OUTPUT_ARTIFACTS: string[];
  BLOCKERS: string[];
  ERRORS: string[];
  FINAL_RESULT_STATE: string | null;
  STEPS: Array<{
    step: string;
    agent: PermanentSpecialistId | "rick";
    status: ReceiptState;
    at: string;
    note: string;
  }>;
  resumeKey: string;
};

export type CollaborationStore = {
  version: 1;
  storeId: "canonical_multi_agent_collaboration_store";
  CANONICAL_COLLABORATION_STORE_COUNT: 1;
  authorization: typeof MULTI_AGENT_SLICE_B_AUTHORIZATION;
  sliceId: typeof MULTI_AGENT_SLICE_B_ID;
  MULTI_AGENT_SYSTEM_COMPLETION: "IN_PROGRESS" | "COMPLETE";
  runs: CollaborationRun[];
  queueItems: CollaborationQueueItem[];
  receipts: CollaborationHandoffReceipt[];
  workers: BoundedWorker[];
  workerUsage: {
    resumes: number;
    spawns: number;
    duplicatesAvoided: number;
  };
  updatedAt: string;
};

function defaultStore(): CollaborationStore {
  return {
    version: 1,
    storeId: "canonical_multi_agent_collaboration_store",
    CANONICAL_COLLABORATION_STORE_COUNT: 1,
    authorization: MULTI_AGENT_SLICE_B_AUTHORIZATION,
    sliceId: MULTI_AGENT_SLICE_B_ID,
    MULTI_AGENT_SYSTEM_COMPLETION,
    runs: [],
    queueItems: [],
    receipts: [],
    workers: [],
    workerUsage: { resumes: 0, spawns: 0, duplicatesAvoided: 0 },
    updatedAt: new Date().toISOString(),
  };
}

export function collaborationStorePath(cwd = process.cwd()): string {
  return path.join(cwd, COLLABORATION_STORE_PATH_REL);
}

export function emptyCollaborationStore(): CollaborationStore {
  if (CANONICAL_COLLABORATION_STORE_COUNT !== 1) {
    throw new Error("CANONICAL_COLLABORATION_STORE_COUNT must be 1");
  }
  return defaultStore();
}

export function loadCollaborationStore(cwd = process.cwd()): CollaborationStore {
  const p = collaborationStorePath(cwd);
  if (!fs.existsSync(p)) return emptyCollaborationStore();
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as CollaborationStore;
    if (raw.storeId !== "canonical_multi_agent_collaboration_store") {
      throw new Error("invalid collaboration store id");
    }
    if (raw.CANONICAL_COLLABORATION_STORE_COUNT !== 1) {
      throw new Error("duplicate collaboration store forbidden");
    }
    return {
      ...emptyCollaborationStore(),
      ...raw,
      MULTI_AGENT_SYSTEM_COMPLETION,
    };
  } catch {
    return emptyCollaborationStore();
  }
}

export function persistCollaborationStore(
  store: CollaborationStore,
  cwd = process.cwd(),
): CollaborationStore {
  if (CANONICAL_COLLABORATION_STORE_COUNT !== 1) {
    throw new Error("CANONICAL_COLLABORATION_STORE_COUNT must be 1");
  }
  const next: CollaborationStore = {
    ...store,
    storeId: "canonical_multi_agent_collaboration_store",
    CANONICAL_COLLABORATION_STORE_COUNT: 1,
    MULTI_AGENT_SYSTEM_COMPLETION,
    updatedAt: new Date().toISOString(),
  };
  const p = collaborationStorePath(cwd);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  return next;
}

/** Reload from disk — used by queue persistence / resume proofs. */
export function reloadCollaborationStore(cwd = process.cwd()): CollaborationStore {
  return loadCollaborationStore(cwd);
}
