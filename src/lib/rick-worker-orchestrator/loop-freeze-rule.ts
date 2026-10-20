/**
 * Workers for ordinary tasks (anything not named loop-...) may not edit the loop itself. The doctor refuses to gate such a
 * PR (LOOP_FREEZE) and the task just fails and retries into the same wall (rick-morning-summary, PR 598: the worker also
 * wired its script into scripts/rick-gates-ref-poll.ps1). This tells the worker up front, and tells it what to do instead:
 * ask for the loop change in the PR description and let Rick do it in a separate loop task.
 */
import { LOOP_FILE_PREFIXES } from "../rick-loop-doctor/decide";

export const LOOP_CHANGE_HEADING = "Needs a loop change";

/** A loop- task is exempt only once the trust ladder is at Level 2 or higher; the name alone never exempts a worker. */
export function workerLoopFreezeRule(roadmapItem: string, ladderLevel: number): string {
  if (String(roadmapItem || "").startsWith("loop-") && ladderLevel >= 2) return "";
  return [
    "Loop files rule: do NOT edit any of these Rick loop files. The Supervisor refuses the whole pull request if you do:",
    ...LOOP_FILE_PREFIXES.map((prefix) => `- ${prefix}`),
    `If your task needs a change there (for example hooking a new script into the gate poll), leave those files alone and add a section "## ${LOOP_CHANGE_HEADING}" to your PR description naming the file and the exact line or call to add. Rick makes that change in a separate loop task.`,
  ].join("\n");
}
