/**
 * What the doctor says about a worker launch attempt.
 * A launch that produced no running worker is a failed launch: it is logged with the
 * reason, it is not progress, and when every provider has failed Michael is told once.
 */

export type LaunchTickOutcome = {
  selected_task_id: string | null;
  launched_job_id: string | null;
  next_action: string;
  launch_error?: { job_id: string; provider: string; error_type: string | null; reason: string };
  exhausted?: Array<{ provider: string; reason: string }>;
};

export type LaunchStep =
  | { kind: "launched"; message: string }
  | { kind: "failed"; message: string; problem: string }
  | { kind: "alert"; alertKey: string; message: string; problem: string }
  | { kind: "quiet"; problem: string }
  | { kind: "other"; message: string };

const NAMES: Record<string, string> = { "cursor-cloud": "Cursor", "claude-code": "Claude", "ollama-cloud": "Ollama" };
const nameOf = (id: string) => NAMES[id] || id;

export function launchOutcomeStep(
  outcome: LaunchTickOutcome,
  roadmapItem: string | null,
  alerted: Record<string, boolean>,
): LaunchStep {
  const what = roadmapItem || outcome.selected_task_id || "the next task";
  if (outcome.launched_job_id) {
    return { kind: "launched", message: `Launched the next task (${outcome.selected_task_id}).` };
  }
  if (outcome.launch_error) {
    const e = outcome.launch_error;
    const problem = `${nameOf(e.provider)}: ${e.reason}`;
    return {
      kind: "failed",
      problem,
      message: `Launch failed for ${what} (${problem}). The next provider is tried on the next pass.`,
    };
  }
  if (outcome.exhausted?.length) {
    const problem = outcome.exhausted.map((p) => `${nameOf(p.provider)}: ${p.reason}`).join("; ");
    const alertKey = `launch-exhausted:${outcome.selected_task_id}:${problem}`;
    if (alerted[alertKey]) return { kind: "quiet", problem };
    return {
      kind: "alert",
      alertKey,
      problem,
      message: `Rick alert: ${what} cannot start. ${problem}. Nothing will relaunch it for an hour, then one retry.`,
    };
  }
  return { kind: "other", message: `Did not launch (${outcome.next_action}).` };
}
