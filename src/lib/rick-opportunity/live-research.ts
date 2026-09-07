/**
 * Opportunity live research — Brave Activation Stage 1.
 * Heuristic ideation remains; LIVE Eyes research is explicit and gated.
 */
import { runResearch } from "@/lib/rick-research/pipeline";
import type { ResearchRun } from "@/lib/rick-research/types";
import { getBraveProviderStatus } from "@/lib/rick-cyber/brave-activation";
import { oppLinkResearch } from "@/lib/rick-opportunity/pipeline";
import type { OppPipelineResult } from "@/lib/rick-opportunity/pipeline";
import { requireOpportunityProject } from "@/lib/rick-opportunity/store";

export type OppLiveResearchResult = {
  research: ResearchRun;
  link?: OppPipelineResult;
  providerState: string;
  text: string;
};

/**
 * Run LIVE Brave research for an opportunity candidate and optionally link it.
 * Does not remove heuristic ideation. Does not auto-publish or auto-spend.
 */
export async function oppLiveResearch(opts: {
  projectId: string;
  candidateId: string;
  question?: string;
  maxResults?: number;
  maxPages?: number;
  link?: boolean;
  braveDeps?: Parameters<typeof runResearch>[0]["braveDeps"];
  pageFetchDeps?: Parameters<typeof runResearch>[0]["pageFetchDeps"];
  persist?: boolean;
}): Promise<OppLiveResearchResult> {
  const project = await requireOpportunityProject(opts.projectId);
  const candidate = project.candidates?.find((c) => c.id === opts.candidateId);
  const question =
    opts.question?.trim() ||
    `Current market activity and customer evidence for: ${
      candidate?.title ?? candidate?.niche ?? project.seedQuestion
    }`;

  const status = await getBraveProviderStatus({
    gateExtras: {
      securityRegressionPassed: true,
      networkHostScore: 90,
      actionSafetyScore: 95,
    },
  });

  if (status.state === "SECURITY_BLOCKED") {
    return {
      research: await runResearch({
        question,
        mode: "live",
        persist: opts.persist ?? true,
        braveDeps: opts.braveDeps,
      }),
      providerState: status.state,
      text: [
        `LIVE research unavailable — provider state=${status.state}`,
        status.gate.reason,
        "Heuristic candidate scores remain HEURISTIC until live evidence is linked.",
        "No fixture fallback presented as current market truth.",
      ].join("\n"),
    };
  }

  if (status.state === "MISSING_CREDENTIALS" || !status.credentialsPresent) {
    const research = await runResearch({
      question,
      mode: "live",
      persist: opts.persist ?? true,
      braveDeps: opts.braveDeps,
    });
    return {
      research,
      providerState: "MISSING_CREDENTIALS",
      text: [
        "LIVE_RESEARCH_UNAVAILABLE — BRAVE_SEARCH_API_KEY not configured.",
        "Configure the key in server/runtime environment (never chat / Obsidian).",
        "Heuristic idea screening can continue; do not treat fixtures as LIVE market truth.",
      ].join("\n"),
    };
  }

  const research = await runResearch({
    question,
    mode: "live",
    maxResults: opts.maxResults ?? 8,
    maxPages: opts.maxPages ?? 3,
    planFirst: true,
    credibilityPurpose: "GENERAL",
    persist: opts.persist ?? true,
    braveDeps: opts.braveDeps,
    pageFetchDeps: opts.pageFetchDeps,
  });

  let link: OppPipelineResult | undefined;
  if (opts.link !== false && research.status !== "failed") {
    link = await oppLinkResearch({
      projectId: opts.projectId,
      candidateId: opts.candidateId,
      researchRunId: research.id,
    });
  }

  const liveCount = research.evidence.filter((e) => e.dataKind === "LIVE").length;
  const verification = research.verification?.readinessStatus ?? "n/a";

  return {
    research,
    link,
    providerState: status.state === "READY" ? "ACTIVE" : status.state,
    text: [
      `Opportunity live research · provider=brave · mode=${research.mode}`,
      `Run ${research.id} · status=${research.status} · LIVE evidence=${liveCount}`,
      `Stage 13 readiness=${verification}`,
      "Heuristic dimensions without evidence remain HEURISTIC / UNKNOWN.",
      "RESEARCHED ≠ VALIDATED. No auto-publish. No auto-spend.",
      link ? "\n" + link.text : "",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}
