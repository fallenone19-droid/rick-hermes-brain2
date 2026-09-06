import type { OpportunityProject } from "@/lib/rick-opportunity/types";
import {
  buildChallenge,
  buildCollect,
  buildDashboard,
  buildExperiment,
  buildRank,
  buildScan,
  buildScore,
  buildTrack,
  formatCandidates,
  formatDashboard,
  formatRanked,
  projectToVaultNote,
} from "@/lib/rick-opportunity/workflow";
import {
  createOpportunityProject,
  listOpportunityProjects,
  requireOpportunityProject,
  saveOpportunityProject,
} from "@/lib/rick-opportunity/store";

export type OppPipelineResult = {
  project: OpportunityProject;
  text: string;
  vaultNote?: { relPath: string; content: string };
};

export async function oppStart(opts: {
  seedQuestion: string;
  lane?: string;
}): Promise<OppPipelineResult> {
  if (!opts.seedQuestion.trim()) throw new Error("opp_start needs seed_question.");
  const project = await saveOpportunityProject(
    createOpportunityProject({
      seedQuestion: opts.seedQuestion,
      lane: opts.lane,
    }),
  );
  return {
    project,
    text: [
      `Opportunity project ${project.id} · stage=${project.stage}`,
      `Question: ${project.seedQuestion}`,
      "",
      "Next: `opp_scan`",
      "STRAY guard: Opportunity Engine — scored continuous search. Not random MMO lists. No invented revenue. No auto-start factories.",
    ].join("\n"),
  };
}

export async function oppScan(opts: {
  projectId: string;
}): Promise<OppPipelineResult> {
  let project = await requireOpportunityProject(opts.projectId);
  project = await saveOpportunityProject(buildScan(project));
  return {
    project,
    text: [
      "Candidates (not a random make-money list):",
      formatCandidates(project.candidates!),
      "",
      "Next: `opp_collect`",
    ].join("\n"),
  };
}

export async function oppCollect(opts: {
  projectId: string;
}): Promise<OppPipelineResult> {
  let project = await requireOpportunityProject(opts.projectId);
  project = await saveOpportunityProject(buildCollect(project));
  return {
    project,
    text: [
      "Evidence (fixture — cite live sources before betting):",
      ...project.evidence!.map(
        (e) => `- [${e.credibility}] ${e.claim} (${e.source})`,
      ),
      "",
      "Next: `opp_score`",
    ].join("\n"),
    vaultNote: {
      relPath: `BUSINESS/Research/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function oppScore(opts: {
  projectId: string;
}): Promise<OppPipelineResult> {
  let project = await requireOpportunityProject(opts.projectId);
  project = await saveOpportunityProject(buildScore(project));
  const lines = Object.entries(project.scoresByCandidate!).map(
    ([id, s]) =>
      `- ${id}: LTS ${s.longTermScore}/10 (demand ${s.demand}, competition ${s.competition}, confidence ${s.confidence})`,
  );
  return {
    project,
    text: ["Scores (fixture):", ...lines, "", "Next: `opp_rank`"].join("\n"),
  };
}

export async function oppRank(opts: {
  projectId: string;
}): Promise<OppPipelineResult> {
  let project = await requireOpportunityProject(opts.projectId);
  project = await saveOpportunityProject(buildRank(project));
  return {
    project,
    text: [
      "Ranked opportunities:",
      formatRanked(project.ranked!),
      "",
      "Next: `opp_challenge`",
    ].join("\n"),
    vaultNote: {
      relPath: `BUSINESS/Opportunities/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function oppChallenge(opts: {
  projectId: string;
}): Promise<OppPipelineResult> {
  let project = await requireOpportunityProject(opts.projectId);
  project = await saveOpportunityProject(buildChallenge(project));
  const c = project.challenge!;
  return {
    project,
    text: [
      "Challenge:",
      "Risks:",
      ...c.risks.map((x) => `- ${x}`),
      "Alternatives:",
      ...c.alternatives.map((x) => `- ${x}`),
      "Kill criteria:",
      ...c.killCriteria.map((x) => `- ${x}`),
      "",
      "Next: `opp_experiment`",
    ].join("\n"),
  };
}

export async function oppExperiment(opts: {
  projectId: string;
}): Promise<OppPipelineResult> {
  let project = await requireOpportunityProject(opts.projectId);
  project = await saveOpportunityProject(buildExperiment(project));
  const e = project.experiment!;
  return {
    project,
    text: [
      `Hypothesis: ${e.hypothesis}`,
      "Steps:",
      ...e.steps.map((s) => `- ${s}`),
      "Measure:",
      ...e.measure.map((m) => `- ${m}`),
      "Stop rules:",
      ...e.stopRules.map((s) => `- ${s}`),
      "Requires Michael L3: true",
      "",
      "Next: `opp_dashboard`",
    ].join("\n"),
    vaultNote: {
      relPath: `BUSINESS/Experiments/${project.id}.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function oppDashboard(opts: {
  projectId: string;
}): Promise<OppPipelineResult> {
  let project = await requireOpportunityProject(opts.projectId);
  project = await saveOpportunityProject(buildDashboard(project));
  return {
    project,
    text: [
      formatDashboard(project.dashboard!),
      "",
      "Next: `opp_track`",
      "No invented revenue on this dashboard.",
    ].join("\n"),
    vaultNote: {
      relPath: `BUSINESS/Opportunities/${project.id}-dashboard.md`,
      content: projectToVaultNote(project),
    },
  };
}

export async function oppTrack(opts: {
  projectId: string;
}): Promise<OppPipelineResult> {
  let project = await requireOpportunityProject(opts.projectId);
  project = await saveOpportunityProject(buildTrack(project));
  const t = project.track!;
  return {
    project,
    text: [
      `Cadence: ${t.cadence}`,
      "Metrics:",
      ...t.metrics.map((m) => `- ${m}`),
      `Next review: ${t.nextReview}`,
      "",
      "STRAY guard: continuous scored search — never dump a random MMO list; never invent revenue.",
    ].join("\n"),
  };
}

export async function oppStatus(opts?: {
  projectId?: string;
}): Promise<string> {
  if (opts?.projectId) {
    const p = await requireOpportunityProject(opts.projectId);
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Question: ${p.seedQuestion}`,
      `Top: ${p.ranked?.[0]?.candidateId ?? "n/a"} (${p.ranked?.[0]?.longTermScore ?? "n/a"}/10)`,
      "Rule: scored opportunity search — not random MMO lists; never invent revenue.",
    ].join("\n");
  }
  const all = await listOpportunityProjects();
  if (!all.length) return "No Opportunity projects yet. Use opp_start.";
  return all
    .map((p) => `- ${p.id} [${p.stage}] ${p.seedQuestion.slice(0, 60)}`)
    .join("\n");
}
