/**
 * Control Deck read model for Software Factory.
 */
import { getProject, listMilestones, listProjects } from "./persistence";
import { listFactoryEvents } from "./events";
import { listArtifacts } from "@/lib/rick-execution";

export async function listSoftwareProjects() {
  return listProjects();
}

export async function getSoftwareProject(id: string) {
  return getProject(id);
}

export async function listSoftwareMilestones(projectId: string) {
  return listMilestones(projectId);
}

export async function listCodingTasks(projectId: string) {
  const p = await getProject(projectId);
  return p?.taskIds ?? [];
}

export async function getBuildStatus(projectId: string) {
  const p = await getProject(projectId);
  if (!p) return null;
  return {
    buildCommand: p.buildCommand,
    status: p.status,
    readyGate: p.readyGate,
    technicalFeasibility: p.technicalFeasibility,
  };
}

export async function getAcceptanceStatus(projectId: string) {
  const p = await getProject(projectId);
  if (!p) return null;
  return {
    matrix: p.acceptanceMatrix,
    readyGate: p.readyGate,
    technicallyValidated: p.technicallyValidated,
    marketValidated: p.marketValidated,
  };
}

export async function listSoftwareArtifacts(projectId?: string) {
  const arts = await listArtifacts();
  if (!projectId) return arts;
  return arts.filter((a) => a.projectId === projectId);
}

export async function getSoftwareFactoryDashboard() {
  const projects = await listProjects();
  const events = await listFactoryEvents(30);
  const ready = projects.filter(
    (p) =>
      p.readyGate === "SOFTWARE_READY_LOCAL" ||
      p.readyGate === "SOFTWARE_READY_WITH_WARNINGS" ||
      p.readyGate === "UI_VERIFICATION_REQUIRED" ||
      p.readyGate === "SOFTWARE_VERIFIED_LOCAL" ||
      p.readyGate === "SOFTWARE_VERIFIED_WITH_WARNINGS",
  ).length;
  return {
    at: new Date().toISOString(),
    projects: projects.length,
    readyLocal: ready,
    recentEvents: events.length,
    PRODUCTION_DEPLOYMENT: "DISABLED",
    REAL_MONEY_ACTIONS: "DISABLED",
    AUTONOMOUS_PUBLISHING: "DISABLED",
    note: "Software Factory Stage 1 — local prototypes only",
  };
}
