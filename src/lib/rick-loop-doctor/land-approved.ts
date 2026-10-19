/**
 * Land APPROVED pull-request gates with the same checks Discord's wake uses.
 * The reconciler calls this every pass so a phone approval does not sit unmerged.
 */
import { executeApprovedResumeMerges } from "../rick-discord-human-gate/approved-resume-merge";
import { enqueueControllerWake } from "../rick-discord-human-gate/wake-inbox";
import { persistWaitingTask } from "../rick-discord-human-gate/waiting-tasks";
import { approvedGatesAwaitingLand, type GateRow } from "./decide";

/** The doctor-log lines for the merge attempts of one pass (pure). A refusal reads "Pull request N stayed unmerged (REASON)." and is what the lessons scan counts. */
export function landLines(attempts: ReadonlyArray<{ ok: boolean; gate_id?: string | null; pr_number?: number | null; reason?: string }>): string[] {
  const lines: string[] = [];
  for (const attempt of attempts) {
    if (attempt.ok) lines.push(`Landed pull request ${attempt.pr_number} from gate ${attempt.gate_id}.`);
    else if (attempt.gate_id) lines.push(`Pull request ${attempt.pr_number ?? "?"} stayed unmerged (${attempt.reason}).`);
  }
  return lines;
}

export async function landApprovedGates(opts: {
  repoDir: string;
  gates: GateRow[];
}): Promise<string[]> {
  const waiting = approvedGatesAwaitingLand(opts.gates);
  // One line every pass proves the land step ran, even when nothing is waiting.
  const lines: string[] = [`Checked for APPROVED gates: ${waiting.length} waiting to land.`];
  if (!waiting.length) return lines;
  const priorAgent = process.env.CURSOR_AGENT;
  const priorMerges = process.env.RICK_EXECUTE_APPROVED_MERGES;
  delete process.env.CURSOR_AGENT;
  process.env.RICK_EXECUTE_APPROVED_MERGES = "1";
  try {
    for (const gate of waiting) {
      const id = String(gate.gate_id);
      const wake = await enqueueControllerWake({
        wake_reason: "HUMAN_GATE_APPROVED",
        gate_id: id,
        task_id: null,
        source: "apply_discord_decision",
      });
      if (!wake.ok) {
        lines.push(`Could not queue the merge wake for ${id}.`);
        continue;
      }
      await persistWaitingTask({
        task_id: `resume_${id}`,
        stage_id: gate.roadmap_item || null,
        run_id: null,
        kind: "APPROVED_PENDING_RESUME",
        reason: "PHONE_OR_DISCORD_APPROVED",
        gate_id: id,
        approved_wake_event_id: wake.event.event_id,
        approved_at: new Date().toISOString(),
      });
    }
    const merges = await executeApprovedResumeMerges({ repoDir: opts.repoDir });
    lines.push(...landLines(merges.attempts));
  } finally {
    if (priorAgent === undefined) delete process.env.CURSOR_AGENT;
    else process.env.CURSOR_AGENT = priorAgent;
    if (priorMerges === undefined) delete process.env.RICK_EXECUTE_APPROVED_MERGES;
    else process.env.RICK_EXECUTE_APPROVED_MERGES = priorMerges;
  }
  return lines;
}
