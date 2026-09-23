/**
 * Chat integration — deterministic local diagnostic answers for Rick Chat.
 * Distinguishes OBSERVED / INFERRED / UNKNOWN / BLOCKED.
 * Does not dump raw tool payloads into conversation unless needed.
 */

import { invokeLocalDiagnosticTool, localDiagnosticsCapabilitySummary } from "./index.js";

/**
 * Detect diagnostic / self-health intent from chat text.
 * @param {string} text
 */
export function isLocalDiagnosticIntent(text) {
  const t = String(text || "").trim();
  if (!t) return false;
  return (
    /canonical\s+repo/i.test(t) ||
    /origin\/main/i.test(t) ||
    /\bHEAD\b/.test(t) ||
    /worktree|dirty\s+repo|repo\s+dirty|is\s+my\s+repo/i.test(t) ||
    /runtime\s+manifest|hermes\s+(current|manifest)|windows\s+runtime/i.test(t) ||
    /control\s+center\s+(commit|deployed|manifest)/i.test(t) ||
    /why\s+.*UNKNOWN|check\s+why\s+canonical/i.test(t) ||
    /diagnose\s+(yourself|rick|canonical|runtime|sync)/i.test(t) ||
    /local\s+diagnostic|read-?only\s+diagnostic/i.test(t) ||
    /are\s+(expected\s+)?rick\s+processes\s+running/i.test(t) ||
    /what\s+do\s+my\s+own\s+recent\s+logs\s+say/i.test(t) ||
    /stale\s+state|is\s+hermes\s+current|is\s+windows\s+runtime\s+current/i.test(t)
  );
}

function line(kind, label, value) {
  return `${kind} ${label} = ${value}`;
}

/**
 * Run the acceptance-oriented canonical repo probe set and format for chat.
 * @param {{
 *   sessionId?: string,
 *   chatSessionId?: string,
 *   extraRoots?: string[],
 *   aliasOverrides?: Record<string, string>,
 *   auditFile?: string,
 *   pathConfig?: object,
 * }} [opts]
 */
export async function runCanonicalRepoAcceptanceProbe(opts = {}) {
  const common = {
    sessionId: opts.sessionId,
    chatSessionId: opts.chatSessionId,
    extraRoots: opts.extraRoots,
    aliasOverrides: opts.aliasOverrides,
    pathConfig: opts.pathConfig,
    auditFile: opts.auditFile,
  };

  const head = await invokeLocalDiagnosticTool({
    ...common,
    tool: "git.head",
    input: { repo: "canonical_repo" },
  });
  const origin = await invokeLocalDiagnosticTool({
    ...common,
    tool: "git.origin_main",
    input: { repo: "canonical_repo" },
  });
  const status = await invokeLocalDiagnosticTool({
    ...common,
    tool: "git.status",
    input: { repo: "canonical_repo" },
  });
  const manifests = await invokeLocalDiagnosticTool({
    ...common,
    tool: "runtime.manifests",
    input: {},
  });

  const headVal =
    head.epistemology === "OBSERVED" && head.head
      ? head.head
      : head.epistemology === "BLOCKED"
        ? "BLOCKED"
        : "UNKNOWN";
  const originVal =
    origin.epistemology === "OBSERVED" && origin.originMain
      ? origin.originMain
      : origin.epistemology === "BLOCKED"
        ? "BLOCKED"
        : "UNKNOWN";
  const worktree =
    status.epistemology === "OBSERVED" && status.worktreeState
      ? status.worktreeState
      : status.epistemology === "BLOCKED"
        ? "BLOCKED"
        : "UNKNOWN";

  let verdict = "UNKNOWN";
  let verdictKind = "UNKNOWN";
  if (headVal === "UNKNOWN" || originVal === "UNKNOWN") {
    verdict = "UNKNOWN — probe could not observe both HEAD and origin/main";
    verdictKind = "UNKNOWN";
  } else if (headVal === "BLOCKED" || originVal === "BLOCKED") {
    verdict = "BLOCKED — diagnostic wall prevented observation";
    verdictKind = "BLOCKED";
  } else {
    const same =
      String(headVal).toLowerCase().startsWith(String(originVal).toLowerCase().slice(0, 7)) ||
      String(originVal).toLowerCase().startsWith(String(headVal).toLowerCase().slice(0, 7)) ||
      String(headVal).toLowerCase() === String(originVal).toLowerCase();
    if (!same) {
      verdict = "STALE — HEAD differs from origin/main";
      verdictKind = "OBSERVED";
    } else if (worktree === "DIRTY") {
      verdict = "CURRENT tip but DIRTY worktree";
      verdictKind = "OBSERVED";
    } else {
      verdict = "CURRENT — HEAD matches origin/main";
      verdictKind = "OBSERVED";
    }
  }

  const probeProof = {
    git_head: head.requestId,
    git_origin_main: origin.requestId,
    git_status: status.requestId,
    runtime_manifests: manifests.requestId,
  };

  return {
    CANONICAL_HEAD: headVal,
    ORIGIN_MAIN: originVal,
    WORKTREE_STATE: worktree,
    VERDICT: verdict,
    VERDICT_KIND: verdictKind,
    manifests: manifests.manifests || null,
    probeProof,
    raw: { head, origin, status, manifests },
  };
}

