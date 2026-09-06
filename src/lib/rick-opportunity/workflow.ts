import type {
  OppCandidate,
  OppChallenge,
  OppDashboard,
  OppEvidence,
  OppExperiment,
  OppScores,
  OppTrackPlan,
  OpportunityProject,
  RankedOpp,
} from "@/lib/rick-opportunity/types";

export function buildScan(project: OpportunityProject): OpportunityProject {
  const q = project.seedQuestion.toLowerCase();
  const base = project.seedQuestion.slice(0, 60);
  const candidates: OppCandidate[] = [
    {
      id: "c1",
      title: `${base} — preschool printable series`,
      lane: "etsy",
      thesis: "Repeatable digital SKUs with gift + classroom angles",
      whyNotRandomList:
        "Tied to Michael's lanes + fixture demand signals — not a generic MMO tip.",
    },
    {
      id: "c2",
      title: `${base} — short-scene YouTube series`,
      lane: "video",
      thesis: "Scene-by-scene educational shorts with book spinoff path",
      whyNotRandomList:
        "Uses Video Intelligence constraints (many short scenes) + research scores.",
    },
    {
      id: "c3",
      title: `${base} — chaptered kids' book`,
      lane: "books",
      thesis: "Chapter-by-chapter IP with merch/Etsy adjacency",
      whyNotRandomList:
        "Maps to Book Intelligence + long-term IP score — not 'write a book overnight'.",
    },
    {
      id: "c4",
      title: q.includes("saas") || q.includes("app")
        ? `${base} — small parent tool web app`
        : `${base} — landing + waitlist`,
      lane: q.includes("saas") || q.includes("app") ? "apps" : "websites",
      thesis: "Typed website/coding loop with L3 launch gate",
      whyNotRandomList:
        "Routes through Website/Coding engines — not a 'build a SaaS this weekend' dump.",
    },
  ];
  return {
    ...project,
    stage: "collect",
    candidates,
    updatedAt: new Date().toISOString(),
  };
}

export function buildCollect(project: OpportunityProject): OpportunityProject {
  if (!project.candidates?.length) throw new Error("Run opp_scan before opp_collect.");
  const evidence: OppEvidence[] = project.candidates.flatMap((c, i) => [
    {
      id: `e${i}a`,
      claim: `Fixture demand signal for ${c.lane}`,
      source: "fixture:opportunity-signals",
      credibility: "medium",
    },
    {
      id: `e${i}b`,
      claim: `Competition crowded but differentiation possible for ${c.title.slice(0, 40)}`,
      source: "fixture:competition-stub",
      credibility: "low",
    },
  ]);
  return {
    ...project,
    stage: "score",
    evidence,
    updatedAt: new Date().toISOString(),
  };
}

export function buildScore(project: OpportunityProject): OpportunityProject {
  if (!project.candidates?.length || !project.evidence?.length) {
    throw new Error("Run opp_collect before opp_score.");
  }
  const scoresByCandidate: Record<string, OppScores> = {};
  for (const c of project.candidates) {
    const laneBoost =
      c.lane === "books" || c.lane === "video" || c.lane === "etsy" ? 0.5 : 0;
    const longTerm = Math.min(9, 6 + laneBoost + (c.id === "c1" ? 0.4 : 0));
    scoresByCandidate[c.id] = {
      demand: 7,
      competition: 7.5,
      costToStart: c.lane === "apps" ? 6 : 4,
      repeatability: 8,
      ipUpside: c.lane === "books" || c.lane === "video" ? 8.5 : 6.5,
      merchOrSpinoff: c.lane === "etsy" || c.lane === "books" ? 8 : 5.5,
      longTermScore: Number(longTerm.toFixed(1)),
      confidence: "low",
      notes: [
        "Fixture scores only — cite live sources before betting money",
        "Never invent revenue projections",
      ],
    };
  }
  return {
    ...project,
    stage: "rank",
    scoresByCandidate,
    updatedAt: new Date().toISOString(),
  };
}

export function buildRank(project: OpportunityProject): OpportunityProject {
  if (!project.scoresByCandidate || !project.candidates) {
    throw new Error("Run opp_score before opp_rank.");
  }
  const ranked: RankedOpp[] = [...project.candidates]
    .map((c) => ({
      candidateId: c.id,
      rank: 0,
      longTermScore: project.scoresByCandidate![c.id]?.longTermScore ?? 0,
      oneLiner: `${c.title} · ${c.thesis}`,
    }))
    .sort((a, b) => b.longTermScore - a.longTermScore)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  return {
    ...project,
    stage: "challenge",
    ranked,
    updatedAt: new Date().toISOString(),
  };
}

