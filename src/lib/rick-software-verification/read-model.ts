/**
 * Control Deck read model for Software Verification Stage 2.
 */
import { listVerificationEvents } from "./events";
import { getRun, latestRunForProject, listRuns, listWorkflows } from "./persistence";
import type { SoftwareVerificationRun } from "./types";

export async function getVerificationStatus(runId?: string, projectId?: string) {
  const run = runId
    ? await getRun(runId)
    : projectId
      ? await latestRunForProject(projectId)
      : (await listRuns())[0] ?? null;
  if (!run) return { found: false as const };
  return {
    found: true as const,
    latestStatus: run.status,
    finalResult: run.finalResult,
    currentWorkflow: run.workflowResults.find((w) => !w.passed)?.name ??
      run.workflowResults.at(-1)?.name ??
      null,
    passedWorkflows: run.workflowResults.filter((w) => w.passed).map((w) => w.name),
    failedWorkflows: run.workflowResults.filter((w) => !w.passed).map((w) => w.name),
    repairCycle: run.repairCycles,
    screenshots: run.screenshotRefs,
    runtimeErrors: [...run.consoleErrors, ...run.networkErrors].slice(0, 20),
    acceptanceResult: run.finalResult,
    technicallyVerified: run.technicallyVerified,
    marketValidated: run.marketValidated,
    stale: run.stale,
    codeHash: run.codeHash.slice(0, 16),
    browserMode: run.browserMode,
  };
}

export async function getVerificationDashboard() {
  const runs = await listRuns();
  const events = await listVerificationEvents(40);
  const latest = runs
    .slice()
    .sort((a, b) =>
      (b.completedAt ?? b.startedAt ?? "").localeCompare(
        a.completedAt ?? a.startedAt ?? "",
      ),
    )[0];
  return {
    at: new Date().toISOString(),
    totalRuns: runs.length,
    passed: runs.filter((r) => r.finalResult === "SOFTWARE_VERIFIED_LOCAL").length,
    withWarnings: runs.filter(
      (r) => r.finalResult === "SOFTWARE_VERIFIED_WITH_WARNINGS",
    ).length,
    failed: runs.filter((r) => r.finalResult === "SOFTWARE_NOT_VERIFIED").length,
    latest: latest
      ? {
          id: latest.id,
          projectId: latest.projectId,
          finalResult: latest.finalResult,
          status: latest.status,
        }
      : null,
    recentEvents: events.slice(-15),
    PRODUCTION_DEPLOYMENT: "DISABLED",
    REAL_MONEY_ACTIONS: "DISABLED",
    AUTONOMOUS_PUBLISHING: "DISABLED",
    EXTERNAL_ACCOUNT_AUTOMATION: "DISABLED",
    note: "Software Verification Stage 2 — local browser/UI only",
  };
}

export async function projectVerificationReport(
  run: SoftwareVerificationRun,
): Promise<string> {
  const workflows = await listWorkflows(run.projectId);
  return [
    `# Verification report`,
    `run=${run.id}`,
    `project=${run.projectId}`,
    `type=${run.projectType}`,
    `hash=${run.codeHash}`,
    `final=${run.finalResult}`,
    `workflowsDefined=${workflows.length}`,
    `workflowsRun=${run.workflowResults.length}`,
    `repairs=${run.repairCycles}`,
    `screenshots=${run.screenshotRefs.length}`,
    `TECHNICALLY_VERIFIED=${run.technicallyVerified}`,
    `MARKET_VALIDATED=${run.marketValidated}`,
  ].join("\n");
}
