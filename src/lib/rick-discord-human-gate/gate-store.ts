/**
 * Durable Discord human-gate store (file-backed).
 * Create gate first → optional Discord notify → map interaction → revalidate → consume once.
 * Does not open BOG / Decision D / spend / publish.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { rickRepoRoot } from "../rick-repo-root";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { normalizeSupervisorVerdict } from "@/lib/rick-development-supervisor/verdict-alias";
import { unresolvedApprovalsChannelBinding } from "./channel-binding";
import type {
  DiscordHumanGate,
  ExactRevalidateInput,
  HumanGateChannelBinding,
  HumanGateType,
  RevalidateResult,
} from "./types";
import {
  ALLOWED_GATED_ACTION_MERGE,
  DISCORD_HUMAN_GATE_SCHEMA,
  HUMAN_GATE_CHANNEL_NAME,
} from "./types";
import { carryApprovalAfterBaseMove, selectCarrySource, type CarryGate } from "./carry-approval";
import { stablePatchId } from "./patch-id";
import { assertNotMergeGateForRequestChanges } from "./request-changes-orchestration";

const DEFAULT_DIR = path.join(
  rickRepoRoot(),
  ".hermes",
  "development",
  "discord-human-gates",
);

/** Trusted gate roots — Windows Hermes runtime first when present (handler authority). */
export function listGateStoreDirs(): string[] {
  const dirs: string[] = [];
  if (process.env.RICK_DISCORD_HUMAN_GATE_DIR) {
    dirs.push(path.resolve(process.env.RICK_DISCORD_HUMAN_GATE_DIR));
    // Tests / single-store runs: do not scan Hermes + repo leftovers.
    if (process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE === "1") {
      return dirs;
    }
  }
  const hermes =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (hermes) {
    dirs.push(path.join(hermes, "rick-discord-human-gates"));
  } else {
    // Command Center writes here. Without HERMES_HOME the repo snapshot stays PENDING.
    const wslGates =
      process.env.RICK_HERMES_GATES_FALLBACK ||
      "/mnt/c/Users/falle/AppData/Local/hermes/rick-discord-human-gates";
    if (existsSync(wslGates)) dirs.push(wslGates);
  }
  dirs.push(DEFAULT_DIR);
  dirs.push(
    path.join(rickRepoRoot(), ".hermes", "development", "slice-b-live-e2e-gates"),
  );
  return [...new Set(dirs)];
}

function storeDir(): string {
  return listGateStoreDirs()[0];
}

function gatePath(gateId: string): string {
  return path.join(storeDir(), `${gateId}.json`);
}

async function findGateFile(gateId: string): Promise<string | null> {
  for (const dir of listGateStoreDirs()) {
    const p = path.join(dir, `${gateId}.json`);
    try {
      await fs.access(p);
      return p;
    } catch {
      /* continue */
    }
  }
  return null;
}

function newGateId(): string {
  return `dhg_${randomBytes(8).toString("hex")}`;
}

function normSha(s: string | null | undefined): string {
  return (s || "").trim().toLowerCase();
}

export type CreatePrMergeGateInput = {
  run_id: string;
  requested_action?: string;
  scope: string;
  roadmap_item?: string | null;
  stage_id?: string | null;
  task_id?: string | null;
  pr_number: number;
  branch: string;
  bound_head: string;
  bound_diff_sha256: string;
  /** Pinned PR base ref (default main). */
  bound_base_ref?: string;
  /** Pinned PR base SHA — REQUIRED for live merge gates (40 hex). */
  bound_base_sha: string;
  supervisor_review_id: string;
  supervisor_verdict: "APPROVE";
  raw_external_verdict?: string | null;
  expires_at?: string | null;
  channelBinding?: HumanGateChannelBinding;
  gate_type?: HumanGateType;
  /** `git patch-id --stable` of base..head. Computed from repoDir when absent. */
  bound_patch_id?: string | null;
  /** Repo holding base and head objects, for the patch-id (default cwd). */
  repoDir?: string;
  /** The plain-English card and its colour. The colour is never lower than the deterministic floor. */
  plain_summary?: import("./plain-card").PlainCard | null;
  risk_color?: "GREEN" | "AMBER" | "RED" | null;
  changed_files?: string[] | null;
  /** The Supervisor's real answer when it was not APPROVE but the Inspector's grade decided (2026-12-22). */
  supervisor_outcome?: string | null;
};

