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

/** Who did (or will do) the work for a launched job, read from the job record. */
export type LaunchedWorker = { adapter: string; model?: string | null; reason?: string | null };

const PROVIDER_NAMES: Record<string, string> = {
  "cursor-cloud": "Cursor cloud agent",
  "claude-code": "Claude Code",
  "ollama-cloud": "Ollama Cloud",
  "local-agent": "a local worker (Aider)",
  "local-process": "a local process on this PC",
  "local-mock": "a test stand-in (no real work)",
};
const BILLED_TO: Record<string, string> = {
  "cursor-cloud": "billed to the Cursor account",
  "claude-code": "billed to the Claude plan",
  "ollama-cloud": "billed to the Ollama plan",
  "local-agent": "free (own 3090, electricity only)",
  "local-process": "free (own PC)",
  "local-mock": "free",
};

/** "on Cursor cloud agent, model composer-2.5 (default), billed to the Cursor account" */
export function workerPhrase(worker: LaunchedWorker | null | undefined): string {
  if (!worker || !worker.adapter) return "on an unknown provider (the job record is missing)";
  const name = PROVIDER_NAMES[worker.adapter] || worker.adapter;
  // A local process runs a plain script on this PC: no model is called, so naming one (the leftover Cursor choice) would be wrong.
  if (worker.adapter === "local-process" || worker.adapter === "local-mock") return `on ${name} (no AI model is used), ${BILLED_TO[worker.adapter]}`;
  const model = worker.model ? `model ${worker.model}${worker.reason ? ` (${worker.reason})` : ""}` : "model not recorded";
  return `on ${name}, ${model}, ${BILLED_TO[worker.adapter] || "billing unknown"}`;
}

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
  worker?: LaunchedWorker | null,
): LaunchStep {
  const what = roadmapItem || outcome.selected_task_id || "the next task";
  if (outcome.launched_job_id) {
    return { kind: "launched", message: `Launched the next task (${outcome.selected_task_id}) ${workerPhrase(worker)}.` };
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
