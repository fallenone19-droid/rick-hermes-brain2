/** Research ID helpers — match Rick convention: prefix_timestamp_random */

export function newResearchId(
  prefix:
    | "rr"
    | "evidence"
    | "claim"
    | "unknown"
    | "conflict"
    | "interp"
    | "assess"
    | "synth"
    | "stmt"
    | "plan"
    | "subq"
    | "query"
    | "req"
    | "assume"
    | "constraint"
    | "fresh"
    | "reuse"
    | "refresh"
    | "verify"
    | "vissue"
    | "gap"
    | "route"
    | "chk"
    | "tob"
    | "trend"
    | "topic",
): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
