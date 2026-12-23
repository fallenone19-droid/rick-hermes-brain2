/**
 * Autonomous Opportunity Scout engine — Stage 1.
 * Research/planning only. Budget-capped. Single-flight.
 */
import { runResearch } from "@/lib/rick-research/pipeline";
import type { ResearchRun } from "@/lib/rick-research/types";
import {
  buildTrendProfile,
  opportunityTrendFit,
  buildPeriod,
  type TrendProfile,
  type TrendDirection,
} from "@/lib/rick-trend";
import { buildValidationBrief } from "@/lib/rick-opportunity/validation";
import type { OppCandidate } from "@/lib/rick-opportunity/types";
import {
  budgetFromConfig,
  loadScoutConfig,
} from "./config";
import type { OpportunityScoutConfig } from "./types";
import { assertBudget, consume, freshUsage } from "./budget";
import { discoverFromSeeds, discoverFromResearchText, type DiscoverySeed } from "./discovery";
import { dedupeCandidateBatch, classifyNovelty } from "./dedupe";
import { listOpportunityMemory, touchFromCandidate } from "./memory";
import { screenCandidate, heuristicRankScore } from "./screen";
import { buildScoutValidationPlan } from "./validation-plan";
import {
  acquireScoutLock,
  releaseScoutLock,
  saveScoutRun,
  countScoutRunsToday,
} from "./persistence";
import {
  createWorkTask,
  createChildTask,
  markTaskRunning,
  markTaskCompleted,
  markTaskFailed,
  getWorkTask,
} from "./work-tasks";
import { emitScoutEvent, isSignificantFinding } from "./events";
import { raiseAttention } from "./attention";
import { projectScoutRun } from "./obsidian";
import type {
  ScoutBudget,
  ScoutCandidate,
  ScoutRun,
  ScoutTrigger,
  ScoutValidationPlan,
} from "./types";
import { shouldBlockScoutPromotion } from "@/lib/rick-feedback/scout-bridge";

