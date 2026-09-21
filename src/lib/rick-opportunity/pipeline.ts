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
import {
  attachAndAssessResearch,
  rebuildResearchAwareRanking,
} from "@/lib/rick-research/research-opportunity-bridge";
import { formatOpportunityAssessment } from "@/lib/rick-opportunity/format-assessment";
import type { OpportunityUserConstraints } from "@/lib/rick-opportunity/types";
import {
  findDuplicateOpportunity,
  recordScanReceipt,
  buildResearchSourceRegistry,
  liveResearchStatus,
  HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC,
  OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY,
} from "@/lib/rick-opportunity/phase9-hardening";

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
  if (OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY) {
    throw new Error("OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY must be NO");
  }
  const dup = await findDuplicateOpportunity(opts.seedQuestion, opts.lane);
  if (dup.duplicate && dup.existing) {
    return {
      project: dup.existing,
      text: [
        `Opportunity project ${dup.existing.id} · stage=${dup.existing.stage} (DUPLICATE_SUPPRESSED)`,
        `Fingerprint: ${dup.fingerprint}`,
        `Status: ${dup.existing.researchStatus || "IDEA_ONLY"}`,
        "Exact duplicate not recreated — reusing existing opportunity.",
        "Provide materially new evidence before REOPEN_FOR_REVIEW.",
        "Discovery does not grant spend/publish/execution authority.",
      ].join("\n"),
    };
  }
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
      `Fingerprint: ${dup.fingerprint}`,
      "",
      "Next: `opp_scan`",
      "STRAY guard: Opportunity Engine — scored continuous search. Not random MMO lists. No invented revenue. No auto-start factories.",
      "OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY = NO",
    ].join("\n"),
  };
}

export async function oppScan(opts: {
  projectId: string;
}): Promise<OppPipelineResult> {
  const started = new Date().toISOString();
  let project = await requireOpportunityProject(opts.projectId);
  project = await saveOpportunityProject(buildScan(project));
  const registry = buildResearchSourceRegistry();
  const liveStatus = liveResearchStatus();
  const heuristicOnly = liveStatus === "UNAVAILABLE";
  if (heuristicOnly && !HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC) {
    throw new Error("HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC must be YES");
  }
  const receipt = await recordScanReceipt({
    STARTED_AT: started,
    SOURCES_ATTEMPTED: registry.map((r) => r.SOURCE_ID),
    SOURCES_SUCCEEDED: registry
      .filter((r) => r.AVAILABLE && (r.LIVE_OR_FIXTURE === "FIXTURE" || r.LIVE_OR_FIXTURE === "HEURISTIC" || r.SOURCE_ID === "control_center_business"))
      .map((r) => r.SOURCE_ID),
    SOURCES_UNAVAILABLE: registry
      .filter((r) => !r.CONFIGURED || !r.AVAILABLE)
      .map((r) => r.SOURCE_ID),
    LIVE_EVIDENCE_COUNT: 0,
    HEURISTIC_EVIDENCE_COUNT: project.candidates?.length || 0,
    OPPORTUNITIES_NEW: 0,
    OPPORTUNITIES_UPDATED: 1,
    DUPLICATES_SUPPRESSED: 0,
    VALIDATION_READY_COUNT: 0,
    ERRORS: [],
    HEURISTIC_ONLY: heuristicOnly,
  });
  return {
    project,
    text: [
      heuristicOnly
        ? "SCAN LABEL: HEURISTIC_ONLY — live research UNAVAILABLE (configure Brave outside chat)."
        : "SCAN LABEL: LIVE_SOURCES_AVAILABLE",
      `Scan receipt: ${receipt.SCAN_ID}`,
      "Candidates (not a random make-money list):",
      formatCandidates(project.candidates!),
      "",
      "Next: `opp_collect`",
      "No spend / publish / outreach from scan.",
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
  const lines = Object.entries(project.scoresByCandidate!).map(([id, s]) => {
    const basis = s.basis ?? "HEURISTIC";
    return [
      `- ${id}: Preliminary heuristic LTS ${s.longTermScore}/10`,
      `  demand ${s.demand}, competition ${s.competition} [${basis}]`,
      `  ${s.basisLabel ?? "Not based on live market validation"}`,
      `  confidence ${s.confidence}`,
    ].join("\n");
  });
  return {
    project,
    text: [
      "Scores (FIXTURE / HEURISTIC — not market validated):",
      ...lines,
      "",
      "Next: `opp_rank` (or link Eyes ResearchRun before claiming research-backed ranking)",
    ].join("\n"),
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
    const top = p.ranked?.[0];
    return [
      `Project ${p.id}`,
      `Stage: ${p.stage}`,
      `Question: ${p.seedQuestion}`,
      `Research status: ${p.researchStatus ?? "IDEA_ONLY"}`,
      `Top: ${top?.candidateId ?? "n/a"} (${top?.scoreBasis ?? "HEURISTIC"} ${top?.longTermScore ?? "n/a"}/10) band=${top?.rankingBand ?? "IDEA_ONLY"}`,
      p.researchLinks?.length
        ? `Research links: ${p.researchLinks.length}`
        : "Research links: (none)",
      "Rule: scored opportunity search — not random MMO lists; never invent revenue; heuristic ≠ market validated.",
    ].join("\n");
  }
  const all = await listOpportunityProjects();
  if (!all.length) return "No Opportunity projects yet. Use opp_start.";
  return all
    .map((p) => `- ${p.id} [${p.stage}] ${p.seedQuestion.slice(0, 60)}`)
    .join("\n");
}

/**
 * Link a Stage 9 ResearchRun to a candidate and produce Eyes-backed assessment.
 * Stage 13 gate enforced — NEEDS_MORE_RESEARCH cannot become evidence-ranked top.
 */
export async function oppLinkResearch(opts: {
  projectId: string;
  candidateId: string;
  researchRunId: string;
  revenueGoal?: string;
  budgetLimitUsd?: number;
}): Promise<OppPipelineResult> {
  let project = await requireOpportunityProject(opts.projectId);
  const constraints: OpportunityUserConstraints | undefined =
    opts.revenueGoal || opts.budgetLimitUsd != null
      ? {
          revenueGoal: opts.revenueGoal,
          budgetLimitUsd: opts.budgetLimitUsd,
        }
      : project.userConstraints;

  const result = await attachAndAssessResearch({
    project,
    candidateId: opts.candidateId,
    researchRunId: opts.researchRunId,
    constraints,
  });
  project = await saveOpportunityProject(
    rebuildResearchAwareRanking(result.project),
  );

  return {
    project,
    text: [
      formatOpportunityAssessment(result.assessment),
      "",
      "Next: compare candidates / `opp_challenge` — validation before product build.",
      "No auto-spend. No auto-publish.",
    ].join("\n"),
    vaultNote: {
      relPath: `BUSINESS/Opportunities/${project.id}-research.md`,
      content: projectToVaultNote(project),
    },
  };
}
