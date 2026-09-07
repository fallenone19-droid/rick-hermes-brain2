/**
 * Obsidian note helpers for Software Verification Stage 2.
 */
import type { SoftwareVerificationRun } from "./types";

export function projectVerificationNote(run: SoftwareVerificationRun): {
  relPath: string;
  content: string;
} {
  const relPath = `RICK/Software Verification/${run.projectId}-${run.id}.md`;
  const content = formatVerificationNote(run);
  return { relPath, content };
}

export function formatVerificationNote(run: SoftwareVerificationRun): string {
  return [
    `# Software Verification — ${run.projectId}`,
    "",
    `- Run: \`${run.id}\``,
    `- Status: **${run.status}**`,
    `- Final: **${run.finalResult}**`,
    `- Browser: ${run.browserMode}`,
    `- Code hash: \`${run.codeHash.slice(0, 16)}\``,
    `- Repair cycles: ${run.repairCycles}`,
    `- TECHNICALLY_VERIFIED: ${run.technicallyVerified}`,
    `- MARKET_VALIDATED: ${run.marketValidated}`,
    "",
    "## Workflows",
    ...run.workflowResults.map(
      (w) => `- [${w.passed ? "x" : " "}] ${w.name}${w.critical ? " (critical)" : ""}`,
    ),
    "",
    "## Guardrails",
    "- PRODUCTION DEPLOYMENT: DISABLED",
    "- REAL MONEY ACTIONS: DISABLED",
    "- AUTONOMOUS PUBLISHING: DISABLED",
    "- EXTERNAL ACCOUNT AUTOMATION: DISABLED",
    "",
  ].join("\n");
}