export function buildChallenge(project: OpportunityProject): OpportunityProject {
  if (!project.ranked?.length) throw new Error("Run opp_rank before opp_challenge.");
  const top = project.ranked[0];
  const challenge: OppChallenge = {
    risks: [
      "Fixture confidence is low — live research required before spend",
      "Crowded lanes punish weak differentiation",
      "Auto-publish / dump factories remain STRAY",
    ],
    alternatives: [
      "Narrow the audience wedge before building",
      "Pair Etsy printable with a short-scene video teaser",
      "Park weaker candidates on watchlist",
    ],
    killCriteria: [
      "No credible demand evidence after live research",
      "Cannot state a differentiator in one sentence",
      "Would require inventing metrics to look good",
    ],
  };
  return {
    ...project,
    stage: "experiment",
    challenge,
    updatedAt: new Date().toISOString(),
  };
}

export function buildExperiment(project: OpportunityProject): OpportunityProject {
  if (!project.challenge) throw new Error("Run opp_challenge before opp_experiment.");
  const top = project.ranked?.[0];
  const experiment: OppExperiment = {
    hypothesis: top
      ? `If we pressure-test ${top.candidateId}, long-term fit beats adjacent candidates`
      : "Pressure-test top ranked opportunity before building",
    steps: [
      "Run Research Engine on top candidate (fixture→live when ready)",
      "Write one differentiator sentence Michael agrees with",
      "Pick the matching engine (book/video/etsy/site/code) — do not dump-factory",
      "Define a 7-day learning experiment with real measures",
    ],
    measure: [
      "Evidence count with credibility tags",
      "Differentiator clarity (yes/no)",
      "Time-to-first gated artifact (chapter/scene/listing/brief)",
    ],
    stopRules: [
      "Kill if kill-criteria hit",
      "No inventing revenue to 'save' the idea",
      "Michael L3 before any public publish/spend",
    ],
    requiresMichaelL3: true,
  };
  return {
    ...project,
    stage: "dashboard",
    experiment,
    updatedAt: new Date().toISOString(),
  };
}

export function buildDashboard(project: OpportunityProject): OpportunityProject {
  if (!project.experiment || !project.ranked) {
    throw new Error("Run opp_experiment before opp_dashboard.");
  }
  const topIds = project.ranked.slice(0, 2).map((r) => r.candidateId);
  const watchIds = project.ranked.slice(2).map((r) => r.candidateId);
  const dashboard: OppDashboard = {
    topIds,
    watchIds,
    killedIds: [],
    summary:
      "Scored opportunity dashboard (fixture). Not a random make-money list. No invented revenue.",
  };
  return {
    ...project,
    stage: "track",
    dashboard,
    updatedAt: new Date().toISOString(),
  };
}

export function buildTrack(project: OpportunityProject): OpportunityProject {
  if (!project.dashboard) throw new Error("Run opp_dashboard before opp_track.");
  const track: OppTrackPlan = {
    cadence: "Weekly review of top + watch lists",
    metrics: [
      "New evidence added (cited)",
      "Candidates promoted/killed",
      "Experiments completed (real outcomes only)",
    ],
    nextReview: "Next Monday — refresh scores from Research Engine",
  };
  return {
    ...project,
    stage: "track",
    track,
    updatedAt: new Date().toISOString(),
  };
}

export function formatCandidates(cands: OppCandidate[]): string {
  return cands
    .map(
      (c) =>
        `- [${c.id}] (${c.lane}) ${c.title}\n  Thesis: ${c.thesis}\n  Why not MMO list: ${c.whyNotRandomList}`,
    )
    .join("\n");
}

export function formatRanked(ranked: RankedOpp[]): string {
  return ranked
    .map((r) => `${r.rank}. ${r.candidateId} · LTS ${r.longTermScore}/10 — ${r.oneLiner}`)
    .join("\n");
}

export function formatDashboard(d: OppDashboard): string {
  return [
    d.summary,
    `Top: ${d.topIds.join(", ") || "(none)"}`,
    `Watch: ${d.watchIds.join(", ") || "(none)"}`,
    `Killed: ${d.killedIds.join(", ") || "(none)"}`,
  ].join("\n");
}

export function projectToVaultNote(project: OpportunityProject): string {
  return [
    `# Opportunity project ${project.id}`,
    "",
    `Stage: ${project.stage}`,
    `Question: ${project.seedQuestion}`,
    "",
    project.ranked?.length
      ? `Top ranked: ${project.ranked[0].candidateId} (${project.ranked[0].longTermScore}/10)`
      : "",
    project.dashboard ? formatDashboard(project.dashboard) : "",
    "",
    "STRAY guard: Opportunity Engine — scored continuous search, not random MMO lists; never invent revenue; never auto-start factories.",
  ]
    .filter(Boolean)
    .join("\n");
}
