/**
 * Chat session-open Stage 1 auto-probe — READ-ONLY only.
 *
 * When a Rick Chat session becomes active/opened, run the existing approved
 * Stage 1 acceptance probe set once (bounded), persist trusted OBSERVED
 * facts into the server-owned OPS thread (`cc_chat_ops`), and produce genuine
 * ldiag_* audit evidence. Never writes into the ACTIVE USER conversation.
 *
 * Does NOT: Stage 2A, writes/repairs, shell, sync, pull, merge, BOG/Decision D
 * changes, authority expansion, timers, or hourly polling.
 */
import { getSchemaVersion } from "./db.js";
import { recordActivity, listActivity } from "./activity.js";
import {
  runCanonicalRepoAcceptanceProbe,
  formatCanonicalProbeReply,
} from "./local-diagnostics/chat.js";
import { readDiagnosticAuditTail } from "./local-diagnostics/audit-log.js";
import { assertTrustedDiagnosticEvidenceIds } from "./llm-provenance-guard.js";
import { insertChatMessage } from "./rick-chat.js";
import {
  resolveCallerTenantBindKey,
  resolveOrCreateOpsThread,
} from "./chat-threads.js";

export const CHAT_SESSION_OPEN_DIAGNOSTICS_ENABLED = true;

/** Server-side cooldown — prevents duplicate probes across tabs/refreshes. */
export const CHAT_SESSION_OPEN_DIAG_COOLDOWN_MS = 60_000;

export const CHAT_SESSION_OPEN_ACTIVITY_KIND = "chat_session_open_diagnostics";

export const CHAT_SESSION_OPEN_CLIENT_STORAGE_KEY =
  "rick.cc.chatSessionOpenDiag.v1";

/** Route kind for API / UX — distinct from user-triggered localDiagnostics. */
export const CHAT_SESSION_OPEN_ROUTE_KIND = "sessionOpenDiagnostics";

export const SESSION_OPEN_STAGE2A_EXECUTED = false;
export const SESSION_OPEN_WRITE_OR_REPAIR = false;
export const SESSION_OPEN_ARBITRARY_SHELL = false;
export const SESSION_OPEN_ARBITRARY_POWERSHELL = false;
export const SESSION_OPEN_AUTHORITY_EXPANDED = false;

function ensureSchema() {
  if (getSchemaVersion() < 4) {
    throw new Error("STAGE_B_SCHEMA_REQUIRED: money/chat tables missing (migration v4)");
  }
}

/**
 * Find the most recent session-open diagnostic activity within cooldown.
 * @param {number} [cooldownMs]
 * @returns {{ skipped: true, reason: string, lastAt: string } | null}
 */
export function findRecentSessionOpenDiagnostics(
  cooldownMs = CHAT_SESSION_OPEN_DIAG_COOLDOWN_MS,
) {
  if (getSchemaVersion() < 4) return null;
  const recent = listActivity({
    kind: CHAT_SESSION_OPEN_ACTIVITY_KIND,
    limit: 1,
  });
  if (!recent.length) return null;
  const last = recent[0];
  const lastMs = Date.parse(last.created_at || "");
  if (!Number.isFinite(lastMs)) return null;
  const age = Date.now() - lastMs;
  if (age < cooldownMs) {
    return {
      skipped: true,
      reason: "cooldown",
      lastAt: last.created_at,
      ageMs: age,
      cooldownMs,
    };
  }
  return null;
}

/**
 * Prefix identifying session-open baseline (trusted Stage 1 path).
 * @param {string} body
 */
export function formatSessionOpenProbeReply(body) {
  return [
    "Session-open local baseline (Stage 1 read-only) — fresh trusted probes ran at Chat session open.",
    "Facts below are OBSERVED only from structured diagnostic tools (not from the LLM).",
    String(body || "").trim(),
  ].join("\n");
}

