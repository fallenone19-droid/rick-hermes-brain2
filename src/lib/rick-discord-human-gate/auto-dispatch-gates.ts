/**
 * Rick auto-dispatch planner (dispatch only — never merge / never approve).
 *
 * When a PENDING PR_MERGE gate is published into the runtime store, select it
 * once for live-dispatch to #ricks-approvals after verifying:
 *   - gate SHA256 (caller supplies bytes hash)
 *   - PR / BASE / HEAD / COMPLETE bind shape
 *   - Supervisor review id + APPROVE verdict
 *   - channel 1555002829209600060
 *   - Discord identity ACTIVE_VERIFIED_CURRENT
 *
 * STALE / verify-fail → no post (report reason). Idempotent via receipt ledger.
 */
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { listGateStoreDirs } from "./gate-store";
import { VERIFIED_RICKS_APPROVALS_CHANNEL_ID } from "./verified-channel";
import type { DiscordHumanGate } from "./types";
import {
  enqueueQuietHoursGate,
  mayPostGateNow,
  planSameKindDispatch,
  policyKindFromRequestedAction,
  saveHumanGateBatch,
  type SameKindDispatchPlan,
} from "@/lib/rick-human-gate-policy";
import { rickRepoRoot } from "../rick-repo-root";

export const AUTO_DISPATCH_RECEIPT_SCHEMA =
  "rick_gate_auto_dispatch_receipt_v1" as const;

export type AutoDispatchDecision =
  | {
      ok: true;
      action: "DISPATCH";
      gate_id: string;
      gate: DiscordHumanGate;
      gate_sha256: string;
      reason: "READY";
    }
  | {
      ok: true;
      action: "DISPATCH_BATCH";
      batch_id: string;
      gate_ids: string[];
      gates: DiscordHumanGate[];
      policy_kind: string;
      reason: "SAME_KIND_BATCH";
    }
  | {
      ok: false;
      action: "SKIP" | "REPORT" | "QUEUE_QUIET_HOURS";
      gate_id: string | null;
      reason: string;
      detail?: string;
      queued_gate_ids?: string[];
    };

function receiptDir(): string {
  if (process.env.RICK_GATE_AUTO_DISPATCH_DIR) {
    return path.resolve(process.env.RICK_GATE_AUTO_DISPATCH_DIR);
  }
  const hermes =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (hermes) return path.join(hermes, "rick-gate-auto-dispatch");
  return path.join(rickRepoRoot(), ".hermes", "development", "gate-auto-dispatch");
}

export async function hasAutoDispatchReceipt(gateId: string): Promise<boolean> {
  try {
    await fs.access(path.join(receiptDir(), `${gateId}.json`));
    return true;
  } catch {
    return false;
  }
}

