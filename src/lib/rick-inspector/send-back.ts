import { sendBackAfterInspection } from "../rick-worker-orchestrator/task-state";
import { inspectorRedoLimit } from "./gate";

/**
 * The doctor's send-back after an Inspector FAIL: the task goes back with the exact notes, and escalates to Michael once it has been sent back
 * as often as the limit allows (1 with skill packs on, 2 as before). The limit is enforced in the ledger counter (quality_redos).
 */
export function sendBackWithLimit(taskId: string, notes: string, hermesHome: string, opts: { localPractice?: boolean } = {}) {
  return sendBackAfterInspection(taskId, notes, redoLimitFor(hermesHome, opts.localPractice === true));
}

/** A local practice task (free, tagged, harmless) is sent back with its fix notes as often as it fails; it is never escalated to Michael for failing. */
export const LOCAL_PRACTICE_REDO_LIMIT = 1_000_000;
export function redoLimitFor(hermesHome: string, localPractice: boolean): number {
  return localPractice ? LOCAL_PRACTICE_REDO_LIMIT : inspectorRedoLimit(hermesHome);
}