export async function createDurableHumanGate(
  input: CreatePrMergeGateInput,
): Promise<DiscordHumanGate> {
  const binding = input.channelBinding ?? unresolvedApprovalsChannelBinding();
  const head = normSha(input.bound_head);
  const diff = normSha(input.bound_diff_sha256);
  const baseSha = normSha(input.bound_base_sha);
  const baseRef = (input.bound_base_ref || "main").trim();
  const action = input.requested_action || ALLOWED_GATED_ACTION_MERGE;

  if (action !== ALLOWED_GATED_ACTION_MERGE) {
    throw new Error("GATE_ACTION_NOT_ALLOWED");
  }
  if (!/^[0-9a-f]{40}$/.test(head)) throw new Error("GATE_BOUND_HEAD_INVALID");
  if (!/^[0-9a-f]{64}$/.test(diff)) {
    throw new Error("GATE_BOUND_DIFF_SHA256_INVALID");
  }
  if (!/^[0-9a-f]{40}$/.test(baseSha)) {
    throw new Error("GATE_BOUND_BASE_SHA_INVALID");
  }
  if (input.supervisor_verdict !== "APPROVE") {
    throw new Error("GATE_REQUIRES_SUPERVISOR_APPROVE");
  }
  // REQUEST_CHANGES must never create a merge gate (wired validator)
  const raw = input.raw_external_verdict ?? "APPROVE";
  assertNotMergeGateForRequestChanges(raw);
  const normalized = normalizeSupervisorVerdict(raw);
  if (normalized !== "APPROVE") {
    throw new Error("GATE_REQUIRES_SUPERVISOR_APPROVE");
  }

  const isTestOnly =
    /TEST_ONLY/i.test(input.scope) ||
    input.scope === "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE";

  const gate: DiscordHumanGate = {
    schemaVersion: 1,
    kind: DISCORD_HUMAN_GATE_SCHEMA,
    gate_id: newGateId(),
    gate_type: input.gate_type ?? "PR_MERGE",
    roadmap_item: input.roadmap_item ?? null,
    stage_id: input.stage_id ?? null,
    task_id: input.task_id ?? null,
    run_id: input.run_id,
    requested_action: action,
    scope: input.scope,
    pr_number: input.pr_number,
    branch: input.branch,
    bound_head: head,
    bound_diff_sha256: diff,
    bound_base_ref: baseRef,
    bound_base_sha: baseSha,
    supervisor_review_id: input.supervisor_review_id,
    supervisor_verdict: "APPROVE",
    raw_external_verdict: raw,
    normalized_internal_verdict: "APPROVE",
    created_at: new Date().toISOString(),
    expires_at: input.expires_at ?? null,
    plain_summary: input.plain_summary ?? null,
    risk_color: input.plain_summary?.risk ?? input.risk_color ?? null,
    changed_files: input.changed_files ? input.changed_files.slice(0, 60) : null,
    supervisor_outcome: input.supervisor_outcome ?? null,
    status: "PENDING",
    approved_by: null,
    approved_at: null,
    denied_at: null,
    stale_at: null,
    stale_reason: null,
    consumed_at: null,
    execution_receipt_id: null,
    discord_message_id: null,
    human_gate_channel_id: binding.human_gate_channel_id,
    human_gate_channel_name: HUMAN_GATE_CHANNEL_NAME,
    human_gate_channel_verified: binding.human_gate_channel_verified,
    // TEST_ONLY gates must carry explicit wall fields — never omit (fail-open).
    ...(isTestOnly
      ? {
          non_production: true as const,
          merge_forbidden: true as const,
          authorizes_real_actions: false as const,
        }
      : {}),
    walls: {
      businessOperationsGate: "CLOSED",
      liveAuthorityDecisionD: "NOT_AUTHORIZED",
      authorityExpansion: "NO",
      autoUpdate: "NO",
      hourlyUnattendedPolling: "OFF",
    },
  };

  // One re-approval gate per change: reuse a PENDING gate already bound to this head.
  const existing = await findPendingGate(storeDir(), input.pr_number, head, diff);
  if (existing) return existing;

  const patchRepo = input.repoDir || process.cwd();
  gate.bound_patch_id = input.bound_patch_id || stablePatchId(patchRepo, baseSha, head);
  const previous = selectCarrySource(await readCarryCandidates(storeDir()), input.pr_number);
  const previousPatchId =
    previous && !previous.bound_patch_id && previous.bound_base_sha && previous.bound_head
      ? stablePatchId(patchRepo, previous.bound_base_sha, previous.bound_head)
      : null;
  const carried = carryApprovalAfterBaseMove({
    previous,
    nextDiffSha256: diff,
    nextBaseSha: baseSha,
    nextPatchId: gate.bound_patch_id,
    previousPatchId,
    nextRisk: gate.risk_color,
  });
  if (carried.carry) {
    gate.status = "APPROVED";
    gate.approved_by = carried.approved_by;
    gate.approval_carried_from = carried.approval_carried_from;
    gate.approved_at = new Date().toISOString();
    console.log(
      `CARRY_APPROVAL approved_by=michael approval_carried_from=${carried.approval_carried_from} successor=${gate.gate_id} pr=${input.pr_number} patch_id=${gate.bound_patch_id || "none"}`,
    );
  } else if (previous && (carried.reason === "PATCH_ID_CHANGED" || carried.reason === "RISK_RAISED")) {
    console.log(
      `CARRY_APPROVAL=NO reason=${carried.reason} previous=${previous.gate_id} successor=${gate.gate_id} pr=${input.pr_number}`,
    );
  }

  await fs.mkdir(storeDir(), { recursive: true });
  await writeAtomicJson(gatePath(gate.gate_id), gate);
  return gate;
}

