/**
 * Step badge shared by Home and Roadmap. Progress is the real loop stage, not a guessed percent.
 * No imports on purpose: the loop doctor and the pages both load this.
 */

/** Loop pipeline stages a task moves through. */
export const PIPELINE = ["Queued", "Worker running", "PR opened", "Gate posted", "Approved", "Landed"];

const STATE_LABEL = {
  WAITING_HUMAN_FOREGROUND: "Waiting on you",
  WAITING_HUMAN: "Waiting on you",
  PARKED_AWAITING_HUMAN: "Waiting on you",
  ESCALATED: "Escalated",
  BLOCKED_DEPENDENCY: "Blocked",
};

/** A task parked for Claude Code (loop, security and core work) waits on Claude Code, not on Michael. */
export const forClaudeCode = (task) => task?.state === "PARKED_AWAITING_HUMAN" && String(task.blocked_reason || "").startsWith("FOR_CLAUDE_CODE");

export function taskStage(task, job, gate) {
  if (task.state === "DONE") return 5;
  if (gate?.status === "APPROVED") return 4;
  if (gate?.status === "PENDING") return 3;
  if (job?.result_metadata?.pr_number || gate?.pr_number) return 2;
  if (task.state === "RUNNING") return 1;
  return 0;
}

/** Waiting, escalated and blocked tasks are not moving through the pipeline, so they carry no step number. */
export function taskProgress(t, job, gate) {
  const stage = taskStage(t, job, gate);
  const tone = t.state === "ESCALATED" ? "escalated" : t.state === "BLOCKED_DEPENDENCY" ? "blocked" : STATE_LABEL[t.state] ? "waiting" : "progress";
  return {
    stage,
    tone,
    stepNumber: tone === "progress" ? stage + 1 : null,
    stageLabel: tone === "progress" ? `${PIPELINE[stage]} ${stage + 1}/${PIPELINE.length}` : forClaudeCode(t) ? "Waiting on Claude Code" : STATE_LABEL[t.state] || PIPELINE[stage],
    stagePct: tone === "progress" ? Math.round((stage / (PIPELINE.length - 1)) * 100) : 100,
  };
}