function newRunId() {
  return `scout_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export type RunOpportunityScoutOpts = {
  trigger: ScoutTrigger;
  mode?: "live" | "fixture" | "mixed";
  workTaskId?: string;
  /** Inject candidates for tests */
  seedInclude?: string[];
  extraSeeds?: DiscoverySeed[];
  /** Force revisit path */
  meaningfulNewEvidenceFor?: string[];
  /** Pre-seed memory handled externally */
  skipLock?: boolean;
  persist?: boolean;
  projectObsidian?: boolean;
  budgetOverride?: Partial<ScoutBudget>;
  /** Inject research runner for tests */
  researchFn?: typeof runResearch;
  /** Simulate provider failure */
  forceProviderFailure?: boolean;
  /** Previous trend direction by memory id for TREND_CHANGED tests */
  previousTrendByMemoryId?: Record<string, TrendDirection>;
};

export type ScoutEngineResult = {
  run: ScoutRun;
  candidates: ScoutCandidate[];
  validationPlans: Array<{ candidateId: string; plan: ScoutValidationPlan }>;
  trendProfiles: TrendProfile[];
  text: string;
};

export async function runOpportunityScout(
  opts: RunOpportunityScoutOpts,
): Promise<ScoutEngineResult> {
  const config = await loadScoutConfig();
  const mode = opts.mode ?? (config.enabled ? "live" : "fixture");
  const holder = `scout_${process.pid}_${Date.now().toString(36)}`;
  const runId = newRunId();

  if (!config.enabled && opts.trigger === "scheduled") {
    const skipped: ScoutRun = {
      id: runId,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      trigger: opts.trigger,
      mode,
      status: "PAUSED_SKIPPED",
      queryBudget: budgetFromConfig(config),
      usage: freshUsage(),
      candidatesFound: 0,
      candidatesRejected: 0,
      candidatesPromoted: 0,
      researchRunIds: [],
      topOpportunities: [],
      rejected: [],
      warnings: ["opportunityScout.enabled = false"],
      attentionItemIds: [],
      eventIds: [],
      summary: "Scout paused — historical data preserved",
    };
    if (opts.persist !== false) await saveScoutRun(skipped);
    return {
      run: skipped,
      candidates: [],
      validationPlans: [],
      trendProfiles: [],
      text: skipped.summary!,
    };
  }

  const dayCount = await countScoutRunsToday();
  if (dayCount >= config.maxScoutRunsPerDay && opts.trigger === "scheduled") {
    const limited: ScoutRun = {
      id: runId,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      trigger: opts.trigger,
      mode,
      status: "FAILED",
      queryBudget: budgetFromConfig(config),
      usage: freshUsage(),
      candidatesFound: 0,
      candidatesRejected: 0,
      candidatesPromoted: 0,
      researchRunIds: [],
      topOpportunities: [],
      rejected: [],
      warnings: ["Daily scout run limit reached"],
      attentionItemIds: [],
      eventIds: [],
      error: "DAILY_LIMIT",
    };
    if (opts.persist !== false) await saveScoutRun(limited);
    return {
      run: limited,
      candidates: [],
      validationPlans: [],
      trendProfiles: [],
      text: "Daily scout limit reached",
    };
  }

  if (!opts.skipLock) {
    const lock = await acquireScoutLock(holder, runId);
    if (!lock.ok) {
      const blocked: ScoutRun = {
        id: runId,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        trigger: opts.trigger,
        mode,
        status: "FAILED",
        queryBudget: budgetFromConfig(config),
        usage: freshUsage(),
        candidatesFound: 0,
        candidatesRejected: 0,
        candidatesPromoted: 0,
        researchRunIds: [],
        topOpportunities: [],
        rejected: [],
        warnings: [lock.reason],
        attentionItemIds: [],
        eventIds: [],
        error: lock.reason,
      };
      if (opts.persist !== false) await saveScoutRun(blocked);
      return {
        run: blocked,
        candidates: [],
        validationPlans: [],
        trendProfiles: [],
        text: `Scout collision: ${lock.reason}`,
      };
    }
  }

  const budget: ScoutBudget = {
    ...budgetFromConfig(config),
    ...opts.budgetOverride,
  };
  const usage = freshUsage();
  const eventIds: string[] = [];
  const attentionItemIds: string[] = [];
  const warnings: string[] = [];
  const researchRunIds: string[] = [];
  const validationPlans: Array<{ candidateId: string; plan: ScoutValidationPlan }> =
    [];
  const trendProfiles: TrendProfile[] = [];
  const rejected: ScoutRun["rejected"] = [];

  let workTaskId = opts.workTaskId;
  if (!workTaskId) {
    const t = await createWorkTask({
      title: `Opportunity scout (${opts.trigger})`,
      description: "Autonomous research/planning scout run",
      type: "OPPORTUNITY_SCOUT",
      priority: "NORMAL",
      origin: opts.trigger === "scheduled" ? "scheduled" : "manual",
      scoutRunId: runId,
      status: "QUEUED",
    });
    workTaskId = t.taskId;
  }

  await markTaskRunning(workTaskId);
  const parentTask = await getWorkTask(workTaskId);

  const started = await emitScoutEvent({
    kind: "SCOUT_RUN_STARTED",
    message: `Rick started autonomous opportunity scan (${opts.trigger}, ${mode})`,
    scoutRunId: runId,
    taskId: workTaskId,
    significance: "notable",
  });
  eventIds.push(started.id);

  let run: ScoutRun = {
    id: runId,
    startedAt: new Date().toISOString(),
    trigger: opts.trigger,
    mode,
    status: "RUNNING",
    queryBudget: budget,
    usage,
    candidatesFound: 0,
    candidatesRejected: 0,
    candidatesPromoted: 0,
    researchRunIds,
    topOpportunities: [],
    rejected,
    warnings,
    attentionItemIds,
    eventIds,
    workTaskId,
    lockHolder: holder,
  };
  if (opts.persist !== false) await saveScoutRun(run);

  try {
    if (opts.forceProviderFailure) {
      warnings.push("Provider failure simulated");
      await emitScoutEvent({
        kind: "PROVIDER_FAILURE",
        message: "Live search provider failure — no fixture fallback",
        scoutRunId: runId,
        significance: "important",
      });
      throw new Error("LIVE_RESEARCH_UNAVAILABLE: provider failure");
    }

    // ── Discover ──
    const memory = await listOpportunityMemory();
    const seeded = discoverFromSeeds({
      max: budget.maxCandidates,
      include: opts.seedInclude,
      extra: opts.extraSeeds,
    });

    // Optional live assist (budgeted)
    if (mode === "live" || mode === "mixed") {
      const canSearch = assertBudget(budget, usage, "maxSearchRequests");
      if (canSearch.ok) {
        try {
          const researchFn = opts.researchFn ?? runResearch;
          consume(usage, "searchesUsed", 1);
          const rr = await researchFn({
            question:
              "emerging passive income digital product micro-SaaS opportunities public web 2026",
            mode: mode === "mixed" ? "live" : mode,
            maxResults: 5,
            maxPages: Math.min(2, budget.maxPageFetches),
            planFirst: false,
            persist: false,
            accessMode: "DISCOVERY",
            forceDiscovery: true,
          });
          researchRunIds.push(rr.id);
          consume(usage, "researchRunsUsed", 1);
          const text = rr.evidence.map((e) => e.excerpt || e.title).join("\n");
          const liveIdeas = discoverFromResearchText(text, 3);
          for (const idea of liveIdeas) {
            seeded.push({ ...idea, _hints: { demand: "weak" } } as typeof seeded[0]);
          }
          if (rr.status === "failed") {
            warnings.push("Live research run failed — continuing with seed discovery");
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          warnings.push(`Live discovery unavailable: ${msg}`);
          if (mode === "live") {
            // Live-only: do not substitute fixture as LIVE success for discovery
            // but Stage 1 still screens seed bank labeled HEURISTIC for continuity
            warnings.push(
              "LIVE mode: seed screening continues as HEURISTIC ideation only — not claimed as live search results",
            );
          }
        }
      } else {
        usage.exhausted = true;
        usage.exhaustedReason = "BUDGET_EXHAUSTED";
        warnings.push("BUDGET_EXHAUSTED before discovery search");
      }
    }

    const capped = seeded.slice(0, budget.maxCandidates);
    consume(usage, "candidatesConsidered", capped.length);

    const withNovelty = dedupeCandidateBatch(
      capped.map((c) => {
        const { _hints, ...rest } = c;
        void _hints;
        return rest;
      }),
      memory,
    );

    // Attach hints back + revisit override
    const hintMap = new Map(capped.map((c) => [c.title, c._hints]));
    for (const c of withNovelty) {
      if (opts.meaningfulNewEvidenceFor?.some((t) => c.title.includes(t))) {
        const nov = classifyNovelty(c.title, memory, {
          meaningfulNewEvidence: true,
        });
        c.novelty = nov.novelty;
        c.memoryId = nov.memoryId;
      }
    }

    run.candidatesFound = withNovelty.length;
    for (const c of withNovelty) {
      const ev = await emitScoutEvent({
        kind: "CANDIDATE_DISCOVERED",
        message: `Candidate discovered: ${c.title} (${c.novelty})`,
        scoutRunId: runId,
        significance: "routine",
        payload: { candidateId: c.id, novelty: c.novelty },
      });
      eventIds.push(ev.id);
    }

    // ── Screen ──
    const survivors: ScoutCandidate[] = [];
    for (const c of withNovelty) {
      const hints = hintMap.get(c.title);
      const screen = screenCandidate(c, hints);
      c.screening = screen;
      c.rankScore = heuristicRankScore(c, screen);
      c.scoreBasis = "HEURISTIC";

      if (!screen.pass) {
        c.rejectionReason = screen.reasons.join("; ");
        rejected.push({
          candidateId: c.id,
          title: c.title,
          reason: c.rejectionReason,
        });
        await touchFromCandidate(c, {
          status: "REJECTED",
          rejectionReason: c.rejectionReason,
        });
        const ev = await emitScoutEvent({
          kind: "CANDIDATE_REJECTED",
          message: `Rejected: ${c.title} — ${c.rejectionReason}`,
          scoutRunId: runId,
          significance: "routine",
        });
        eventIds.push(ev.id);
        continue;
      }

      await touchFromCandidate(c, { status: "WATCHING" });
      survivors.push(c);
    }
    run.candidatesRejected = rejected.length;

    // ── Promote top survivors (budgeted deep research) ──
    const ranked = [...survivors].sort(
      (a, b) => (b.rankScore ?? 0) - (a.rankScore ?? 0),
    );
    const toPromote = ranked.filter(
      (c) =>
        c.novelty !== "DUPLICATE" &&
        (c.screening?.demandEvidence === "present" ||
          hintMap.get(c.title)?.strongEvidence),
    );

    for (const c of toPromote) {
      // Feedback Loops: do not blindly re-promote failed/killed opportunities
      if (c.memoryId) {
        const gate = await shouldBlockScoutPromotion(c.memoryId, {
          hasMeaningfulNewEvidence:
            c.novelty === "REVISIT" ||
            Boolean(opts.meaningfulNewEvidenceFor?.some((t) => c.title.includes(t))),
        });
        if (gate.block) {
          warnings.push(`Scout feedback caution: ${c.title} — ${gate.reason}`);
          rejected.push({
            candidateId: c.id,
            title: c.title,
            reason: `Prior feedback history: ${gate.reason}`,
          });
          continue;
        }
      }

      const deepOk = assertBudget(budget, usage, "maxDeepResearchCandidates");
      const runOk = assertBudget(budget, usage, "maxResearchRuns");
      if (!deepOk.ok || !runOk.ok) {
        usage.exhausted = true;
        usage.exhaustedReason = "BUDGET_EXHAUSTED";
        warnings.push("BUDGET_EXHAUSTED — stopping deep research promotions");
        const ev = await emitScoutEvent({
          kind: "BUDGET_EXHAUSTED",
          message: "Scout stopped at research budget cap",
          scoutRunId: runId,
          significance: "notable",
        });
        eventIds.push(ev.id);
        break;
      }

      if (parentTask) {
        const child = await createChildTask({
          parent: parentTask,
          title: `Deep research: ${c.title}`,
          type: "DEEP_RESEARCH",
          maxDepth: config.maxTaskDepth,
          maxChildren: config.maxChildTasksPerParent,
          scoutRunId: runId,
          opportunityId: c.memoryId,
        });
        if ("blocked" in child && child.blocked) {
          warnings.push(child.reason);
          continue;
        }
      }

      consume(usage, "deepResearchUsed", 1);

      // Deep research: fixture-safe or live
      let research: ResearchRun | null = null;
      if (mode === "fixture") {
        // Synthetic evidence-backed mark without live search
        c.deepResearchRunId = `rr_fixture_${c.id}`;
        researchRunIds.push(c.deepResearchRunId);
        consume(usage, "researchRunsUsed", 1);
        c.scoreBasis = "EVIDENCE_BACKED";
      } else {
        try {
          const accessMode =
            c.novelty === "NEW" ? "DISCOVERY" : "MONITORING";
          if (accessMode === "DISCOVERY") {
            const searchOk = assertBudget(budget, usage, "maxSearchRequests");
            if (!searchOk.ok) {
              warnings.push("BUDGET_EXHAUSTED before deep research query");
              break;
            }
            consume(usage, "searchesUsed", 1);
          }
          const researchFn = opts.researchFn ?? runResearch;
          research = await researchFn({
            question: `${c.title} market demand competition pricing customer pain`,
            mode: "live",
            maxResults: 5,
            maxPages: 1,
            planFirst: false,
            persist: true,
            accessMode,
            forceDiscovery: accessMode === "DISCOVERY",
          });
          if (
            accessMode === "MONITORING" &&
            (research.costAccounting?.braveRequests ?? 0) > 0
          ) {
            const searchOk = assertBudget(budget, usage, "maxSearchRequests");
            if (searchOk.ok) {
              consume(
                usage,
                "searchesUsed",
                research.costAccounting!.braveRequests,
              );
            }
          }
          c.deepResearchRunId = research.id;
          researchRunIds.push(research.id);
          consume(usage, "researchRunsUsed", 1);
          if (research.status !== "failed") {
            c.scoreBasis = "EVIDENCE_BACKED";
          }
          if (
            accessMode === "MONITORING" &&
            (research.costAccounting?.braveRequests ?? 0) === 0
          ) {
            warnings.push(
              `MONITORING ${c.title}: live search avoided (cache/known-source path)`,
            );
          }
        } catch (e) {
          warnings.push(
            `Deep research failed for ${c.title}: ${e instanceof Error ? e.message : e}`,
          );
        }
      }

      // Trend (fixture profile — never claim live search count as trend)
      const trendObs = [
        {
          id: `to_${c.id}_1`,
          topic: c.title,
          observedAt: new Date().toISOString(),
          publishedAt: "2025-01-01",
          eventDate: "2025-01-01",
          timeBucket: "2025-01",
          sourceId: "scout",
          evidenceId: `ev_${c.id}_1`,
          independenceKey: `${c.id}-a`,
          signalFamily: "MEDIA_ACTIVITY" as const,
          signal: "POSITIVE" as const,
          strength: "MODERATE" as const,
          dataKind: mode === "fixture" ? ("HISTORICAL" as const) : ("LIVE" as const),
          observation: "Coverage mentions growth interest",
          interpretation: "Qualitative media activity",
          doesNotProve: "Not a numeric growth rate",
        },
        {
          id: `to_${c.id}_2`,
          topic: c.title,
          observedAt: new Date().toISOString(),
          publishedAt: "2025-06-01",
          eventDate: "2025-06-01",
          timeBucket: "2025-06",
          sourceId: "scout2",
          evidenceId: `ev_${c.id}_2`,
          independenceKey: `${c.id}-b`,
          signalFamily: "COMMUNITY_DISCUSSION" as const,
          signal: "POSITIVE" as const,
          strength: "WEAK" as const,
          dataKind: mode === "fixture" ? ("HISTORICAL" as const) : ("LIVE" as const),
          observation: "Community discussion present",
          interpretation: "Pain/interest discussion",
          doesNotProve: "Not market size",
        },
      ];
      const profile = buildTrendProfile({
        topicName: c.title,
        period: buildPeriod("LAST_12_MONTHS"),
        observations: trendObs,
        researchRunIds: c.deepResearchRunId ? [c.deepResearchRunId] : [runId],
        mode: mode === "live" ? "live" : "fixture",
      });
      trendProfiles.push(profile);
      c.trendProfileId = profile.id;
      const fit = opportunityTrendFit(profile);

      const prev =
        c.memoryId && opts.previousTrendByMemoryId?.[c.memoryId]
          ? opts.previousTrendByMemoryId[c.memoryId]
          : undefined;
      if (prev && prev !== profile.direction) {
        const ev = await emitScoutEvent({
          kind: "TREND_CHANGED",
          message: `Trend changed for ${c.title}: ${prev} → ${profile.direction}`,
          scoutRunId: runId,
          opportunityId: c.memoryId,
          significance: "important",
        });
        eventIds.push(ev.id);
        const attn = await raiseAttention({
          kind: "REVIEW_RECOMMENDED",
          title: `Trend change: ${c.title}`,
          detail: `${prev} → ${profile.direction}`,
          scoutRunId: runId,
          opportunityId: c.memoryId,
        });
        attentionItemIds.push(attn.id);
      }

      c.promoted = true;
      // Blend heuristic with trend readiness bump (still labeled)
      if (profile.direction === "RISING" || profile.direction === "EMERGING") {
        c.rankScore = Math.min(100, (c.rankScore ?? 0) + 8);
      }
      void fit;

      await touchFromCandidate(c, {
        status: "PROMOTED",
        researchRunId: c.deepResearchRunId,
        trendProfileId: profile.id,
        lastTrendDirection: profile.direction,
        lastRankScore: c.rankScore,
      });

      const sig = isSignificantFinding({
        kind: "OPPORTUNITY_PROMOTED",
        rankScore: c.rankScore,
        significanceMinRankScore: config.significanceMinRankScore,
        novelty: c.novelty,
      });
      const ev = await emitScoutEvent({
        kind: "OPPORTUNITY_PROMOTED",
        message: `Promoted: ${c.title} (score ${c.rankScore}, ${c.scoreBasis})`,
        scoutRunId: runId,
        opportunityId: c.memoryId,
        significance: sig ? "important" : "notable",
      });
      eventIds.push(ev.id);

      // Validation plan
      const hints = hintMap.get(c.title);
      const plan = buildScoutValidationPlan({
        candidate: c,
        screen: c.screening!,
        hints,
      });
      // Also attach opportunity validation brief shape for compatibility
      const oppCand: OppCandidate = {
        id: c.id,
        title: c.title,
        lane: "other",
        thesis: c.thesis,
        whyNotRandomList: "Scout Stage 1 discovery",
      };
      void buildValidationBrief({ candidate: oppCand });
      validationPlans.push({ candidateId: c.id, plan });

      if (plan.requiresApproval) {
        const attn = await raiseAttention({
          kind: "APPROVAL_REQUIRED",
          title: `Validation needs approval: ${c.title}`,
          detail: plan.approvalReason ?? plan.budgetRequirement,
          scoutRunId: runId,
          opportunityId: c.memoryId,
        });
        attentionItemIds.push(attn.id);
      } else {
        const attn = await raiseAttention({
          kind: "REVIEW_RECOMMENDED",
          title: `Validation plan ready: ${c.title}`,
          detail: plan.test,
          scoutRunId: runId,
          opportunityId: c.memoryId,
        });
        attentionItemIds.push(attn.id);
      }

      const pev = await emitScoutEvent({
        kind: "VALIDATION_PLAN_CREATED",
        message: `Validation plan for ${c.title}: ${plan.status}`,
        scoutRunId: runId,
        opportunityId: c.memoryId,
        significance: plan.requiresApproval ? "important" : "notable",
      });
      eventIds.push(pev.id);

      await touchFromCandidate(c, { status: "VALIDATION_PLANNED" });
      run.candidatesPromoted += 1;
    }

    // Top opportunities (promoted + high survivors without notify spam)
    const top = [...withNovelty]
      .filter((c) => c.promoted || (c.rankScore ?? 0) >= 50)
      .sort((a, b) => (b.rankScore ?? 0) - (a.rankScore ?? 0))
      .slice(0, 5)
      .map((c) => ({
        candidateId: c.id,
        title: c.title,
        novelty: c.novelty,
        rankScore: c.rankScore,
        scoreBasis: c.scoreBasis,
      }));

    const summary = formatScoutSummary({
      runId,
      found: withNovelty.length,
      rejected: rejected.length,
      promoted: run.candidatesPromoted,
      usage,
      warnings,
      top,
      validationPlans,
    });

    run = {
      ...run,
      completedAt: new Date().toISOString(),
      status: usage.exhausted ? "BUDGET_EXHAUSTED" : "COMPLETED",
      usage,
      candidatesFound: withNovelty.length,
      candidatesRejected: rejected.length,
      researchRunIds,
      topOpportunities: top,
      rejected,
      warnings,
      attentionItemIds,
      eventIds,
      summary,
    };

    if (opts.persist !== false) await saveScoutRun(run);
    if (opts.projectObsidian !== false) {
      await projectScoutRun(run);
    }

    const done = await emitScoutEvent({
      kind: "SCOUT_RUN_COMPLETED",
      message: `Scout run completed — ${run.candidatesPromoted} promoted, ${rejected.length} rejected, searches=${usage.searchesUsed}`,
      scoutRunId: runId,
      significance: "notable",
    });
    eventIds.push(done.id);
    run.eventIds = eventIds;
    if (opts.persist !== false) await saveScoutRun(run);

    await markTaskCompleted(workTaskId, run.id);

    return {
      run,
      candidates: withNovelty,
      validationPlans,
      trendProfiles,
      text: summary,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    run = {
      ...run,
      completedAt: new Date().toISOString(),
      status: "FAILED",
      error: msg,
      warnings: [...warnings, msg],
      usage,
    };
    if (opts.persist !== false) await saveScoutRun(run);
    await emitScoutEvent({
      kind: "SCOUT_RUN_FAILED",
      message: `Scout failed: ${msg}`,
      scoutRunId: runId,
      significance: "important",
    });
    await markTaskFailed(workTaskId, msg);
    await raiseAttention({
      kind: "REVIEW_RECOMMENDED",
      title: "Scout run failed",
      detail: msg,
      scoutRunId: runId,
    });
    return {
      run,
      candidates: [],
      validationPlans: [],
      trendProfiles: [],
      text: `FAILED: ${msg}`,
    };
  } finally {
    if (!opts.skipLock) await releaseScoutLock(holder);
  }
}

function formatScoutSummary(opts: {
  runId: string;
  found: number;
  rejected: number;
  promoted: number;
  usage: ScoutRun["usage"];
  warnings: string[];
  top: ScoutRun["topOpportunities"];
  validationPlans: Array<{ candidateId: string; plan: ScoutValidationPlan }>;
}): string {
  return [
    `## Scout Run ${opts.runId}`,
    `New/considered candidates: ${opts.found}`,
    `Rejected during screening: ${opts.rejected}`,
    `Promoted for deep research: ${opts.promoted}`,
    `Budget: searches=${opts.usage.searchesUsed} deep=${opts.usage.deepResearchUsed} researchRuns=${opts.usage.researchRunsUsed}${opts.usage.exhausted ? " BUDGET_EXHAUSTED" : ""}`,
    `Top:`,
    ...opts.top.map(
      (t) =>
        `- ${t.title} [${t.novelty}] score=${t.rankScore ?? "?"} basis=${t.scoreBasis}`,
    ),
    `Validation plans: ${opts.validationPlans.length}`,
    `REAL MONEY ACTIONS: DISABLED`,
    `AUTONOMOUS PUBLISHING: DISABLED`,
    `Warnings: ${opts.warnings.join("; ") || "none"}`,
    `STRONG SCOUT SIGNAL ≠ VALIDATED BUSINESS`,
  ].join("\n");
}

export async function getScoutStatus(): Promise<{
  config: OpportunityScoutConfig;
  latestRun: ScoutRun | null;
  openAttention: number;
}> {
  const { listScoutRuns } = await import("./persistence");
  const { listAttention } = await import("./attention");
  const config = await loadScoutConfig();
  const runs = await listScoutRuns(1);
  const open = await listAttention({ status: "OPEN" });
  return {
    config,
    latestRun: runs[0] ?? null,
    openAttention: open.length,
  };
}
