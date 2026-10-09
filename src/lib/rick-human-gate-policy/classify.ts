/**
 * Classify an action against the human-gate policy.
 * Unknown ⇒ REQUIRES_GATE (fail-closed). Never trust self-labels over evidence.
 */
import {
  ALONE_POLICY_KINDS,
  GATED_POLICY_KINDS,
  policyKindFromRequestedAction,
} from "./policy";
import type {
  AlonePolicyKind,
  ClassifyHumanGateActionInput,
  ClassifyHumanGateActionResult,
  GatedPolicyKind,
  PolicyKind,
} from "./types";
import {
  HUMAN_GATE_POLICY_SCHEMA,
  HUMAN_GATE_POLICY_VERSION,
} from "./types";

const GATED_SET = new Set<string>(GATED_POLICY_KINDS);
const ALONE_SET = new Set<string>(ALONE_POLICY_KINDS);

const LAND_RE =
  /\b(merge\s+(to\s+)?main|land\s+(on\s+)?main|merge_approved_pr|origin\s+pr\s+merge|push\s+to\s+main)\b/i;
const SPEND_RE =
  /\b(purchase|buy|spend|billing|subscription|paid\s+plan|raise\s+(api|usage)\s+limit|checkout|invoice\s+pay)\b/i;
const PUBLIC_RE =
  /\b(publish\s+(video|book|listing|site|website)|etsy\s+list|social\s+post|upload\s+video|go\s+live\s+public)\b/i;
const SPEAK_RE =
  /\b(send\s+(email|message|dm)|customer\s+reply|speak\s+as\s+michael|email\s+customer)\b/i;
const POWERS_RE =
  /\b(change\s+gate\s+rules|human[-_]?gate[-_]?policy|add\s+(tool|api\s*key)|enable\s+(worker|provider)|rotate\s+api\s*key)\b/i;
const DESTRUCT_RE =
  /\b(delete\s+(file|vault|repo|note|data)|git\s+push\s+--force|history\s+rewrite|rm\s+-rf|wipe\s+data|irreversible\s+delete)\b/i;
const PC_RE =
  /\b(install\s+software|system\s+settings|registry\s+edit|outside\s+rick.?s?\s+folders|windows\s+install)\b/i;
const ROADMAP_RE =
  /\b(add\s+(goal|project)|drop\s+(goal|project)|reorder\s+(priorit|roadmap)|top[-_]?level\s+goal|roadmap\s+direction|advance_roadmap)\b/i;

const ALONE_TASK_RE =
  /\b(break\s+(goals?|roadmap)\s+into\s+tasks|task\s+breakdown|work\s+tasks?\s+in\s+order)\b/i;
const ALONE_CODE_RE =
  /\b(open\s+pr|coding\s+on\s+branch|supervisor\s+review|write\s+tests?|retry\s+(build|test)|create\s+pull\s+request)\b/i;
const ALONE_RESEARCH_RE =
  /\b(research|draft(?!\s+publish)|internal\s+notes?|unpublished)\b/i;
const ALONE_VAULT_RE =
  /\b(obsidian|vault\s+(note|handoff)|handoff\s+note|create.?update\s+vault)\b/i;
const ALONE_SYNC_RE =
  /\b(sync[-_]?hermes|auto[-_]?sync|error\s+recovery|re[-_]?run\s+stuck|wake[-_]?once|park[-_]?continue)\b/i;

function blobOf(input: ClassifyHumanGateActionInput): string {
  return [
    input.actionKind || "",
    input.toolName || "",
    input.actionId || "",
    input.requestedAction || "",
    input.textBlob || "",
    input.args ? JSON.stringify(input.args) : "",
  ].join("\n");
}

function asGated(k: string): GatedPolicyKind | null {
  return GATED_SET.has(k) ? (k as GatedPolicyKind) : null;
}

function asAlone(k: string): AlonePolicyKind | null {
  return ALONE_SET.has(k) ? (k as AlonePolicyKind) : null;
}

/**
 * Classify action → REQUIRES_GATE | ALONE.
 * Explicit actionKind wins when it is a known kind; evidence can elevate ALONE → GATE.
 */
