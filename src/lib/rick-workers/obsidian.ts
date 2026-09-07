/**
 * Obsidian projection for workers.
 */
import type { WorkerTask } from "./types";

export function projectWorkerNote(task: WorkerTask): {
  relPath: string;
  content: string;
} {
  return {
    relPath: `RICK/Workers/${task.id}.md`,
    content: [
      `# Worker Task — ${task.workerType}`,
      "",
      `- id: \`${task.id}\``,
      `- worker: \`${task.assignedWorkerId}\``,
      `- status: **${task.status}**`,
      `- acceptance: ${task.acceptance}`,
      `- objective: ${task.objective}`,
      "",
      "## Guardrails",
      "- REAL MONEY ACTIONS: DISABLED",
      "- AUTONOMOUS PUBLISHING: DISABLED",
      "- PRODUCTION DEPLOYMENT: DISABLED",
      "",
    ].join("\n"),
  };
}