async function findPendingGate(
  dir: string,
  prNumber: number,
  head: string,
  diff: string,
): Promise<DiscordHumanGate | null> {
  for (const row of (await readCarryCandidates(dir)) as unknown as DiscordHumanGate[]) {
    if (
      row.kind === DISCORD_HUMAN_GATE_SCHEMA &&
      row.status === "PENDING" &&
      row.pr_number === prNumber &&
      (row.bound_head || "").toLowerCase() === head &&
      (row.bound_diff_sha256 || "").toLowerCase() === diff
    ) {
      return row;
    }
  }
  return null;
}

async function readCarryCandidates(dir: string): Promise<CarryGate[]> {
  let names: string[] = [];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const rows: CarryGate[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    try {
      const raw = await fs.readFile(path.join(dir, name), "utf8");
      const gate = JSON.parse(raw.replace(/^\uFEFF/, "")) as CarryGate;
      if (gate.gate_id) rows.push(gate);
    } catch {
      /* skip unreadable gate files */
    }
  }
  return rows;
}

export async function loadHumanGate(
  gateId: string,
): Promise<DiscordHumanGate | null> {
  const found = await findGateFile(gateId);
  if (!found) return null;
  try {
    const raw = await fs.readFile(found, "utf8");
    const g = JSON.parse(raw.replace(/^\uFEFF/, "")) as DiscordHumanGate;
    if (g.kind !== DISCORD_HUMAN_GATE_SCHEMA) return null;
    return g;
  } catch {
    return null;
  }
}

/**
 * Persist gate to every store directory that already holds this gate_id, plus
 * the primary store. Terminal status (CONSUMED/STALE/DENIED/CANCELLED) must
 * reach the Windows Hermes runtime store when present — otherwise sync leaves
 * stale PENDING/APPROVED copies that fake WAITING_HUMAN.
 * Does NOT create new copies in dirs that never had the gate (bulk copy stays
 * disabled; materialize remains pre-dispatch only).
 */
async function saveGate(gate: DiscordHumanGate): Promise<void> {
  const written = new Set<string>();
  for (const dir of listGateStoreDirs()) {
    const p = path.join(dir, `${gate.gate_id}.json`);
    try {
      await fs.access(p);
    } catch {
      continue;
    }
    await fs.mkdir(dir, { recursive: true });
    await writeAtomicJson(p, gate);
    written.add(path.resolve(p));
  }
  const primary = gatePath(gate.gate_id);
  if (!written.has(path.resolve(primary))) {
    await fs.mkdir(path.dirname(primary), { recursive: true });
    await writeAtomicJson(primary, gate);
  }
}

export async function attachDiscordMessageId(
  gateId: string,
  messageId: string,
): Promise<DiscordHumanGate> {
  const g = await loadHumanGate(gateId);
  if (!g) throw new Error("GATE_NOT_FOUND");
  if (g.status !== "PENDING") throw new Error("GATE_NOT_PENDING");
  g.discord_message_id = messageId;
  await saveGate(g);
  return g;
}

