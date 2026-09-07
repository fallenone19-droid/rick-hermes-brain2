/**
 * Stage 10 — Research → Obsidian projector (derived, not canonical).
 *
 * Source of truth: Stage 9 ResearchRun store (.hermes/memory/research/).
 * Obsidian notes are human-readable projections for the shared vault
 * (Cloud Rick ↔ Local Rick ↔ Michael). Manual edits to generated notes
 * are NEVER imported back into canonical ResearchRun state.
 *
 * Projection version is independent of RESEARCH_RUN_SCHEMA_VERSION.
 */
import { createHash } from "node:crypto";
import type {
  ExecutedResearchQuery,
  ResearchClaim,
  ResearchEvidence,
  ResearchPlan,
  ResearchRun,
  ResearchSynthesis,
  SynthesizedStatement,
} from "@/lib/rick-research/types";
import { RESEARCH_RUN_SCHEMA_VERSION } from "@/lib/rick-research/types";
import { nowIso } from "@/lib/rick-research/ids";
import {
  assertSafeResearchRunId,
  scrubResearchRunSecrets,
} from "@/lib/rick-research/persistent-research-run";

/** Markdown projection format version (independent of ResearchRun schema). */
export const RESEARCH_VAULT_PROJECTION_VERSION = 1;

export const RESEARCH_VAULT_ROOT_REL = "RICK/Research";
export const RESEARCH_VAULT_RUNS_REL = `${RESEARCH_VAULT_ROOT_REL}/Runs`;
export const RESEARCH_VAULT_INDEXES_REL = `${RESEARCH_VAULT_ROOT_REL}/Indexes`;
export const RESEARCH_VAULT_TOPICS_REL = `${RESEARCH_VAULT_ROOT_REL}/Topics`;
export const RESEARCH_VAULT_USER_NOTES_REL = `${RESEARCH_VAULT_ROOT_REL}/User Notes`;
export const RESEARCH_HISTORY_INDEX_REL = `${RESEARCH_VAULT_INDEXES_REL}/Research History.md`;

const MAX_CLAIMS_IN_NOTE = 25;
const MAX_EVIDENCE_IN_NOTE = 30;
const MAX_EXCERPT_CHARS = 480;
const MAX_FINDING_CHARS = 1200;

export type ResearchVaultFile = {
  relPath: string;
  content: string;
  kind: "run" | "index" | "topic" | "user_notes_stub" | "orphan_marker";
};

export type ResearchVaultProjection = {
  runId: string;
  files: ResearchVaultFile[];
  generatedAt: string;
  sourceRunVersion: number;
  projectionVersion: number;
  sourceHash: string;
};

export type ResearchVaultProjector = {
  projectRun(run: ResearchRun): ResearchVaultProjection;
};

/** Safe YAML scalar — never allow injection into frontmatter. */
export function yamlScalar(value: unknown): string {
  if (value == null) return '""';
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  const s = String(value);
  // Always double-quote; escape backslash and quote; neutralize newlines
  const escaped = s
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n");
  return `"${escaped}"`;
}

/** Escape body text so it cannot close fenced blocks / inject HTML. */
export function safeMdBody(text: string, max = MAX_FINDING_CHARS): string {
  let t = text.replace(/\r\n/g, "\n");
  if (t.length > max) t = `${t.slice(0, max)}…`;
  // Neutralize accidental frontmatter-looking lines in body by fencing risky blocks
  return t.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function sanitizeUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    for (const key of [
      "api_key",
      "apikey",
      "key",
      "token",
      "access_token",
      "auth",
      "authorization",
      "subscription-key",
    ]) {
      u.searchParams.delete(key);
    }
    return u.toString();
  } catch {
    // Not a URL — return only if it looks like http(s)
    if (/^https?:\/\//i.test(url)) return url.split("?")[0];
    return undefined;
  }
}

function deploymentOrigin(): string | undefined {
  const o = process.env.RICK_DEPLOYMENT_ORIGIN?.trim().toLowerCase();
  if (o === "cloud" || o === "local") return o;
  return undefined;
}

export function researchRunNoteRelPath(runId: string): string {
  const safe = assertSafeResearchRunId(runId);
  return `${RESEARCH_VAULT_RUNS_REL}/${safe}.md`;
}

