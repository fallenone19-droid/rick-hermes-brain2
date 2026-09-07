/**
 * Obsidian projection for execution summaries.
 */
import type { ExecutionResult } from "./types";
import { proposeVaultWrite, applyVaultWrite } from "@/lib/rick-core/obsidian";

export function executionNoteRelPath(resultId: string): string {
  return `RICK/Execution/${resultId}.md`;
}

export function formatExecutionNote(result: ExecutionResult): string {
  return [
    `# Execution ${result.id}`,
    "",
    `- Status: ${result.status}`,
    `- Task: ${result.taskId}`,
    `- Request: ${result.requestId}`,
    `- Duration: ${result.durationMs}ms`,
    `- Verification: ${result.verification.passed ? "PASSED" : "FAILED"}`,
    `- Retry count: ${result.retryCount}`,
    result.repairCycle != null ? `- Repair cycle: ${result.repairCycle}` : "",
    "",
    "## Checks",
    ...result.verification.checks.map(
      (c) => `- [${c.passed ? "x" : " "}] ${c.kind}: ${c.description} — ${c.detail}`,
    ),
    "",
    "## Changed files",
    ...(result.changedFiles.length
      ? result.changedFiles.map((f) => `- ${f}`)
      : ["- (none)"]),
    "",
    "REAL MONEY ACTIONS: DISABLED",
    "AUTONOMOUS PUBLISHING: DISABLED",
    "PRODUCTION DEPLOYMENT: DISABLED",
    "",
    "_Canonical state: `.hermes/memory/execution/`_",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function projectExecutionResult(
  result: ExecutionResult,
): Promise<{ relPath: string }> {
  const relPath = executionNoteRelPath(result.id);
  const content = formatExecutionNote(result);
  const proposed = proposeVaultWrite({
    relPath,
    content,
    mode: "overwrite",
  });
  await applyVaultWrite(proposed, { approved: true });
  return { relPath };
}
