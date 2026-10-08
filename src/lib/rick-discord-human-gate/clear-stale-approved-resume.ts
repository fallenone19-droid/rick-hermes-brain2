/**
 * Clear stale APPROVED_PENDING_RESUME rows (PR417 class) from waiting ledger
 * and escalate matching roadmap tasks so park-continue only sees live work.
 *
 * Stale = gate missing, STALE, CONSUMED, or DENIED.
 * Does NOT widen authority. Does NOT merge. HOURLY_UNATTENDED_POLLING=OFF.
 */
import { loadHumanGate } from "./gate-store";
import {
  clearWaitingTask,
  listByKind,
  loadWaitingLedger,
  type WaitingTask,
} from "./waiting-tasks";
import {
  loadTaskLedger,
  transitionTask,
} from "@/lib/rick-worker-orchestrator/task-state";

export type ClearStaleApprovedResumeResult = {
  cleared_waiting: string[];
  escalated_roadmap: string[];
  kept_live: string[];
  detail: string;
};

function isTerminalNonLiveGateStatus(
  status: string | undefined | null,
): boolean {
  return (
    status === "STALE" ||
    status === "CONSUMED" ||
    status === "DENIED" ||
    status === "PENDING" // pending cannot be APPROVED_PENDING_RESUME authority
  );
}

async function escalateRoadmapForResume(row: WaitingTask): Promise<string | null> {
  const ledger = await loadTaskLedger();
  const byGate = row.gate_id
    ? ledger.tasks.find(
        (t) =>
          t.gate_id === row.gate_id && t.state === "APPROVED_PENDING_RESUME",
      )
    : null;
  const byId = row.task_id
    ? ledger.tasks.find(
        (t) =>
          t.task_id === row.task_id && t.state === "APPROVED_PENDING_RESUME",
      )
    : null;
  const target = byGate || byId;
  if (!target) return null;
  try {
    await transitionTask(target.task_id, "ESCALATED", {
      last_error: "STALE_APPROVED_PENDING_RESUME_CLEARED",
      gate_id: row.gate_id,
    });
    return target.task_id;
  } catch {
    // Already escalated / illegal — ignore
    return null;
  }
}

/**
 * Sweep waiting ledger APPROVED_PENDING_RESUME rows that cannot resume live.
 */
export async function clearStaleApprovedPendingResume(): Promise<ClearStaleApprovedResumeResult> {
  const ledger = await loadWaitingLedger();
  const resumes = listByKind(ledger, "APPROVED_PENDING_RESUME");
  const cleared_waiting: string[] = [];
  const escalated_roadmap: string[] = [];
  const kept_live: string[] = [];

  for (const row of resumes) {
    if (!row.gate_id) {
      if (row.task_id) {
        await clearWaitingTask(row.task_id);
        cleared_waiting.push(row.task_id);
        const esc = await escalateRoadmapForResume(row);
        if (esc) escalated_roadmap.push(esc);
      }
      continue;
    }
    const gate = await loadHumanGate(row.gate_id);
    if (!gate || isTerminalNonLiveGateStatus(gate.status)) {
      if (row.task_id) {
        await clearWaitingTask(row.task_id);
        cleared_waiting.push(row.task_id);
      }
      const esc = await escalateRoadmapForResume(row);
      if (esc) escalated_roadmap.push(esc);
      continue;
    }
    if (gate.status === "APPROVED" && !gate.consumed_at) {
      kept_live.push(row.gate_id);
      continue;
    }
    // Unknown / unexpected — clear fail-closed
    if (row.task_id) {
      await clearWaitingTask(row.task_id);
      cleared_waiting.push(row.task_id);
    }
    const esc = await escalateRoadmapForResume(row);
    if (esc) escalated_roadmap.push(esc);
  }

  // Also escalate orphan roadmap APPROVED_PENDING_RESUME with dead gates
  const roadmap = await loadTaskLedger();
  for (const t of roadmap.tasks) {
    if (t.state !== "APPROVED_PENDING_RESUME") continue;
    if (escalated_roadmap.includes(t.task_id)) continue;
    if (!t.gate_id) {
      try {
        await transitionTask(t.task_id, "ESCALATED", {
          last_error: "STALE_APPROVED_PENDING_RESUME_NO_GATE",
        });
        escalated_roadmap.push(t.task_id);
      } catch {
        /* ignore */
      }
      continue;
    }
    const gate = await loadHumanGate(t.gate_id);
    if (!gate || isTerminalNonLiveGateStatus(gate.status)) {
      try {
        await transitionTask(t.task_id, "ESCALATED", {
          last_error: "STALE_APPROVED_PENDING_RESUME_CLEARED",
        });
        escalated_roadmap.push(t.task_id);
      } catch {
        /* ignore */
      }
    }
  }

  return {
    cleared_waiting,
    escalated_roadmap,
    kept_live,
    detail:
      cleared_waiting.length || escalated_roadmap.length
        ? `cleared=${cleared_waiting.length} escalated=${escalated_roadmap.length}`
        : "NO_STALE_APPROVED_PENDING_RESUME",
  };
}