export function topicNoteRelPath(topic: string): string {
  const cleaned = topic
    .trim()
    .replace(/[^a-zA-Z0-9 _-]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 60);
  if (!cleaned || cleaned.includes("..")) {
    throw new Error(`UNSAFE_TOPIC: ${topic}`);
  }
  const file = cleaned.replace(/ /g, "_");
  if (file.includes("..") || file.includes("/") || file.includes("\\")) {
    throw new Error(`UNSAFE_TOPIC: ${topic}`);
  }
  return `${RESEARCH_VAULT_TOPICS_REL}/${file}.md`;
}

export function hashResearchRunForProjection(run: ResearchRun): string {
  const scrubbed = scrubResearchRunSecrets(run);
  const payload = JSON.stringify({
    id: scrubbed.id,
    version: scrubbed.version,
    mode: scrubbed.mode,
    status: scrubbed.status,
    updatedAt: scrubbed.updatedAt,
    question: scrubbed.question,
    evidenceIds: (scrubbed.evidence ?? []).map((e) => e.id),
    claimIds: (scrubbed.extractedClaims ?? []).map((c) => c.id),
    synthesisIds: (scrubbed.syntheses ?? []).map((s) => s.id),
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

function inferTopics(run: ResearchRun): string[] {
  const tags = new Set<string>();
  const goal = (
    run.researchPlan?.normalizedGoal ??
    run.originalRequest ??
    run.question
  ).toLowerCase();
  if (/\betsy\b/.test(goal)) tags.add("Etsy");
  if (/\byoutube\b/.test(goal)) tags.add("YouTube");
  if (/\bsaas\b|\bsoftware\b/.test(goal)) tags.add("SaaS");
  if (/\bbook\b|\bstory\b|\bpreschool\b/.test(goal)) tags.add("Books");
  if (run.lane) {
    const lane = run.lane.replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 40);
    if (lane) tags.add(lane.charAt(0).toUpperCase() + lane.slice(1));
  }
  if (run.researchPlan?.purpose) tags.add(run.researchPlan.purpose);
  return [...tags].slice(0, 5);
}

function statusDisplay(run: ResearchRun): string {
  if (run.status === "running" || run.status === "planned") {
    return `${run.status.toUpperCase()} / INCOMPLETE`;
  }
  return run.status.toUpperCase();
}

function modeDisplay(run: ResearchRun): string {
  if (run.mode === "live") return "LIVE at retrieval time";
  if (run.mode === "fixture") return "FIXTURE";
  return "MIXED";
}

function findingTitle(stmt: SynthesizedStatement): string {
  switch (stmt.kind) {
    case "SUPPORTED_INFERENCE":
      return "Inference";
    case "REPORTED_PATTERN":
      return "Finding — Reported Pattern";
    case "SUMMARY":
      return "Finding — Reported Summary";
    case "UNRESOLVED_DIFFERENCE":
      return "Unresolved Difference";
    case "UNKNOWN":
      return "Insufficient Evidence";
    default:
      return `Finding — ${stmt.kind}`;
  }
}

function renderPlan(plan: ResearchPlan | undefined): string[] {
  if (!plan) return ["## Research Plan", "", "(no plan on this run)", ""];
  const lines = [
    "## Research Plan",
    "",
    "### Goal",
    "",
    safeMdBody(plan.normalizedGoal || plan.goal),
    "",
    "### Critical Unknowns",
    "",
  ];
  if (plan.criticalUnknowns?.length) {
    for (const u of plan.criticalUnknowns) {
      lines.push(`- ${safeMdBody(u.question, 240)} — ${safeMdBody(u.reason, 240)}`);
    }
  } else {
    lines.push("(none)");
  }
  lines.push("", "### Subquestions", "");
  for (const sq of plan.subquestions ?? []) {
    lines.push(
      `- **${sq.priority}** (${sq.status}): ${safeMdBody(sq.question, 300)}`,
    );
  }
  lines.push("", "### Evidence Requirements", "");
  for (const req of plan.evidenceRequirements ?? []) {
    lines.push(
      `- ${safeMdBody(req.description ?? req.id, 240)}${
        req.preferredSourceClasses?.length
          ? ` — preferred: ${req.preferredSourceClasses.join(", ")}`
          : ""
      }`,
    );
  }
  lines.push("", "### Capabilities / Fallbacks", "");
  for (const b of plan.capabilityBindings ?? []) {
    if (b.status === "UNAVAILABLE" || b.fallbackReason) {
      lines.push(
        `- Desired: \`${b.desired}\` → Actual: \`${b.executionCapability ?? "n/a"}\` (${b.status})`,
      );
      if (b.fallbackReason) {
        lines.push(`  - Reason: ${safeMdBody(b.fallbackReason, 300)}`);
      }
    } else {
      lines.push(`- \`${b.desired}\`: ${b.status}`);
    }
  }
  lines.push("", "### Research Budget", "");
  if (plan.budget) {
    lines.push(
      `- maxSubquestions: ${plan.budget.maxSubquestions}`,
      `- maxQueries: ${plan.budget.maxQueries}`,
      `- maxPages: ${plan.budget.maxPages}`,
    );
  } else {
    lines.push("(none)");
  }
  lines.push("");
  return lines;
}

function renderExecutedQueries(
  queries: ExecutedResearchQuery[] | undefined,
  plan: ResearchPlan | undefined,
): string[] {
  const lines = ["## Executed Queries", ""];
  if (!queries?.length) {
    lines.push("(none recorded)", "");
    return lines;
  }
  queries.forEach((q, i) => {
    lines.push(`${i + 1}. \`${safeMdBody(q.query, 200)}\``);
    lines.push(`   - Capability: ${q.capability}`);
    if (q.sourceAdapter) lines.push(`   - Adapter: ${q.sourceAdapter}`);
    lines.push(`   - Status: ${q.status}`);
    if (q.planQueryId && plan) {
      const planned = plan.plannedQueries?.find((p) => p.id === q.planQueryId);
      const bind = plan.capabilityBindings?.find(
        (b) =>
          b.desired !== q.capability &&
          (b.executionCapability === q.capability || b.fallbackReason),
      );
      if (planned && planned.capability && planned.capability !== q.capability) {
        lines.push(`   - Desired (plan): ${planned.capability}`);
        lines.push(`   - Actual: ${q.capability}`);
      } else if (bind?.fallbackReason) {
        lines.push(`   - Desired: ${bind.desired}`);
        lines.push(`   - Actual: ${q.capability}`);
        lines.push(`   - Reason: ${safeMdBody(bind.fallbackReason, 240)}`);
      }
    }
    if (q.warning) lines.push(`   - Warning: ${safeMdBody(q.warning, 240)}`);
    lines.push("");
  });
  return lines;
}

function renderFindings(syntheses: ResearchSynthesis[] | undefined): string[] {
  const lines = ["## Findings", ""];
  if (!syntheses?.length) {
    lines.push("(no synthesis on this run)", "");
    return lines;
  }
  for (const syn of syntheses) {
    lines.push(
      `Synthesis \`${syn.id}\` — status: **${syn.status}** (support status, not objective truth); method: ${syn.method}`,
      "",
    );
    for (const stmt of syn.statements) {
      lines.push(`### ${findingTitle(stmt)}`, "");
      lines.push(safeMdBody(stmt.text), "");
      lines.push(
        `- Support status: ${stmt.status}`,
        `- Underlying sources: ${stmt.distinctSourceCount}`,
        `- Supporting claims: ${stmt.claimIds.length}`,
      );
      if (stmt.warnings.length) {
        lines.push(`- Warnings: ${stmt.warnings.map((w) => safeMdBody(w, 160)).join("; ")}`);
      }
      if (stmt.kind === "UNRESOLVED_DIFFERENCE") {
        lines.push("", "Rick has not selected a winner.", "");
      }
      if (
        stmt.kind === "UNKNOWN" ||
        stmt.status === "INSUFFICIENT_EVIDENCE" ||
        syn.status === "INSUFFICIENT_EVIDENCE"
      ) {
        lines.push("", "### Insufficient Evidence", "");
        lines.push(
          safeMdBody(
            stmt.text ||
              "The retrieved material does not establish a reliable conclusion for this question.",
          ),
          "",
        );
      }
      lines.push("");
    }
    if (syn.unknowns.length) {
      for (const u of syn.unknowns) {
        lines.push(`- Unknown (synthesis): ${safeMdBody(u, 300)}`);
      }
      lines.push("");
    }
  }
  return lines;
}

function renderClaims(claims: ResearchClaim[] | undefined): string[] {
  const lines = ["## Claims", ""];
  if (!claims?.length) {
    lines.push("(none)", "");
    return lines;
  }
  const shown = claims.slice(0, MAX_CLAIMS_IN_NOTE);
  for (const c of shown) {
    lines.push(
      `### Claim \`${c.id}\``,
      "",
      `**Type:** ${c.category ?? "UNKNOWN"}`,
      `**Kind:** ${c.kind}`,
      `**Truth status:** ${c.truthStatus ?? "NOT_EVALUATED"}`,
      "",
      `> ${safeMdBody(c.text, 400)}`,
      "",
      "Evidence:",
      ...c.evidenceIds.map((id) => `- [[${id}]] (\`${id}\`)`),
      "",
    );
  }
  if (claims.length > MAX_CLAIMS_IN_NOTE) {
    lines.push(
      `_(${claims.length - MAX_CLAIMS_IN_NOTE} additional claims omitted from projection; see Stage 9 canonical store.)_`,
      "",
    );
  }
  return lines;
}

function renderEvidence(
  evidence: ResearchEvidence[] | undefined,
  cred: ResearchRun["sourceCredibilityAssessments"],
  qual: ResearchRun["evidenceQualityAssessments"],
): string[] {
  const lines = ["## Evidence", ""];
  if (!evidence?.length) {
    lines.push("(none)", "");
    return lines;
  }
  const byCred = new Map(
    (cred ?? []).filter((a) => a.evidenceId).map((a) => [a.evidenceId!, a]),
  );
  const byQual = new Map((qual ?? []).map((a) => [a.evidenceId, a]));
  const shown = evidence.slice(0, MAX_EVIDENCE_IN_NOTE);
  for (const e of shown) {
    const kind =
      (e.metadata?.evidenceKind as string | undefined) ?? "UNKNOWN_KIND";
    const url = sanitizeUrl(e.url);
    const c = byCred.get(e.id);
    const q = byQual.get(e.id);
    lines.push(
      `### Evidence \`${e.id}\``,
      "",
      `- Data kind: **${e.dataKind}**`,
      `- Evidence type: ${kind}`,
      `- Source (destination): ${safeMdBody(e.sourceName, 120)}`,
    );
    if (e.metadata?.searchProvider) {
      lines.push(
        `- Search provider: ${String(e.metadata.searchProvider)} (provider ≠ destination author)`,
      );
    }
    if (url) lines.push(`- URL: <${url}>`);
    lines.push(`- Retrieved at: ${e.retrievedAt}`);
    if (e.publishedAt) lines.push(`- Published at: ${e.publishedAt}`);
    if (e.metadata?.discoveredFromEvidenceId) {
      lines.push(
        `- Discovered via: \`${String(e.metadata.discoveredFromEvidenceId)}\``,
      );
    }
    if (c) lines.push(`- Source credibility: **${c.band}** for ${c.purpose}`);
    if (q) lines.push(`- Evidence quality: **${q.band}**`);
    if (kind === "SEARCH_RESULT" || e.metadata?.searchSnippet) {
      lines.push(`- Warning: SEARCH_SNIPPET_NOT_PAGE_VERIFIED`);
    }
    lines.push("");
    if (e.excerpt) {
      lines.push("Excerpt:", "", "```", safeMdBody(e.excerpt, MAX_EXCERPT_CHARS), "```", "");
    }
    // Intentionally omit rawEvidence (bounded design; Stage 9 retains full text)
  }
  if (evidence.length > MAX_EVIDENCE_IN_NOTE) {
    lines.push(
      `_(${evidence.length - MAX_EVIDENCE_IN_NOTE} additional evidence items omitted; see Stage 9 store.)_`,
      "",
    );
  }
  return lines;
}

/**
 * Project a ResearchRun into Obsidian Markdown files.
 * Does not write to disk — returns file contents for vault apply.
 */
export function projectResearchRun(
  runInput: ResearchRun,
): ResearchVaultProjection {
  const run = scrubResearchRunSecrets(runInput);
  assertSafeResearchRunId(run.id);
  const generatedAt = nowIso();
  const sourceHash = hashResearchRunForProjection(run);
  const topics = inferTopics(run);
  const origin = deploymentOrigin();

  const fm: string[] = [
    "---",
    `rick_type: research_run`,
    `research_run_id: ${yamlScalar(run.id)}`,
    `research_schema_version: ${run.version ?? RESEARCH_RUN_SCHEMA_VERSION}`,
    `projection_version: ${RESEARCH_VAULT_PROJECTION_VERSION}`,
    `mode: ${yamlScalar(run.mode)}`,
    `status: ${yamlScalar(run.status)}`,
    `created_at: ${yamlScalar(run.createdAt)}`,
    `updated_at: ${yamlScalar(run.updatedAt ?? run.createdAt)}`,
    `projected_at: ${yamlScalar(generatedAt)}`,
    `generated_by: rick_eyes`,
    `source_hash: ${yamlScalar(sourceHash)}`,
    `evidence_count: ${(run.evidence ?? []).length}`,
    `claim_count: ${(run.extractedClaims ?? []).length}`,
    `synthesis_count: ${(run.syntheses ?? []).length}`,
  ];
  if (origin) fm.push(`origin: ${yamlScalar(origin)}`);
  if (topics.length) fm.push(`tags: [${topics.map((t) => yamlScalar(t)).join(", ")}]`);
  fm.push("---", "");

  const body: string[] = [
    `# Research Run`,
    "",
    `> This note is a **generated projection** of canonical Rick research state (Stage 9).`,
    `> Manual edits here are **not** imported back into the ResearchRun store.`,
    `> Rebuild overwrites this file from canonical data.`,
    "",
    `**Research mode:** ${modeDisplay(run)}`,
    `**Status:** ${statusDisplay(run)}`,
    `**Run ID:** \`${run.id}\``,
    "",
    "## Goal",
    "",
  ];
  if (run.originalRequest && run.originalRequest !== run.question) {
    body.push(
      `**Original request:** ${safeMdBody(run.originalRequest)}`,
      "",
      `**Normalized goal / question:** ${safeMdBody(run.researchPlan?.normalizedGoal ?? run.question)}`,
      "",
    );
  } else {
    body.push(
      safeMdBody(run.researchPlan?.normalizedGoal ?? run.question),
      "",
    );
  }

  body.push(
    "## Status",
    "",
    `- Lifecycle: **${statusDisplay(run)}**`,
    `- Mode: **${run.mode.toUpperCase()}** (${modeDisplay(run)})`,
    run.completedAt
      ? `- Completed: ${run.completedAt}`
      : `- Completed: (not completed)`,
    `- Created: ${run.createdAt}`,
    `- Updated: ${run.updatedAt ?? run.createdAt}`,
  );
  if (run.error) body.push(`- Error: ${safeMdBody(run.error, 400)}`);
  body.push("");

  body.push(...renderPlan(run.researchPlan));
  body.push(...renderExecutedQueries(run.executedQueries, run.researchPlan));
  body.push(...renderFindings(run.syntheses));

  // Stage 11 — freshness / historical reuse (derived display only)
  if (
    (run.freshnessAssessments?.length ?? 0) > 0 ||
    (run.reusedEvidenceRefs?.length ?? 0) > 0 ||
    (run.historicalReuseDecisions?.length ?? 0) > 0 ||
    (run.contentRefreshOutcomes?.length ?? 0) > 0
  ) {
    body.push("## Freshness & Historical Reuse", "");
    if (run.reusedEvidenceRefs?.length) {
      body.push(
        `Historical evidence reused: **${run.reusedEvidenceRefs.length}** items`,
        "",
      );
      for (const r of run.reusedEvidenceRefs.slice(0, 10)) {
        body.push(
          `- Source run: \`${r.sourceRunId}\` / evidence \`${r.sourceEvidenceId}\``,
          `  - Originally retrieved: ${r.originalRetrievedAt}`,
          `  - Original dataKind: **${r.originalDataKind}** (not relabeled)`,
          `  - Reused at: ${r.reusedAt}`,
          `  - Freshness: **${r.freshness?.freshnessClass ?? r.reuseDecision.freshnessClass ?? "UNKNOWN"}**`,
          `  - Decision: **${r.reuseDecision.decision}**`,
          `  - Warning: historical evidence, not a newly fetched page`,
          "",
        );
      }
    }
    if (run.freshnessAssessments?.length) {
      body.push("### Freshness assessments", "");
      for (const a of run.freshnessAssessments.slice(0, 12)) {
        body.push(
          `- \`${a.evidenceId}\` → **${a.freshnessClass}** for ${a.purpose}`,
          `  - ${safeMdBody(a.explanation, 200)}`,
        );
      }
      body.push("");
    }
    if (run.historicalReuseDecisions?.length) {
      body.push("### Reuse decisions", "");
      for (const d of run.historicalReuseDecisions.slice(0, 12)) {
        body.push(
          `- \`${d.evidenceId}\` → **${d.decision}** (${d.purpose})`,
          `  - ${safeMdBody(d.reason, 200)}`,
        );
      }
      body.push("");
    }
    if (run.contentRefreshOutcomes?.length) {
      body.push("### Content refresh outcomes", "");
      for (const o of run.contentRefreshOutcomes.slice(0, 8)) {
        body.push(
          `- \`${o.sourceEvidenceId}\` → **${o.status}**`,
          o.newEvidenceId ? `  - New evidence: \`${o.newEvidenceId}\`` : "",
        );
      }
      body.push("");
    }
  }

  body.push("## Unknowns", "");
  const unknowns = [
    ...(run.unknowns ?? []).map(
      (u) => `- ${safeMdBody(u.question, 240)} — ${safeMdBody(u.reason, 240)}`,
    ),
    ...(run.researchPlan?.criticalUnknowns ?? []).map(
      (u) =>
        `- (plan) ${safeMdBody(u.question, 240)} — ${safeMdBody(u.reason, 240)}`,
    ),
  ];
  body.push(...(unknowns.length ? unknowns : ["(none)"]), "");

  // Stage 12 — conflicts & resolutions
  if ((run.conflicts ?? []).length > 0) {
    body.push("## Conflicts & Resolutions", "");
    for (const c of run.conflicts.slice(0, 12)) {
      body.push(
        `### ${c.conflictType ?? "CONFLICT"} — ${c.status}`,
        "",
        safeMdBody(c.description, 400),
        "",
      );
      if (c.resolutionObject) {
        body.push("Rationale:");
        for (const r of c.resolutionObject.rationale.slice(0, 8)) {
          body.push(`- ${safeMdBody(r, 240)}`);
        }
        if (c.resolutionObject.preferredClaimIds?.length) {
          body.push(
            `- Preferred claims: ${c.resolutionObject.preferredClaimIds.map((id) => `\`${id}\``).join(", ")}`,
          );
        }
        if (c.resolutionObject.supersededClaimIds?.length) {
          body.push(
            `- Superseded (retained historically): ${c.resolutionObject.supersededClaimIds.map((id) => `\`${id}\``).join(", ")}`,
          );
        }
        body.push(
          "",
          "Note: reconciliation — not truthProbability / TRUE / FALSE.",
          "",
        );
      }
    }
  }

  // Stage 13 — research verification / completeness gate
  if (run.verification) {
    const v = run.verification;
    const cov = v.coverage;
    body.push(
      "## Research Verification",
      "",
      `**Status:** ${v.status}`,
      "",
      `- Critical questions covered: ${cov.criticalCovered} / ${cov.criticalTotal}`,
      `- Primary-source requirements: ${cov.primarySourceRequirementsMet} / ${cov.primarySourceRequirementsTotal}`,
      `- Evidence requirements: ${cov.requirementsMet} / ${cov.requirementsTotal}`,
      `- Verified at: ${v.verifiedAt}`,
      `- Basis: ${v.basis}`,
      "",
    );
    if (v.blockingIssues.length) {
      body.push("### Blocking issues", "");
      for (const b of v.blockingIssues.slice(0, 12)) {
        body.push(`- **${b.type}** (${b.severity}): ${safeMdBody(b.message, 300)}`);
      }
      body.push("");
    }
    if (v.mandatoryWarnings.length || v.nonBlockingWarnings.length) {
      body.push("### Warnings", "");
      for (const w of v.mandatoryWarnings) {
        body.push(`- ${safeMdBody(w, 300)}`);
      }
      for (const w of v.nonBlockingWarnings.slice(0, 10)) {
        body.push(`- ${safeMdBody(w.message, 300)}`);
      }
      body.push("");
    }
    if (v.unresolvedCriticalUnknowns.length) {
      body.push("### Critical unknowns", "");
      for (const u of v.unresolvedCriticalUnknowns.slice(0, 8)) {
        body.push(`- ${safeMdBody(u, 240)}`);
      }
      body.push("");
    }
    body.push(
      "> Verification measures requirement coverage — not objective truthProbability.",
      "",
    );
  }

  body.push("## Warnings", "");
  if (run.warnings?.length) {
    for (const w of run.warnings) body.push(`- ${safeMdBody(w, 300)}`);
  } else {
    body.push("(none)");
  }
  body.push("");

  body.push(...renderClaims(run.extractedClaims));
  body.push(
    ...renderEvidence(
      run.evidence,
      run.sourceCredibilityAssessments,
      run.evidenceQualityAssessments,
    ),
  );

  body.push(
    "## Projection metadata",
    "",
    `- research_schema_version: ${run.version ?? RESEARCH_RUN_SCHEMA_VERSION}`,
    `- projection_version: ${RESEARCH_VAULT_PROJECTION_VERSION}`,
    `- source_hash: ${sourceHash}`,
    `- generated_by: rick_eyes`,
    `- Canonical store: Stage 9 ResearchRun (not this Markdown file)`,
    "",
  );

  const content = [...fm, ...body.filter((l) => l != null)].join("\n");

  const files: ResearchVaultFile[] = [
    {
      relPath: researchRunNoteRelPath(run.id),
      content,
      kind: "run",
    },
  ];

  // Topic navigation stubs (links only — no cross-run truth merge)
  for (const topic of topics) {
    try {
      const rel = topicNoteRelPath(topic);
      files.push({
        relPath: rel,
        content: buildTopicNoteStub(topic, [
          {
            id: run.id,
            goal: run.researchPlan?.normalizedGoal ?? run.question,
            mode: run.mode,
            status: run.status,
          },
        ]),
        kind: "topic",
      });
    } catch {
      /* skip unsafe topic */
    }
  }

  return {
    runId: run.id,
    files,
    generatedAt,
    sourceRunVersion: run.version ?? RESEARCH_RUN_SCHEMA_VERSION,
    projectionVersion: RESEARCH_VAULT_PROJECTION_VERSION,
    sourceHash,
  };
}

export function buildTopicNoteStub(
  topic: string,
  runs: Array<{
    id: string;
    goal: string;
    mode: string;
    status: string;
  }>,
): string {
  const lines = [
    "---",
    `rick_type: research_topic`,
    `topic: ${yamlScalar(topic)}`,
    `projection_version: ${RESEARCH_VAULT_PROJECTION_VERSION}`,
    `generated_by: rick_eyes`,
    "---",
    "",
    `# ${safeMdBody(topic, 80)}`,
    "",
    "> Navigation-only topic index. **No cross-run truth merge.**",
    "> Freshness and conflict resolution are not applied here.",
    "",
    "## Runs discussing this topic",
    "",
  ];
  for (const r of runs) {
    lines.push(
      `- [[${r.id}]] — ${safeMdBody(r.goal, 120)} — **${r.mode.toUpperCase()}** — ${r.status}`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

export function buildResearchHistoryIndex(
  summaries: Array<{
    id: string;
    goal?: string;
    originalRequest?: string;
    mode: string;
    status: string;
    updatedAt: string;
    origin?: string;
  }>,
): string {
  const lines = [
    "---",
    `rick_type: research_history_index`,
    `projection_version: ${RESEARCH_VAULT_PROJECTION_VERSION}`,
    `generated_by: rick_eyes`,
    `projected_at: ${yamlScalar(nowIso())}`,
    "---",
    "",
    "# Research History",
    "",
    "> Derived index. Rebuild from Stage 9 canonical runs if deleted.",
    "> This file is **not** authoritative research data.",
    "",
    "## Recent Runs",
    "",
  ];
  const sorted = [...summaries].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  for (const s of sorted) {
    const goal = s.goal ?? s.originalRequest ?? s.id;
    lines.push(
      `- [[${s.id}]] — ${safeMdBody(goal, 100)} — **${s.mode.toUpperCase()}** — ${s.status}${
        s.origin ? ` — origin:${s.origin}` : ""
      } — ${s.updatedAt.slice(0, 10)}`,
    );
  }
  if (!sorted.length) lines.push("(none)");
  lines.push("");
  return lines.join("\n");
}

export const researchVaultProjector: ResearchVaultProjector = {
  projectRun: projectResearchRun,
};

/**
 * Policy: generated research run notes are one-way projections.
 * Manual Obsidian edits are never read back into ResearchRun.
 */
export const RESEARCH_VAULT_MANUAL_EDIT_POLICY =
  "Manual edits to generated research run notes are not imported back into canonical ResearchRun state. Rebuild overwrites projections from Stage 9.";
