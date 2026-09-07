/**
 * Control Deck read model for Execution Engine.
 */
import {
  listArtifacts,
  listFileChanges,
  listReliability,
  listResults,
} from "./persistence";
import { listExecutionEvents } from "./events";
import { listWorkTasks } from "@/lib/rick-scout/work-tasks";

export async function listActiveExecutions() {
  const tasks = await listWorkTasks({
    type: "LOCAL_EXECUTION",
  });
  const running = (await listWorkTasks({})).filter(
    (t) =>
      t.status === "RUNNING" &&
      (t.type === "LOCAL_EXECUTION" ||
        t.type === "LOCAL_TEST" ||
        t.type === "LOCAL_BUILD" ||
        t.type === "LOCAL_REPAIR"),
  );
  return { running, recentLocal: tasks.slice(-20) };
}

export async function listRecentExecutions(limit = 20) {
  const all = await listResults();
  return all
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    .slice(0, limit);
}

export async function listFailedExecutions(limit = 20) {
  const all = await listResults();
  return all
    .filter((r) =>
      ["FAILED", "TIMEOUT", "VERIFICATION_FAILED", "BLOCKED"].includes(r.status),
    )
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    .slice(0, limit);
}

export async function listChangedFiles(limit = 50) {
  return (await listFileChanges()).slice(-limit);
}

export async function getExecutionDashboardSnapshot() {
  const results = await listResults();
  const artifacts = await listArtifacts();
  const events = await listExecutionEvents(30);
  const reliability = await listReliability();
  const failed = results.filter((r) => r.status !== "SUCCESS").length;
  const verified = results.filter(
    (r) => r.status === "SUCCESS" && r.verification.passed,
  ).length;
  return {
    at: new Date().toISOString(),
    totalResults: results.length,
    verifiedComplete: verified,
    failed,
    artifacts: artifacts.length,
    recentEvents: events.length,
    reliabilityRows: reliability.length,
    REAL_MONEY_ACTIONS: "DISABLED",
    AUTONOMOUS_PUBLISHING: "DISABLED",
    PRODUCTION_DEPLOYMENT: "DISABLED",
    note: "Execution Engine Stage 1 read model — secrets redacted at emit time",
  };
}