export async function writeAutoDispatchReceipt(opts: {
  gate_id: string;
  gate_sha256: string;
  discord_message_id: string | null;
  outcome: "POSTED" | "SKIPPED" | "FAILED";
  reason: string;
}): Promise<string> {
  const dir = receiptDir();
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${opts.gate_id}.json`);
  const body = {
    schemaVersion: 1,
    kind: AUTO_DISPATCH_RECEIPT_SCHEMA,
    ...opts,
    posted_at: new Date().toISOString(),
    walls: {
      mergeAuthorized: "NO" as const,
      approveAuthorized: "NO" as const,
      dispatchOnly: "YES" as const,
      hourlyUnattendedPolling: "OFF" as const,
    },
  };
  await writeAtomicJson(file, body);
  return file;
}

export const AUTO_DISPATCH_CC_REPORT_SCHEMA =
  "rick_gate_auto_dispatch_cc_report_v1" as const;

function controlCenterReportDir(): string {
  if (process.env.RICK_GATE_AUTO_DISPATCH_CC_DIR) {
    return path.resolve(process.env.RICK_GATE_AUTO_DISPATCH_CC_DIR);
  }
  const hermes =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (hermes) return path.join(hermes, "rick-gate-auto-dispatch-reports");
  return path.join(
    rickRepoRoot(),
    ".hermes",
    "development",
    "gate-auto-dispatch-reports",
  );
}

/** Durable Control Center report when dispatch is blocked / verify fails (no Discord post). */
export async function writeAutoDispatchControlCenterReport(opts: {
  gate_id: string | null;
  reason: string;
  detail?: string;
  outcome: "BLOCKED" | "SKIPPED" | "FAILED" | "STALE";
  planner_exit_code?: number | null;
  planner_stderr?: string | null;
  planner_stdout?: string | null;
  wake_worktree?: string | null;
}): Promise<string> {
  const dir = controlCenterReportDir();
  await fs.mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const id = opts.gate_id || "no_gate";
  const file = path.join(dir, `adg_report_${id}_${stamp}.json`);
  const latest = path.join(dir, "LATEST_REPORT.json");
  const body = {
    schemaVersion: 1,
    kind: AUTO_DISPATCH_CC_REPORT_SCHEMA,
    gate_id: opts.gate_id,
    reason: opts.reason,
    detail: opts.detail || null,
    outcome: opts.outcome,
    planner_exit_code:
      opts.planner_exit_code === undefined ? null : opts.planner_exit_code,
    planner_stderr: (opts.planner_stderr || "").slice(0, 4000) || null,
    planner_stdout: (opts.planner_stdout || "").slice(0, 2000) || null,
    wake_worktree: opts.wake_worktree || null,
    reported_at: new Date().toISOString(),
    discord_posted: "NO" as const,
    walls: {
      mergeAuthorized: "NO" as const,
      approveAuthorized: "NO" as const,
      dispatchOnly: "YES" as const,
      hourlyUnattendedPolling: "OFF" as const,
    },
  };
  await writeAtomicJson(file, body);
  await writeAtomicJson(latest, body);
  return file;
}

export type DiscordIdentitySnapshot = {
  activationState: string;
  verifiedCommit?: string | null;
};

export const DISCORD_RICK_IDENTITY_FILENAME = "DISCORD_RICK_IDENTITY.json";

/** Strip UTF-8 BOM (PowerShell Set-Content -Encoding UTF8 writes U+FEFF). */
export function stripUtf8Bom(raw: string): string {
  return raw.replace(/^\uFEFF/, "");
}

/**
 * Convert a Windows Hermes path to a WSL path when running under Linux/WSL.
 * Examples:
 *   C:\Users\falle\AppData\Local\hermes → /mnt/c/Users/falle/AppData/Local/hermes
 *   /mnt/c/Users/.../hermes → unchanged
 */
export function resolveHermesHomeForWsl(hermesHome: string): string {
  const h = String(hermesHome || "").trim().replace(/\/+$/, "");
  if (!h) return "";
  // Already a POSIX / WSL path.
  if (h.startsWith("/")) return h;
  // Windows drive path (forward or back slash).
  const m = h.match(/^([A-Za-z]):[\\/](.*)$/);
  if (m) {
    const rest = m[2].replace(/\\/g, "/");
    return `/mnt/${m[1].toLowerCase()}/${rest}`;
  }
  return h.replace(/\\/g, "/");
}

/**
 * Candidate absolute paths for DISCORD_RICK_IDENTITY.json from Hermes/WSL env.
 * Order: HERMES_HOME (normalized) → LOCALAPPDATA/hermes → HERMES_HOME as-is.
 */
export function listDiscordIdentityCandidatePaths(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const out: string[] = [];
  const push = (p: string) => {
    const n = p.trim();
    if (n && !out.includes(n)) out.push(n);
  };
  const hermesRaw = String(env.HERMES_HOME || "").trim();
  if (hermesRaw) {
    const hermes = resolveHermesHomeForWsl(hermesRaw);
    push(path.join(hermes, DISCORD_RICK_IDENTITY_FILENAME));
    // Also try raw (in case already correct on Windows Node).
    push(path.join(hermesRaw.replace(/\\/g, "/"), DISCORD_RICK_IDENTITY_FILENAME));
  }
  const local = String(env.LOCALAPPDATA || "").trim();
  if (local) {
    const localNorm = resolveHermesHomeForWsl(local);
    push(path.join(localNorm, "hermes", DISCORD_RICK_IDENTITY_FILENAME));
  }
  return out;
}

/**
 * Load Discord Rick identity for auto-dispatch.
 * Strips UTF-8 BOM; tries WSL-normalized Hermes paths.
 * Returns null when missing / unreadable / malformed (fail closed).
 */
export function loadDiscordIdentityForAutoDispatch(opts?: {
  env?: NodeJS.ProcessEnv;
  /** Explicit path override (tests). */
  identityPath?: string;
}): {
  identity: DiscordIdentitySnapshot | null;
  path: string | null;
  reason: string;
} {
  const env = opts?.env || process.env;
  const candidates = opts?.identityPath
    ? [opts.identityPath]
    : listDiscordIdentityCandidatePaths(env);
  if (candidates.length === 0) {
    return {
      identity: null,
      path: null,
      reason: "HERMES_HOME_UNSET",
    };
  }
  for (const p of candidates) {
    try {
      if (!fsSync.existsSync(p)) continue;
      const raw = stripUtf8Bom(fsSync.readFileSync(p, "utf8"));
      const j = JSON.parse(raw) as DiscordIdentitySnapshot;
      if (!j || typeof j.activationState !== "string") {
        return {
          identity: null,
          path: p,
          reason: "IDENTITY_ACTIVATION_STATE_MISSING",
        };
      }
      return { identity: j, path: p, reason: "LOADED" };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Keep trying other candidates; last parse error is less useful than missing.
      if (/JSON|Unexpected token|BOM/i.test(msg)) {
        return {
          identity: null,
          path: p,
          reason: `IDENTITY_JSON_PARSE_FAILED:${msg.slice(0, 120)}`,
        };
      }
    }
  }
  return {
    identity: null,
    path: candidates[0] || null,
    reason: "DISCORD_RICK_IDENTITY_MISSING",
  };
}

export function assertIdentityCurrentForDispatch(
  identity: DiscordIdentitySnapshot | null,
): { ok: true } | { ok: false; reason: string } {
  if (!identity) {
    return { ok: false, reason: "DISCORD_RICK_IDENTITY_MISSING" };
  }
  if (identity.activationState !== "ACTIVE_VERIFIED_CURRENT") {
    return {
      ok: false,
      reason: `DISCORD_RICK_IDENTITY_NOT_CURRENT:${identity.activationState}`,
    };
  }
  return { ok: true };
}

/**
 * Reasons that mean "not a dispatch candidate" — ignore and treat as nothing
 * pending (PASS_NOTHING_PENDING). Do not surface as AUTO_DISPATCH=SKIP reason=.
 */
export function isIgnorableAutoDispatchSkip(reason: string): boolean {
  return (
    reason === "GATE_STATUS_APPROVED" ||
    reason === "GATE_STATUS_CONSUMED" ||
    reason === "GATE_STATUS_DENIED" ||
    reason === "GATE_STATUS_STALE" ||
    reason === "NOT_MERGE_ACTION" ||
    reason === "NOT_PR_MERGE_GATE" ||
    reason === "ALREADY_HAS_DISCORD_MESSAGE_ID" ||
    reason.startsWith("GATE_SUPERSEDED_")
  );
}

/** Batch Discord dispatch stays disabled until currency + ref-delete are proven. */
export const BATCH_DISPATCH_ENABLED =
  process.env.RICK_GATE_BATCH_DISPATCH_ENABLED === "1";

export function verifyPendingGateForAutoDispatch(opts: {
  gate: DiscordHumanGate;
  gateSha256: string;
  expectSha256?: string | null;
}): { ok: true } | { ok: false; reason: string; detail?: string } {
  const g = opts.gate;
  if (g.status === "STALE" || g.status === "DENIED" || g.status === "CONSUMED") {
    return { ok: false, reason: `GATE_STATUS_${g.status}` };
  }
  if (g.status !== "PENDING") {
    return { ok: false, reason: `GATE_STATUS_${g.status}` };
  }
  if (g.gate_type !== "PR_MERGE") {
    return { ok: false, reason: "NOT_PR_MERGE_GATE" };
  }
  if (g.requested_action !== "MERGE_APPROVED_PR") {
    return { ok: false, reason: "NOT_MERGE_ACTION" };
  }
  if (g.human_gate_channel_id !== VERIFIED_RICKS_APPROVALS_CHANNEL_ID) {
    return {
      ok: false,
      reason: "CHANNEL_MISMATCH",
      detail: String(g.human_gate_channel_id),
    };
  }
  if (!g.human_gate_channel_verified) {
    return { ok: false, reason: "CHANNEL_NOT_VERIFIED" };
  }
  if ((g.supervisor_verdict || "").toUpperCase() !== "APPROVE") {
    return { ok: false, reason: "SUPERVISOR_NOT_APPROVE" };
  }
  if (!g.supervisor_review_id || !/^sup_/i.test(g.supervisor_review_id)) {
    return { ok: false, reason: "SUPERVISOR_REVIEW_ID_MISSING" };
  }
  if (!g.bound_head || !/^[0-9a-f]{40}$/.test(g.bound_head)) {
    return { ok: false, reason: "BOUND_HEAD_INVALID" };
  }
  if (!g.bound_diff_sha256 || !/^[0-9a-f]{64}$/.test(g.bound_diff_sha256)) {
    return { ok: false, reason: "COMPLETE_INVALID" };
  }
  if ((g.bound_base_ref || "") !== "main") {
    return { ok: false, reason: "PR_BASE_REF_NOT_MAIN" };
  }
  if (!g.bound_base_sha || !/^[0-9a-f]{40}$/.test(g.bound_base_sha)) {
    return { ok: false, reason: "PR_BASE_SHA_INVALID" };
  }
  if (g.pr_number == null || g.pr_number <= 0) {
    return { ok: false, reason: "PR_NUMBER_REQUIRED" };
  }
  if (g.discord_message_id) {
    return { ok: false, reason: "ALREADY_HAS_DISCORD_MESSAGE_ID" };
  }
  if (
    opts.expectSha256 &&
    opts.expectSha256.toLowerCase() !== opts.gateSha256.toLowerCase()
  ) {
    return {
      ok: false,
      reason: "GATE_SHA256_MISMATCH",
      detail: `${opts.expectSha256}!=${opts.gateSha256}`,
    };
  }
  return { ok: true };
}

async function loadAutoDispatchCandidates(): Promise<
  Array<{ gate: DiscordHumanGate; sha: string; mtime: number }>
> {
  const dirs = listGateStoreDirs();
  const byId = new Map<
    string,
    { gate: DiscordHumanGate; sha: string; mtime: number }
  >();

  for (const dir of dirs) {
    let names: string[] = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!/^dhg_[a-f0-9]+\.json$/i.test(name)) continue;
      const full = path.join(dir, name);
      let raw: Buffer;
      try {
        raw = await fs.readFile(full);
      } catch {
        continue;
      }
      const sha = createHash("sha256").update(raw).digest("hex");
      let gate: DiscordHumanGate;
      try {
        gate = JSON.parse(
          raw.toString("utf8").replace(/^\uFEFF/, ""),
        ) as DiscordHumanGate;
      } catch {
        continue;
      }
      if (!gate?.gate_id || gate.kind !== "discord_human_gate_v1") continue;
      const st = await fs.stat(full);
      const prev = byId.get(gate.gate_id);
      // Dedupe across Hermes + repo store dirs — keep newest mtime.
      if (!prev || st.mtimeMs >= prev.mtime) {
        byId.set(gate.gate_id, { gate, sha, mtime: st.mtimeMs });
      }
    }
  }

  const candidates = [...byId.values()];
  candidates.sort((a, b) => a.mtime - b.mtime);
  return candidates;
}

export async function selectNextGateForAutoDispatch(opts: {
  identity: DiscordIdentitySnapshot | null;
  /** Optional expected sha map gate_id → sha256 */
  expectShaByGateId?: Record<string, string>;
  /** Injected clock for quiet-hours tests. */
  now?: Date;
  /** Repo for currency (origin/main + PR tip). Default cwd. */
  repoDir?: string;
  /** Inject currency assessor for tests. */
  assessCurrency?: (gate: DiscordHumanGate) => {
    ok: boolean;
    supersede?: boolean;
    reason?: string;
    detail?: string;
  };
}): Promise<AutoDispatchDecision> {
  const idCheck = assertIdentityCurrentForDispatch(opts.identity);
  if (!idCheck.ok) {
    await writeAutoDispatchControlCenterReport({
      gate_id: null,
      reason: idCheck.reason,
      detail: "No gate posts while identity is not CURRENT",
      outcome: "BLOCKED",
    });
    return {
      ok: false,
      action: "REPORT",
      gate_id: null,
      reason: idCheck.reason,
      detail: "No gate posts while identity is not CURRENT",
    };
  }

  const { assessPrMergeGateCurrency } = await import("./gate-currency");
  const { markGateSupersededOnDisk, deleteRickGatesRef } = await import(
    "./gate-ref-transport"
  );
  const repoDir = opts.repoDir || rickRepoRoot();

  const candidates = await loadAutoDispatchCandidates();
  const shaById = new Map(candidates.map((c) => [c.gate.gate_id, c.sha]));
  const verifiedReady: DiscordHumanGate[] = [];
  let lastReport: AutoDispatchDecision | null = null;

  for (const c of candidates) {
    if (await hasAutoDispatchReceipt(c.gate.gate_id)) {
      continue;
    }
    const expect = opts.expectShaByGateId?.[c.gate.gate_id] || null;
    const v = verifyPendingGateForAutoDispatch({
      gate: c.gate,
      gateSha256: c.sha,
      expectSha256: expect,
    });
    if (!v.ok) {
      if (isIgnorableAutoDispatchSkip(v.reason)) {
        await writeAutoDispatchReceipt({
          gate_id: c.gate.gate_id,
          gate_sha256: c.sha,
          discord_message_id: null,
          outcome: "SKIPPED",
          reason: v.reason,
        });
        continue;
      }
      if (c.gate.status === "PENDING") {
        await writeAutoDispatchReceipt({
          gate_id: c.gate.gate_id,
          gate_sha256: c.sha,
          discord_message_id: null,
          outcome: "FAILED",
          reason: v.reason,
        });
        await writeAutoDispatchControlCenterReport({
          gate_id: c.gate.gate_id,
          reason: v.reason,
          detail: v.detail,
          outcome: "FAILED",
        });
        lastReport = {
          ok: false,
          action: "REPORT",
          gate_id: c.gate.gate_id,
          reason: v.reason,
          detail: v.detail,
        };
      }
      continue;
    }

    // Currency: merged/closed PR, tip drift, or base ≠ origin/main → SUPERSEDED.
    if (c.gate.gate_type === "PR_MERGE") {
      const cur = opts.assessCurrency
        ? opts.assessCurrency(c.gate)
        : assessPrMergeGateCurrency({ gate: c.gate, repoDir });
      if (!cur.ok && cur.reconcileConsumed) {
        const { reconcileLandedGateOnDisk } = await import("./gate-ref-transport");
        const consumed = reconcileLandedGateOnDisk({
          gateId: c.gate.gate_id,
          gate: c.gate,
        });
        if (consumed) {
          const { enqueuePostApproveAutoSync } = await import(
            "./post-approve-auto-sync"
          );
          await enqueuePostApproveAutoSync({
            gate_id: consumed.gate_id,
            pr_number: consumed.pr_number,
            merge_commit: null,
            bound_head: consumed.bound_head,
            execution_receipt_id: consumed.execution_receipt_id,
          });
        }
        continue;
      }
      if (!cur.ok && cur.supersede && c.gate.status === "APPROVED") {
        continue;
      }
      if (!cur.ok && cur.supersede) {
        const reason = cur.reason || "GATE_SUPERSEDED_STALE_BIND";
        markGateSupersededOnDisk({
          gateId: c.gate.gate_id,
          reason,
          gate: c.gate,
        });
        deleteRickGatesRef({
          gateId: c.gate.gate_id,
          repoDir,
          skipPush: process.env.RICK_GATES_REF_SKIP_PUSH === "1",
        });
        await writeAutoDispatchReceipt({
          gate_id: c.gate.gate_id,
          gate_sha256: c.sha,
          discord_message_id: null,
          outcome: "SKIPPED",
          reason,
        });
        continue;
      }
      if (!cur.ok && !cur.supersede) {
        // Infra unavailable — do not dispatch on stale-unknown.
        lastReport = {
          ok: false,
          action: "REPORT",
          gate_id: c.gate.gate_id,
          reason: cur.reason || "CURRENCY_CHECK_FAILED",
          detail: ("detail" in cur ? cur.detail : undefined) as
            | string
            | undefined,
        };
        continue;
      }
    }

    verifiedReady.push(c.gate);
  }

  if (verifiedReady.length === 0) {
    if (lastReport && !isIgnorableAutoDispatchSkip(lastReport.reason)) {
      return lastReport;
    }
    return {
      ok: false,
      action: "SKIP",
      gate_id: null,
      reason: "NO_PENDING_GATE_READY",
    };
  }

  const now = opts.now || new Date();
  const postCheck = mayPostGateNow(now);
  if (!postCheck.allow) {
    const queued: string[] = [];
    for (const g of verifiedReady) {
      await enqueueQuietHoursGate({
        gate_id: g.gate_id,
        policy_kind: policyKindFromRequestedAction(
          g.requested_action,
          g.gate_type,
        ),
        now,
      });
      queued.push(g.gate_id);
    }
    await writeAutoDispatchControlCenterReport({
      gate_id: queued[0] || null,
      reason: "QUIET_HOURS_QUEUE",
      detail: `Queued ${queued.length} gate(s); post as batch at ${postCheck.quiet.nextFlushAtIso}`,
      outcome: "SKIPPED",
    });
    return {
      ok: false,
      action: "QUEUE_QUIET_HOURS",
      gate_id: queued[0] || null,
      reason: "QUIET_HOURS_QUEUE",
      detail: `Queued ${queued.length} gate(s) until ${postCheck.quiet.nextFlushAtIso}`,
      queued_gate_ids: queued,
    };
  }

  // SAFETY: batch dispatch stays off until currency + ref-delete are proven.
  // Always dispatch a single oldest ready gate (deduped).
  if (!BATCH_DISPATCH_ENABLED) {
    const gate = verifiedReady[0];
    return {
      ok: true,
      action: "DISPATCH",
      gate_id: gate.gate_id,
      gate,
      gate_sha256: shaById.get(gate.gate_id) || "",
      reason: "READY",
    };
  }

  const plan: SameKindDispatchPlan = planSameKindDispatch(verifiedReady, now);
  if (plan.action === "DISPATCH_BATCH") {
    // Deduplicate member ids before save (defense in depth).
    const uniqIds = [...new Set(plan.batch.member_gate_ids)];
    plan.batch.member_gate_ids = uniqIds;
    plan.batch.members = plan.batch.members.filter(
      (m, i, arr) => arr.findIndex((x) => x.gate_id === m.gate_id) === i,
    );
    await saveHumanGateBatch(plan.batch);
    return {
      ok: true,
      action: "DISPATCH_BATCH",
      batch_id: plan.batch.batch_id,
      gate_ids: plan.batch.member_gate_ids,
      gates: verifiedReady.filter((g) =>
        plan.batch.member_gate_ids.includes(g.gate_id),
      ),
      policy_kind: plan.policy_kind,
      reason: "SAME_KIND_BATCH",
    };
  }
  if (plan.action === "DISPATCH_SINGLE") {
    const gate = verifiedReady.find((g) => g.gate_id === plan.gate.gate_id)!;
    return {
      ok: true,
      action: "DISPATCH",
      gate_id: gate.gate_id,
      gate,
      gate_sha256: shaById.get(gate.gate_id) || "",
      reason: "READY",
    };
  }

  if (lastReport && !isIgnorableAutoDispatchSkip(lastReport.reason)) {
    return lastReport;
  }
  return {
    ok: false,
    action: "SKIP",
    gate_id: null,
    reason: "NO_PENDING_GATE_READY",
  };
}