export async function applyDiscordDecision(
  gateId: string,
  decision: "APPROVE" | "DENY",
  approvedBy: string,
): Promise<DiscordHumanGate> {
  const g = await loadHumanGate(gateId);
  if (!g) throw new Error("GATE_NOT_FOUND");
  if (g.status === "CONSUMED") throw new Error("GATE_ALREADY_CONSUMED");
  if (g.status === "STALE") throw new Error("GATE_STALE");
  if (g.status === "CANCELLED") throw new Error("GATE_CANCELLED");
  if (g.status === "DENIED") throw new Error("GATE_DENIED");

  if (decision === "DENY") {
    if (g.status !== "PENDING" && g.status !== "APPROVED") {
      throw new Error(`GATE_STATUS_${g.status}`);
    }
    g.status = "DENIED";
    g.denied_at = new Date().toISOString();
    g.approved_by = approvedBy;
    g.approved_at = null;
    await saveGate(g);
    return g;
  }

  // APPROVE only from PENDING
  if (g.status !== "PENDING") {
    if (g.status === "APPROVED") return g; // idempotent
    throw new Error(`GATE_STATUS_${g.status}`);
  }
  if (g.expires_at && g.expires_at < new Date().toISOString()) {
    g.status = "STALE";
    g.stale_at = new Date().toISOString();
    g.stale_reason = "GATE_EXPIRED";
    await saveGate(g);
    throw new Error("GATE_EXPIRED");
  }
  g.status = "APPROVED";
  g.approved_by = approvedBy;
  g.approved_at = new Date().toISOString();
  await saveGate(g);
  // Wake is notification only — durable gate remains authority.
  try {
    const { enqueueControllerWake } = await import("./wake-inbox");
    await enqueueControllerWake({
      wake_reason: "HUMAN_GATE_APPROVED",
      gate_id: g.gate_id,
      task_id: g.task_id,
      source: "apply_discord_decision",
    });
  } catch {
    /* wake enqueue must not roll back durable APPROVED */
  }
  return g;
}

/** DETAILS never authorizes. */
export async function applyDetailsInteraction(
  gateId: string,
): Promise<{ ok: true; authorized: false; gate: DiscordHumanGate }> {
  const g = await loadHumanGate(gateId);
  if (!g) throw new Error("GATE_NOT_FOUND");
  return { ok: true, authorized: false, gate: g };
}

export function revalidateExactGate(
  gate: DiscordHumanGate,
  current: ExactRevalidateInput,
): RevalidateResult {
  if (gate.status === "DENIED") {
    return { ok: false, reason: "GATE_DENIED", markStale: false };
  }
  if (gate.status === "CONSUMED") {
    return { ok: false, reason: "APPROVAL_USED", markStale: false };
  }
  if (gate.status === "STALE" || gate.status === "CANCELLED") {
    return { ok: false, reason: `GATE_${gate.status}`, markStale: false };
  }
  if (gate.status === "PENDING") {
    return { ok: false, reason: "APPROVAL_STATUS_PENDING", markStale: false };
  }
  if (gate.status !== "APPROVED") {
    return { ok: false, reason: "APPROVAL_STATUS_NOT_APPROVED", markStale: false };
  }
  if (gate.expires_at && gate.expires_at < new Date().toISOString()) {
    return { ok: false, reason: "GATE_EXPIRED", markStale: true };
  }
  if (current.branchChangedAfterApproval) {
    return { ok: false, reason: "BRANCH_CHANGED_AFTER_APPROVAL", markStale: true };
  }
  if (!current.requiredTestsPass) {
    return { ok: false, reason: "REQUIRED_TESTS_NOT_PASS", markStale: true };
  }
  const verdict = normalizeSupervisorVerdict(current.supervisorVerdict);
  if (verdict !== "APPROVE") {
    return { ok: false, reason: "SUPERVISOR_VERDICT_NOT_APPROVE", markStale: true };
  }
  if (
    gate.pr_number != null &&
    current.currentPr != null &&
    gate.pr_number !== current.currentPr
  ) {
    return { ok: false, reason: "CURRENT_PR_MISMATCH", markStale: true };
  }
  if (normSha(current.currentRemoteHead) !== normSha(gate.bound_head)) {
    return { ok: false, reason: "CURRENT_REMOTE_HEAD_MISMATCH", markStale: true };
  }
  if (normSha(current.currentDiffSha256) !== normSha(gate.bound_diff_sha256)) {
    return { ok: false, reason: "CURRENT_DIFF_SHA256_MISMATCH", markStale: true };
  }
  if (normSha(current.supervisorApprovedHead) !== normSha(gate.bound_head)) {
    return {
      ok: false,
      reason: "SUPERVISOR_APPROVED_HEAD_MISMATCH",
      markStale: true,
    };
  }
  if (
    normSha(current.supervisorApprovedDiffSha256) !==
    normSha(gate.bound_diff_sha256)
  ) {
    return {
      ok: false,
      reason: "SUPERVISOR_APPROVED_DIFF_SHA256_MISMATCH",
      markStale: true,
    };
  }
  if (
    current.scope != null &&
    String(current.scope) !== String(gate.scope)
  ) {
    return { ok: false, reason: "SCOPE_CHANGED", markStale: true };
  }
  // Class 1/2: authoritative PR base REQUIRED before merge — fail closed when missing.
  // Caller omission must NEVER skip the check (no soft-open when both empty).
  const pinnedBase = (current.pinnedPrBaseRef || "").trim();
  const liveBase = (current.currentPrBaseRef || "").trim();
  if (!pinnedBase || !liveBase) {
    return { ok: false, reason: "PR_BASE_REF_REQUIRED", markStale: true };
  }
  if (pinnedBase !== "main" || liveBase !== "main") {
    return { ok: false, reason: "PR_BASE_REF_NOT_MAIN", markStale: true };
  }
  // Residual-12: base SHA must match when present on gate / current
  const gateBaseSha = normSha(gate.bound_base_sha);
  const pinnedBaseSha = normSha(current.pinnedPrBaseSha);
  const liveBaseSha = normSha(current.currentPrBaseSha);
  if (gateBaseSha) {
    if (!pinnedBaseSha || !liveBaseSha) {
      return { ok: false, reason: "PR_BASE_SHA_REQUIRED", markStale: true };
    }
    if (pinnedBaseSha !== gateBaseSha || liveBaseSha !== gateBaseSha) {
      return { ok: false, reason: "PR_BASE_SHA_MISMATCH", markStale: true };
    }
  }
  return { ok: true, gate };
}

