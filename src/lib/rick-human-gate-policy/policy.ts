/**
 * Rick Human-Gate Policy — single source of truth (canon text + kinds).
 * Changing this file (or gate rules) is itself a RICK_OWN_POWERS gated action.
 */
import type {
  AlonePolicyKind,
  GatedPolicyKind,
  HumanGatePolicyDocument,
  QuietHoursConfig,
} from "./types";
import {
  HUMAN_GATE_POLICY_SCHEMA,
  HUMAN_GATE_POLICY_VERSION,
} from "./types";

export const QUIET_HOURS: QuietHoursConfig = {
  timezone: "America/Indianapolis",
  startHour: 22,
  endHour: 7,
};

export const GATED_POLICY_KINDS: readonly GatedPolicyKind[] = [
  "LAND_ON_MAIN",
  "SPEND_MONEY",
  "PUBLIC_OUTSIDE_WORLD",
  "SPEAK_AS_MICHAEL",
  "RICK_OWN_POWERS",
  "DESTRUCTIVE_IRREVERSIBLE",
  "MICHAEL_PC_SYSTEM",
  "ROADMAP_DIRECTION",
  "UNKNOWN_FAIL_CLOSED",
] as const;

export const ALONE_POLICY_KINDS: readonly AlonePolicyKind[] = [
  "BREAK_GOALS_INTO_TASKS",
  "CODE_BRANCH_PR_TEST_SUPERVISOR",
  "RESEARCH_DRAFTS_NOTES",
  "VAULT_CREATE_UPDATE",
  "SYNC_RECOVERY_RERUN",
] as const;

/** Human-readable lines — Control Center and Discord share this text. */
export const GATED_POLICY_LINES: Readonly<Record<GatedPolicyKind, string>> = {
  LAND_ON_MAIN: "Landing code on main (every PR merge).",
  SPEND_MONEY:
    "Spending money: purchases, raising API/usage limits, new paid plans or subscriptions.",
  PUBLIC_OUTSIDE_WORLD:
    "Public or outside-world actions: publishing videos, Etsy listings, books, websites, social posts.",
  SPEAK_AS_MICHAEL:
    "Speaking as Michael: sending emails or messages to real people, customer replies.",
  RICK_OWN_POWERS:
    "Rick's own powers: changing gate rules or this policy, adding tools or API keys, enabling new workers or providers.",
  DESTRUCTIVE_IRREVERSIBLE:
    "Destructive or irreversible: deleting files, vault notes, repos or data; history rewrites.",
  MICHAEL_PC_SYSTEM:
    "Michael's PC: installing software, system settings, anything outside Rick's folders.",
  ROADMAP_DIRECTION:
    "Roadmap direction: adding or dropping a top-level goal or project, reordering top priorities.",
  UNKNOWN_FAIL_CLOSED:
    "Unknown action type (fail-closed default — requires Discord APPROVE).",
};

export const ALONE_POLICY_LINES: Readonly<Record<AlonePolicyKind, string>> = {
  BREAK_GOALS_INTO_TASKS:
    "Breaking approved goals into tasks and working them in order.",
  CODE_BRANCH_PR_TEST_SUPERVISOR:
    "Coding on branches, opening PRs, tests, Supervisor reviews, retries.",
  RESEARCH_DRAFTS_NOTES:
    "Research, drafts and notes that aren't published.",
  VAULT_CREATE_UPDATE:
    "Writing progress and handoff notes to the Obsidian vault (create/update only, never delete).",
  SYNC_RECOVERY_RERUN:
    "Sync, error recovery, re-running stuck jobs.",
};

export function buildHumanGatePolicyDocument(): HumanGatePolicyDocument {
  return {
    schemaVersion: 1,
    kind: HUMAN_GATE_POLICY_SCHEMA,
    policyVersion: HUMAN_GATE_POLICY_VERSION,
    title: "Rick Human-Gate Policy",
    unknownDefault: "REQUIRES_GATE",
    quietHours: { ...QUIET_HOURS },
    batching: {
      sameKindOnly: true,
      oneApproveCoversListedSet: true,
      failedRevalidationDropsOnlyThatItem: true,
    },
    sections: [
      {
        id: "requires_gate",
        title: "REQUIRES DISCORD APPROVE (human gate)",
        verdict: "REQUIRES_GATE",
        items: [
          GATED_POLICY_LINES.LAND_ON_MAIN,
          GATED_POLICY_LINES.SPEND_MONEY,
          GATED_POLICY_LINES.PUBLIC_OUTSIDE_WORLD,
          GATED_POLICY_LINES.SPEAK_AS_MICHAEL,
          GATED_POLICY_LINES.RICK_OWN_POWERS,
          GATED_POLICY_LINES.DESTRUCTIVE_IRREVERSIBLE,
          GATED_POLICY_LINES.MICHAEL_PC_SYSTEM,
          GATED_POLICY_LINES.ROADMAP_DIRECTION,
        ],
      },
      {
        id: "alone",
        title: "RICK DOES ALONE (no gate — always logged to Control Center)",
        verdict: "ALONE",
        items: [
          ALONE_POLICY_LINES.BREAK_GOALS_INTO_TASKS,
          ALONE_POLICY_LINES.CODE_BRANCH_PR_TEST_SUPERVISOR,
          ALONE_POLICY_LINES.RESEARCH_DRAFTS_NOTES,
          ALONE_POLICY_LINES.VAULT_CREATE_UPDATE,
          ALONE_POLICY_LINES.SYNC_RECOVERY_RERUN,
        ],
      },
      {
        id: "batching",
        title: "BATCHING",
        verdict: "REQUIRES_GATE",
        items: [
          "When several gate-eligible items of the same kind are ready, send ONE Discord gate listing all of them.",
          "One Approve covers exactly that listed set. Each item stays bound (HEAD/BASE/COMPLETE/Supervisor per PR).",
          "If any item fails revalidation, only that item is dropped and re-gated — never silently included.",
        ],
      },
      {
        id: "quiet_hours",
        title: "QUIET HOURS",
        verdict: "REQUIRES_GATE",
        items: [
          "22:00–07:00 America/Indianapolis.",
          "Gates created during quiet hours are queued, not posted.",
          "Post queued gates as one batch at 07:00. Rick keeps working non-gated tasks meanwhile.",
          "A gate already posted before quiet hours stays clickable.",
        ],
      },
    ],
  };
}

/** Map Discord human-gate requested_action / gate_type → policy kind. */
export function policyKindFromRequestedAction(
  requestedAction: string | null | undefined,
  gateType?: string | null,
): GatedPolicyKind {
  const a = String(requestedAction || "").toUpperCase();
  const t = String(gateType || "").toUpperCase();
  if (a === "MERGE_APPROVED_PR" || t === "PR_MERGE") return "LAND_ON_MAIN";
  if (a === "ADVANCE_ROADMAP" || t === "ROADMAP_TRANSITION") {
    return "ROADMAP_DIRECTION";
  }
  return "UNKNOWN_FAIL_CLOSED";
}
