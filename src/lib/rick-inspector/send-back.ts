import { sendBackAfterInspection } from "../rick-worker-orchestrator/task-state";
import { inspectorRedoLimit } from "./gate";

/**
 * The doctor's send-back after an Inspector FAIL: the task goes back with the exact notes, and escalates to Michael once it has been sent back
 * as often as the limit allows (1 with skill packs on, 2 as before). The limit is enforced in the ledger counter (quality_redos).
 */
export function sendBackWithLimit(taskId: string, notes: string, hermesHome: string) {
  return sendBackAfterInspection(taskId, notes, inspectorRedoLimit(hermesHome));
}