export function classifyHumanGateAction(
  input: ClassifyHumanGateActionInput,
): ClassifyHumanGateActionResult {
  const reasons: string[] = [];
  const evidence: string[] = [];
  const blob = blobOf(input);
  const explicit = String(input.actionKind || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_");

  const gatedHits: GatedPolicyKind[] = [];
  const aloneHits: AlonePolicyKind[] = [];

  if (explicit) {
    const g = asGated(explicit);
    const a = asAlone(explicit);
    if (g) {
      gatedHits.push(g);
      evidence.push(`explicit_kind:${g}`);
    } else if (a) {
      aloneHits.push(a);
      evidence.push(`explicit_kind:${a}`);
    } else {
      reasons.push(`unknown_explicit_kind:${explicit}`);
    }
  }

  const fromAction = policyKindFromRequestedAction(
    input.requestedAction,
    typeof input.args?.gate_type === "string" ? input.args.gate_type : null,
  );
  if (fromAction !== "UNKNOWN_FAIL_CLOSED") {
    gatedHits.push(fromAction);
    evidence.push(`requested_action:${input.requestedAction || ""}`);
  }

  if (LAND_RE.test(blob) || /\bMERGE_APPROVED_PR\b/i.test(blob)) {
    gatedHits.push("LAND_ON_MAIN");
    evidence.push("land_on_main_markers");
  }
  if (SPEND_RE.test(blob)) {
    gatedHits.push("SPEND_MONEY");
    evidence.push("spend_markers");
  }
  if (PUBLIC_RE.test(blob)) {
    gatedHits.push("PUBLIC_OUTSIDE_WORLD");
    evidence.push("public_markers");
  }
  if (SPEAK_RE.test(blob)) {
    gatedHits.push("SPEAK_AS_MICHAEL");
    evidence.push("speak_as_michael_markers");
  }
  if (POWERS_RE.test(blob)) {
    gatedHits.push("RICK_OWN_POWERS");
    evidence.push("rick_powers_markers");
  }
  if (DESTRUCT_RE.test(blob)) {
    gatedHits.push("DESTRUCTIVE_IRREVERSIBLE");
    evidence.push("destructive_markers");
  }
  if (PC_RE.test(blob)) {
    gatedHits.push("MICHAEL_PC_SYSTEM");
    evidence.push("pc_system_markers");
  }
  if (ROADMAP_RE.test(blob)) {
    gatedHits.push("ROADMAP_DIRECTION");
    evidence.push("roadmap_direction_markers");
  }

  if (ALONE_TASK_RE.test(blob)) {
    aloneHits.push("BREAK_GOALS_INTO_TASKS");
    evidence.push("alone_task_markers");
  }
  if (ALONE_CODE_RE.test(blob)) {
    aloneHits.push("CODE_BRANCH_PR_TEST_SUPERVISOR");
    evidence.push("alone_code_markers");
  }
  if (ALONE_RESEARCH_RE.test(blob)) {
    aloneHits.push("RESEARCH_DRAFTS_NOTES");
    evidence.push("alone_research_markers");
  }
  if (ALONE_VAULT_RE.test(blob)) {
    aloneHits.push("VAULT_CREATE_UPDATE");
    evidence.push("alone_vault_markers");
  }
  if (ALONE_SYNC_RE.test(blob)) {
    aloneHits.push("SYNC_RECOVERY_RERUN");
    evidence.push("alone_sync_markers");
  }

  // Vault delete is destructive even if labeled vault update
  if (
    aloneHits.includes("VAULT_CREATE_UPDATE") &&
    /\b(delete|remove|wipe)\b/i.test(blob)
  ) {
    gatedHits.push("DESTRUCTIVE_IRREVERSIBLE");
    evidence.push("vault_delete_elevated_to_destructive");
    reasons.push("vault_delete_not_alone");
  }

  if (gatedHits.length > 0) {
    // Prefer first non-UNKNOWN, else UNKNOWN
    const preferred =
      gatedHits.find((k) => k !== "UNKNOWN_FAIL_CLOSED") || gatedHits[0];
    reasons.push(`requires_gate:${preferred}`);
    return {
      schemaVersion: 1,
      kind: HUMAN_GATE_POLICY_SCHEMA,
      policyVersion: HUMAN_GATE_POLICY_VERSION,
      verdict: "REQUIRES_GATE",
      policyKind: preferred,
      unknownFailClosed: preferred === "UNKNOWN_FAIL_CLOSED",
      reasons,
      evidence,
    };
  }

  if (aloneHits.length > 0) {
    const preferred = aloneHits[0];
    reasons.push(`alone:${preferred}`);
    return {
      schemaVersion: 1,
      kind: HUMAN_GATE_POLICY_SCHEMA,
      policyVersion: HUMAN_GATE_POLICY_VERSION,
      verdict: "ALONE",
      policyKind: preferred,
      unknownFailClosed: false,
      reasons,
      evidence,
    };
  }

  // Fail closed
  reasons.push("unknown_action_fail_closed_requires_gate");
  evidence.push("no_matching_policy_kind");
  return {
    schemaVersion: 1,
    kind: HUMAN_GATE_POLICY_SCHEMA,
    policyVersion: HUMAN_GATE_POLICY_VERSION,
    verdict: "REQUIRES_GATE",
    policyKind: "UNKNOWN_FAIL_CLOSED" satisfies PolicyKind,
    unknownFailClosed: true,
    reasons,
    evidence,
  };
}
