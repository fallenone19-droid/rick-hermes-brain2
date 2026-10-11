/**
 * Duplicate active handoff keys. A later block is provably stale only when
 * its UPDATED_AT is older, the prose above it says the section was superseded,
 * and that block is not an APPROVED or WAITING gate.
 */

import { validateHandoffNoDuplicateActiveKeys } from "../rick-discord-human-gate/freeze-gates";

const LIVE_GATE_STATUS = new Set(["APPROVED", "WAITING", "WAITING_HUMAN", "PENDING"]);

export type HandoffRepairAction =
  | { action: "WAIT" }
  | { action: "CLEAR"; markdown: string }
  | { action: "REPAIR"; reason: string };

function updatedAtLines(markdown: string): Array<{ line: number; value: string }> {
  const rows: Array<{ line: number; value: string }> = [];
  const lines = markdown.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^\s*UPDATED_AT=(.*)$/);
    if (match) rows.push({ line: i, value: match[1].trim() });
  }
  return rows;
}

/** Rewrite the heading above an older superseded block. Never deletes a gate record. */
export function clearProvablyStaleDuplicateHandoff(markdown: string): {
  cleared: boolean;
  markdown: string;
  reason: string;
} {
  const check = validateHandoffNoDuplicateActiveKeys(markdown);
  if (check.ok) return { cleared: false, markdown, reason: "NO_DUPLICATE" };
  const stamps = updatedAtLines(markdown);
  if (stamps.length < 2) return { cleared: false, markdown, reason: "NOT_PROVABLY_STALE" };
  const firstTime = Date.parse(stamps[0].value);
  if (!Number.isFinite(firstTime)) return { cleared: false, markdown, reason: "NOT_PROVABLY_STALE" };
  const later = stamps.slice(1);
  if (!later.every((row) => Date.parse(row.value) < firstTime)) {
    return { cleared: false, markdown, reason: "NOT_PROVABLY_STALE" };
  }
  const lines = markdown.split(/\r?\n/);
  const between = lines.slice(stamps[0].line + 1, later[0].line).join("\n");
  if (!/SUPERSEDED|previous recorded/i.test(between)) {
    return { cleared: false, markdown, reason: "NOT_PROVABLY_STALE" };
  }
  const laterText = lines.slice(later[0].line).join("\n");
  for (const match of laterText.matchAll(/^\s*GATE_STATUS=([A-Z0-9_]+)\s*$/gm)) {
    if (LIVE_GATE_STATUS.has(match[1])) {
      return { cleared: false, markdown, reason: "LIVE_GATE_UNTOUCHED" };
    }
  }
  let heading = -1;
  for (let i = later[0].line; i > stamps[0].line; i--) {
    if (/^#{1,2}\s+/.test(lines[i])) {
      heading = i;
      break;
    }
  }
  if (heading < 0) return { cleared: false, markdown, reason: "NOT_PROVABLY_STALE" };
  lines[heading] = "## Superseded";
  const next = lines.join("\n");
  const again = validateHandoffNoDuplicateActiveKeys(next);
  if (!again.ok) return { cleared: false, markdown, reason: "NOT_PROVABLY_STALE" };
  return { cleared: true, markdown: next, reason: "CLEARED_STALE_DUPLICATE" };
}

/** After two failed publishes, clear a provably stale key or ask for a repair. */
export function handoffDuplicateRepairAction(opts: {
  failures: number;
  markdown: string;
}): HandoffRepairAction {
  if (opts.failures < 2) return { action: "WAIT" };
  const cleared = clearProvablyStaleDuplicateHandoff(opts.markdown);
  if (cleared.cleared) return { action: "CLEAR", markdown: cleared.markdown };
  return { action: "REPAIR", reason: cleared.reason };
}