function failClosedReply(errText, kind = "ERROR") {
  return [
    "Session-open local baseline (Stage 1 read-only) — probe incomplete.",
    `${kind} SESSION_OPEN_DIAGNOSTICS = probe did not complete; no fabricated OBSERVED state.`,
    `DETAIL = ${String(errText || "unknown").slice(0, 400)}`,
    "Chat remains usable. Explicit Stage 1 diagnostic requests still work.",
    "ARBITRARY_SHELL = NO · WRITE/REPAIR = NO · STAGE_2A = NO · BOG = CLOSED · Decision D = NOT_AUTHORIZED",
  ].join("\n");
}

/**
 * Run approved Stage 1 acceptance probes once for Chat session open.
 *
 * Bounded: server cooldown + caller should also once-fire from the client.
 * Fail-closed on probe/evidence errors — never fabricates OBSERVED.
 * Chat remains usable either way (ok/skipped/error all return chatUsable:true).
 *
 * @param {{
 *   threadId?: string,
 *   force?: boolean,
 *   cooldownMs?: number,
 *   sessionId?: string,
 *   chatSessionId?: string,
 *   tenantOpts?: object,
 *   extraRoots?: string[],
 *   aliasOverrides?: Record<string, string>,
 *   auditFile?: string,
 *   pathConfig?: object,
 * }} [opts]
 */