export async function markGateStale(
  gateId: string,
  reason: string,
): Promise<DiscordHumanGate> {
  const g = await loadHumanGate(gateId);
  if (!g) throw new Error("GATE_NOT_FOUND");
  if (g.status === "CONSUMED") throw new Error("GATE_ALREADY_CONSUMED");
  g.status = "STALE";
  g.stale_at = new Date().toISOString();
  g.stale_reason = reason;
  await saveGate(g);
  return g;
}

/**
 * Offline recovery scan: APPROVED gates that were never consumed and have no
 * wake-consumer yet (or lost their wake event). Used by startup reconcile.
 * Does NOT remint. Does NOT change gate status.
 */
export async function listApprovedUnconsumedGates(): Promise<
  Array<{ gate: DiscordHumanGate; path: string; sourceDir: string }>
> {
  const out: Array<{ gate: DiscordHumanGate; path: string; sourceDir: string }> =
    [];
  const seen = new Set<string>();
  for (const dir of listGateStoreDirs()) {
    let names: string[] = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.startsWith("dhg_") || !name.endsWith(".json")) continue;
      const p = path.join(dir, name);
      try {
        const raw = await fs.readFile(p, "utf8");
        const g = JSON.parse(raw) as DiscordHumanGate;
        if (!g?.gate_id || seen.has(g.gate_id)) continue;
        if (g.status !== "APPROVED") continue;
        if (g.consumed_at || g.execution_receipt_id) continue;
        seen.add(g.gate_id);
        out.push({ gate: g, path: p, sourceDir: dir });
      } catch {
        /* skip malformed */
      }
    }
  }
  return out;
}

export type ConsumeResult =
  | { ok: true; gate: DiscordHumanGate; execution_receipt_id: string }
  | { ok: false; reason: string; gate?: DiscordHumanGate };

export async function consumeHumanGateOnce(
  gateId: string,
  current: ExactRevalidateInput,
): Promise<ConsumeResult> {
  const g = await loadHumanGate(gateId);
  if (!g) return { ok: false, reason: "GATE_NOT_FOUND" };
  const check = revalidateExactGate(g, current);
  if (!check.ok) {
    if (check.markStale) {
      const stale = await markGateStale(gateId, check.reason);
      return { ok: false, reason: check.reason, gate: stale };
    }
    return { ok: false, reason: check.reason, gate: g };
  }
  const fresh = await loadHumanGate(gateId);
  if (!fresh || fresh.status !== "APPROVED") {
    return { ok: false, reason: "APPROVAL_STATUS_NOT_APPROVED", gate: fresh ?? g };
  }
  if (fresh.consumed_at || fresh.execution_receipt_id) {
    return { ok: false, reason: "APPROVAL_USED", gate: fresh };
  }
  const receiptId = `exr_${createHash("sha256")
    .update(
      `${fresh.gate_id}|${fresh.bound_head}|${fresh.bound_diff_sha256}|consume`,
    )
    .digest("hex")
    .slice(0, 24)}`;
  fresh.status = "CONSUMED";
  fresh.consumed_at = new Date().toISOString();
  fresh.execution_receipt_id = receiptId;
  await saveGate(fresh);
  return { ok: true, gate: fresh, execution_receipt_id: receiptId };
}
