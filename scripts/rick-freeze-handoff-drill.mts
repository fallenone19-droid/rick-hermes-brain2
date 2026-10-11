/**
 * Hang drill: a duplicate handoff key waits once, clears when the later
 * block is provably stale, and files a repair when a live gate is in the way.
 */
import { validateHandoffNoDuplicateActiveKeys } from "../src/lib/rick-discord-human-gate/freeze-gates";
import { handoffDuplicateRepairAction } from "../src/lib/rick-freeze/handoff-repair";

const stale = [
  "# Current",
  "",
  "```",
  "UPDATED_AT=2026-10-11T21:56:00Z",
  "PR=508",
  "GATE_STATUS=WAITING_HUMAN",
  "```",
  "",
  "# Previous recorded run",
  "",
  "SUPERSEDED as the top of this file.",
  "",
  "```",
  "UPDATED_AT=2026-10-11T15:35:00Z",
  "PR=PENDING",
  "GATE_STATUS=SUPERVISOR_FIRST",
  "```",
  "",
].join("\n");

const first = handoffDuplicateRepairAction({ failures: 1, markdown: stale });
if (first.action !== "WAIT") throw new Error("DRILL_WAIT");

const second = handoffDuplicateRepairAction({ failures: 2, markdown: stale });
if (second.action !== "CLEAR" || !("markdown" in second)) throw new Error("DRILL_CLEAR");
const check = validateHandoffNoDuplicateActiveKeys(second.markdown);
if (!check.ok) throw new Error("DRILL_STILL_DUPLICATE");

function live(status: string): string {
  return [
    "# Current",
    "",
    "```",
    "UPDATED_AT=2026-10-11T21:00:00Z",
    "PR=1",
    "GATE_STATUS=SUPERVISOR_FIRST",
    "```",
    "",
    "# Previous recorded run",
    "",
    "SUPERSEDED as the top of this file.",
    "",
    "```",
    "UPDATED_AT=2026-10-11T15:00:00Z",
    "PR=2",
    `GATE_STATUS=${status}`,
    "```",
    "",
  ].join("\n");
}

for (const status of ["APPROVED", "WAITING", "WAITING_HUMAN", "PENDING"]) {
  const decision = handoffDuplicateRepairAction({ failures: 2, markdown: live(status) });
  if (decision.action !== "REPAIR") throw new Error(`DRILL_LIVE_${status}`);
}

console.log("HANDOFF_DUPLICATE_DRILL=PASS");