export async function runChatSessionOpenDiagnostics(opts = {}) {
  ensureSchema();
  if (!CHAT_SESSION_OPEN_DIAGNOSTICS_ENABLED) {
    return {
      ok: true,
      skipped: true,
      reason: "disabled",
      chatUsable: true,
      routeKind: CHAT_SESSION_OPEN_ROUTE_KIND,
      localDiagnostics: false,
      sessionOpen: true,
      stage2aExecuted: false,
      writeOrRepair: false,
      arbitraryShell: false,
      grantsSensitiveAuthority: false,
    };
  }

  const cooldownMs =
    typeof opts.cooldownMs === "number"
      ? opts.cooldownMs
      : CHAT_SESSION_OPEN_DIAG_COOLDOWN_MS;

  if (!opts.force) {
    const recent = findRecentSessionOpenDiagnostics(cooldownMs);
    if (recent) {
      return {
        ok: true,
        skipped: true,
        reason: recent.reason,
        lastAt: recent.lastAt,
        chatUsable: true,
        routeKind: CHAT_SESSION_OPEN_ROUTE_KIND,
        localDiagnostics: false,
        sessionOpen: true,
        stage2aExecuted: false,
        writeOrRepair: false,
        arbitraryShell: false,
        grantsSensitiveAuthority: false,
      };
    }
  }

  // Decision 3: OPS thread only. Client/opts.threadId never selects USER transcript.
  const bind = resolveCallerTenantBindKey(opts.tenantOpts || {});
  const ops = resolveOrCreateOpsThread(bind);
  const threadId = ops.thread_id;
  void opts.threadId; // discarded — never USER write target
  const opsWrite = { allowOps: true, callerBindKey: bind };
  const t0 = Date.now();

  try {
    const probe = await runCanonicalRepoAcceptanceProbe({
      sessionId: opts.sessionId || threadId,
      chatSessionId: opts.chatSessionId || threadId,
      extraRoots: opts.extraRoots,
      aliasOverrides: opts.aliasOverrides,
      pathConfig: opts.pathConfig,
      auditFile: opts.auditFile,
    });
    const body = formatCanonicalProbeReply(probe);
    const diagAnswer = formatSessionOpenProbeReply(body);

    const auditIds = readDiagnosticAuditTail(80, {
      auditFile: opts.auditFile,
    })
      .map((e) => e && e.requestId)
      .filter(Boolean);
    const evidenceCheck = assertTrustedDiagnosticEvidenceIds(diagAnswer, {
      allowedIds: auditIds,
    });
    if (!evidenceCheck.ok) {
      const failReply = failClosedReply(
        `UNKNOWN_IDS = ${evidenceCheck.unknownIds.join(", ").slice(0, 200)}`,
        "ERROR",
      );
      const msg = insertChatMessage(
        threadId,
        "assistant",
        failReply,
        {
          localDiagnostics: true,
          sessionOpen: true,
          sessionOpenDiagnostics: true,
          localDiagnosticsError: true,
          evidenceIntegrityError: true,
          grantsAuthority: false,
          executedSensitive: false,
          arbitraryShell: false,
          stage2a: false,
          writeOrRepair: false,
          opsThread: true,
        },
        opsWrite,
      );
      recordActivity({
        kind: CHAT_SESSION_OPEN_ACTIVITY_KIND,
        summary:
          "Chat session-open Stage 1 diagnostics blocked (untrusted evidence IDs)",
        status: "ERROR",
        detail: {
          threadId,
          threadKind: "OPS",
          error: "evidence_integrity",
          unknownIds: evidenceCheck.unknownIds.slice(0, 8),
        },
      });
      return {
        ok: false,
        skipped: false,
        error: true,
        chatUsable: true,
        durationMs: Date.now() - t0,
        routeKind: CHAT_SESSION_OPEN_ROUTE_KIND,
        reply: msg,
        localDiagnostics: true,
        sessionOpen: true,
        stage2aExecuted: false,
        writeOrRepair: false,
        arbitraryShell: false,
        grantsSensitiveAuthority: false,
        fabricated: false,
        opsThreadId: threadId,
      };
    }

    const msg = insertChatMessage(
      threadId,
      "assistant",
      diagAnswer,
      {
        localDiagnostics: true,
        sessionOpen: true,
        sessionOpenDiagnostics: true,
        grantsAuthority: false,
        executedSensitive: false,
        arbitraryShell: false,
        stage2a: false,
        writeOrRepair: false,
        opsThread: true,
      },
      opsWrite,
    );
    recordActivity({
      kind: CHAT_SESSION_OPEN_ACTIVITY_KIND,
      summary:
        "Chat session-open ran approved Stage 1 read-only acceptance probes",
      status: "PASS",
      detail: {
        threadId,
        threadKind: "OPS",
        probeProof: probe.probeProof || null,
        verdictKind: probe.VERDICT_KIND || null,
      },
    });
    return {
      ok: true,
      skipped: false,
      chatUsable: true,
      durationMs: Date.now() - t0,
      routeKind: CHAT_SESSION_OPEN_ROUTE_KIND,
      reply: msg,
      localDiagnostics: true,
      sessionOpen: true,
      stage2aExecuted: false,
      writeOrRepair: false,
      arbitraryShell: false,
      grantsSensitiveAuthority: false,
      fabricated: false,
      probeProof: probe.probeProof || null,
      opsThreadId: threadId,
    };
  } catch (e) {
    const errText = e instanceof Error ? e.message : String(e);
    const failReply = failClosedReply(errText, "ERROR");
    const msg = insertChatMessage(
      threadId,
      "assistant",
      failReply,
      {
        localDiagnostics: true,
        sessionOpen: true,
        sessionOpenDiagnostics: true,
        localDiagnosticsError: true,
        grantsAuthority: false,
        executedSensitive: false,
        arbitraryShell: false,
        stage2a: false,
        writeOrRepair: false,
        opsThread: true,
      },
      opsWrite,
    );
    recordActivity({
      kind: CHAT_SESSION_OPEN_ACTIVITY_KIND,
      summary: "Chat session-open Stage 1 diagnostics failed closed",
      status: "ERROR",
      detail: { threadId, threadKind: "OPS", error: errText.slice(0, 200) },
    });
    return {
      ok: false,
      skipped: false,
      error: true,
      chatUsable: true,
      durationMs: Date.now() - t0,
      routeKind: CHAT_SESSION_OPEN_ROUTE_KIND,
      reply: msg,
      localDiagnostics: true,
      sessionOpen: true,
      stage2aExecuted: false,
      writeOrRepair: false,
      arbitraryShell: false,
      grantsSensitiveAuthority: false,
      fabricated: false,
      opsThreadId: threadId,
    };
  }
}