/**
 * Format a chat reply from an acceptance probe — no raw dump by default.
 */
export function formatCanonicalProbeReply(probe) {
  const lines = [
    "Local read-only diagnostic (Stage 1) — facts below are labeled by epistemology.",
    line(
      probe.raw.head.epistemology || "UNKNOWN",
      "CANONICAL_HEAD",
      probe.CANONICAL_HEAD,
    ),
    line(
      probe.raw.origin.epistemology || "UNKNOWN",
      "ORIGIN_MAIN",
      probe.ORIGIN_MAIN,
    ),
    line(
      probe.raw.status.epistemology || "UNKNOWN",
      "WORKTREE_STATE",
      probe.WORKTREE_STATE,
    ),
    line(probe.VERDICT_KIND, "canonical_repo", probe.VERDICT),
    "Note: Control Center STATUS may still show UNKNOWN until it receives an observed origin/main — Chat probes do not silently rewrite that panel.",
    `Probe proof (request ids): head=${probe.probeProof.git_head} origin=${probe.probeProof.git_origin_main} status=${probe.probeProof.git_status}`,
    "ARBITRARY_SHELL = NO · WRITE/REPAIR = NO · BOG = CLOSED · Decision D = NOT_AUTHORIZED",
  ];

  const m = probe.manifests;
  if (Array.isArray(m) && m.length) {
    const bits = m
      .slice(0, 6)
      .map((x) => {
        if (x.label === "control_center_deployed_manifest") {
          return `${x.label}: present=${x.present ? "YES" : "NO"} commit=${x.CONTROL_CENTER_SOURCE_COMMIT || "n/a"}`;
        }
        return `${x.label}: present=${x.present ? "YES" : "NO"} freshness=${x.freshnessWithoutObservedOrigin || x.status || "n/a"}`;
      });
    lines.push("OBSERVED runtime manifests:");
    for (const b of bits) lines.push(`  - ${b}`);
  }

  return lines.join("\n");
}

/**
 * Deterministic chat handler for diagnostic questions.
 * Returns null when the message is not a diagnostic intent.
 *
 * @param {string} text
 * @param {object} [opts]
 * @returns {Promise<string|null>}
 */
export async function tryLocalDiagnosticChatAnswer(text, opts = {}) {
  if (!isLocalDiagnosticIntent(text)) return null;

  // Explicit Diagnostician dispatch (same read-only walls).
  if (/diagnostician/i.test(text) && /diagnos|check|probe|inspect/i.test(text)) {
    const { runDiagnosticianReadOnly } = await import("./diagnostician.js");
    const report = await runDiagnosticianReadOnly({
      focus: "canonical_repo",
      sessionId: opts.sessionId,
      chatSessionId: opts.chatSessionId,
      extraRoots: opts.extraRoots,
      aliasOverrides: opts.aliasOverrides,
      pathConfig: opts.pathConfig,
      auditFile: opts.auditFile,
    });
    return report.chatText;
  }

  const probe = await runCanonicalRepoAcceptanceProbe(opts);
  return formatCanonicalProbeReply(probe);
}

export function diagnosticToolsSystemHint() {
  const cap = localDiagnosticsCapabilitySummary();
  return [
    "Local read-only diagnostics (Stage 1) are available via structured tools only.",
    `Tools: ${cap.tools.join(", ")}`,
    `Aliases: ${cap.aliases.join(", ")}`,
    "Never claim a probe ran without a tool result. Label facts OBSERVED / INFERRED / UNKNOWN / BLOCKED.",
    "ARBITRARY_SHELL_AVAILABLE=NO. No write/repair/fetch/pull.",
  ].join(" ");
}
