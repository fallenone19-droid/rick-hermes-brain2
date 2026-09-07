/**
 * Stage 7 — deterministic multi-source evidence-backed synthesis.
 * Organizes and summarizes claims; does NOT determine truth or pick winners.
 */
import type {
  ClaimCategory,
  ResearchClaim,
  ResearchDataKind,
  ResearchEvidence,
  ResearchSynthesis,
  SourceCredibilityAssessment,
  SynthesizedStatement,
  SynthesisContext,
  SynthesisStatus,
  EvidenceQualityAssessment,
} from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import { normalizeResearchSynthesis } from "@/lib/rick-research/normalize";
import {
  extractMaterialNumbers,
  statementSupportedByClaims,
  validateSynthesizedStatement,
} from "@/lib/rick-research/synthesis/support";

function hostOf(ev?: ResearchEvidence): string {
  if (!ev) return "unknown";
  try {
    if (ev.url) return new URL(ev.url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    /* ignore */
  }
  return (ev.sourceName || "unknown").toLowerCase();
}

/** Provenance key: search snippet + page of same URL collapse to one source. */
export function provenanceKey(
  ev: ResearchEvidence,
  byId: Map<string, ResearchEvidence>,
): string {
  let url = ev.url ?? "";
  const kind = ev.metadata?.evidenceKind;
  if (kind === "PAGE_CONTENT") {
    const from = ev.metadata?.discoveredFromEvidenceId;
    if (typeof from === "string" && byId.has(from)) {
      const parent = byId.get(from)!;
      url = ev.url || parent.url || url;
    }
  }
  try {
    if (url) {
      const u = new URL(url);
      return `url:${u.hostname.replace(/^www\./, "").toLowerCase()}${u.pathname.replace(/\/$/, "")}`;
    }
  } catch {
    /* ignore */
  }
  return `src:${hostOf(ev)}:${ev.id}`;
}

export function countDistinctSources(
  evidenceIds: string[],
  byId: Map<string, ResearchEvidence>,
): {
  distinctEvidenceCount: number;
  distinctSourceCount: number;
  distinctPublisherCount: number;
} {
  const uniqueEv = [...new Set(evidenceIds)].filter((id) => byId.has(id));
  const provenances = new Set(
    uniqueEv.map((id) => provenanceKey(byId.get(id)!, byId)),
  );
  const pubs = new Set(uniqueEv.map((id) => hostOf(byId.get(id)!)));
  return {
    distinctEvidenceCount: uniqueEv.length,
    distinctSourceCount: provenances.size,
    distinctPublisherCount: pubs.size,
  };
}

function claimNormKey(c: ResearchClaim): string {
  const nums = extractMaterialNumbers(c.text).sort().join(",");
  const cat = c.category ?? "UNKNOWN";
  const text = c.text
    .toLowerCase()
    .replace(/[^a-z0-9%$]/g, " ")
    .replace(
      /\b(the|a|an|is|are|of|to|for|per|month|monthly|source|states|reports|one|user|seller)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (nums) return `${cat}|num:${nums}`;
  if (cat === "CUSTOMER_PAIN" || cat === "OPINION") {
    const theme = text
      .split(" ")
      .filter((w) => w.length > 4)
      .slice(0, 6)
      .join(" ");
    return `${cat}|theme:${theme || text.slice(0, 40)}`;
  }
  return `${cat}|t:${text.slice(0, 80)}`;
}

function evidenceIdsForClaims(claims: ResearchClaim[]): string[] {
  return [...new Set(claims.flatMap((c) => c.evidenceIds))];
}

function dataKindsForEvidence(
  evidenceIds: string[],
  byId: Map<string, ResearchEvidence>,
): ResearchDataKind[] {
  return [
    ...new Set(
      evidenceIds
        .map((id) => byId.get(id)?.dataKind)
        .filter((k): k is ResearchDataKind => !!k),
    ),
  ];
}

function isFixtureBacked(
  claim: ResearchClaim,
  byId: Map<string, ResearchEvidence>,
): boolean {
  return claim.evidenceIds.some((id) => byId.get(id)?.dataKind === "FIXTURE");
}

function isSearchOnly(
  claim: ResearchClaim,
  byId: Map<string, ResearchEvidence>,
  quality?: EvidenceQualityAssessment[],
): boolean {
  const evs = claim.evidenceIds.map((id) => byId.get(id)).filter(Boolean);
  if (
    evs.every(
      (e) =>
        e!.metadata?.evidenceKind === "SEARCH_RESULT" ||
        (!e!.rawEvidence && !!e!.metadata?.searchProvider),
    )
  ) {
    return true;
  }
  if (quality) {
    return claim.evidenceIds.every((id) =>
      quality.some(
        (q) =>
          q.evidenceId === id &&
          q.warnings.some((w) => w.includes("SEARCH_SNIPPET_NOT_PAGE_VERIFIED")),
      ),
    );
  }
  return false;
}

function makeStatement(opts: {
  text: string;
  kind: SynthesizedStatement["kind"];
  claims: ResearchClaim[];
  evidenceById: Map<string, ResearchEvidence>;
  status: SynthesisStatus;
  warnings?: string[];
  metadata?: Record<string, unknown>;
}): SynthesizedStatement | null {
  const evidenceIds = evidenceIdsForClaims(opts.claims);
  const counts = countDistinctSources(evidenceIds, opts.evidenceById);
  if (opts.kind !== "UNKNOWN") {
    const support = statementSupportedByClaims(
      opts.text,
      opts.kind,
      opts.claims,
    );
    if (!support.ok) return null;
    if (!opts.claims.length || !evidenceIds.length) return null;
  }
  return {
    id: newResearchId("stmt"),
    text: opts.text,
    kind: opts.kind,
    claimIds: opts.claims.map((c) => c.id),
    evidenceIds,
    sourceCount: counts.distinctSourceCount,
    distinctEvidenceCount: counts.distinctEvidenceCount,
    distinctSourceCount: counts.distinctSourceCount,
    distinctPublisherCount: counts.distinctPublisherCount,
    warnings: opts.warnings ?? [],
    status: opts.status,
    createdAt: nowIso(),
    metadata: opts.metadata,
  };
}

function attributionPrefix(
  claims: ResearchClaim[],
  evidenceById: Map<string, ResearchEvidence>,
  credibility?: SourceCredibilityAssessment[],
): string {
  const classes = new Set<string>();
  for (const c of claims) {
    for (const eid of c.evidenceIds) {
      const cred = credibility?.find((a) => a.evidenceId === eid);
      if (cred) classes.add(cred.sourceClass);
      else {
        const host = hostOf(evidenceById.get(eid));
        if (host.includes("reddit") || host.includes("forum")) {
          classes.add("FORUM");
        } else classes.add("UNKNOWN");
      }
    }
  }
  if (
    [...classes].every((c) => c === "PRIMARY_OFFICIAL" || c === "GOVERNMENT")
  ) {
    return "Official documentation reports";
  }
  if (
    [...classes].some((c) => c === "FORUM" || c === "COMMUNITY" || c === "SOCIAL")
  ) {
    return "Retrieved community discussions describe";
  }
  if ([...classes].some((c) => c === "COMPANY")) {
    return "Retrieved company / product sources report";
  }
  return "Retrieved sources report";
}

function countWords(n: number): string {
  const words = [
    "Zero",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
  ];
  return words[n] ?? String(n);
}

function buildNumericGroupStatement(
  claims: ResearchClaim[],
  evidenceById: Map<string, ResearchEvidence>,
  credibility?: SourceCredibilityAssessment[],
): SynthesizedStatement | null {
  const numSets = claims.map((c) =>
    extractMaterialNumbers(c.text).sort().join("|"),
  );
  const unique = [...new Set(numSets.filter(Boolean))];
  const cat = claims[0]?.category;
  const prefix = attributionPrefix(claims, evidenceById, credibility);
  const nSources = countDistinctSources(
    evidenceIdsForClaims(claims),
    evidenceById,
  ).distinctSourceCount;

  // Preserve temporal qualifiers when present on all claims
  const temporal = claims
    .map((c) => {
      const m = c.text.match(
        /\b(as of|effective|currently|in|through)\s+([A-Za-z]+ \d{1,2},?\s*\d{4}|\d{4}|Q[1-4]\s*\d{4}|[A-Za-z]+ \d{4})/i,
      );
      return m ? m[0] : null;
    })
    .filter(Boolean);
  const sharedTemporal =
    temporal.length === claims.length &&
    new Set(temporal.map((t) => t!.toLowerCase())).size === 1
      ? temporal[0]
      : temporal.length === 1 && claims.length === 1
        ? temporal[0]
        : null;

  // Forecasts with comparable year → range SUMMARY (not averaged current size)
  if (cat === "FORECAST") {
    const years = [
      ...new Set(claims.flatMap((c) => c.text.match(/20\d{2}/g) ?? [])),
    ];
    const allNums = [
      ...new Set(claims.flatMap((c) => extractMaterialNumbers(c.text))),
    ];
    if (years.length <= 1 && allNums.length >= 2) {
      const year = years[0] ?? "the stated year";
      return makeStatement({
        text: `Retrieved forecasts place the ${year} market projection between ${allNums[0]} and ${allNums[allNums.length - 1]}.`,
        kind: "SUMMARY",
        claims,
        evidenceById,
        status: nSources >= 2 ? "SUPPORTED" : "LIMITED",
        warnings: ["FORECAST — not current market size"],
      });
    }
    if (allNums.length === 1) {
      const year = years[0] ?? "the stated year";
      return makeStatement({
        text: `Retrieved forecasts report a ${year} market projection of ${allNums[0]}; language remains forecast/uncertain where present in sources.`,
        kind: "SUMMARY",
        claims,
        evidenceById,
        status: nSources >= 2 ? "SUPPORTED" : "LIMITED",
        warnings: ["FORECAST — not current market size"],
      });
    }
    return makeStatement({
      text: `The forecasts differ and have not yet been normalized for scope or methodology.`,
      kind: "UNRESOLVED_DIFFERENCE",
      claims,
      evidenceById,
      status: "UNRESOLVED",
      warnings: ["FORECAST scope/methodology not reconciled"],
    });
  }

  if (unique.length > 1) {
    const display = unique
      .map((u) => u.split("|").filter(Boolean).join(", "))
      .join("; ");
    return makeStatement({
      text: `${prefix} differing figures (${display}). Rick has not selected a winner.`,
      kind: "UNRESOLVED_DIFFERENCE",
      claims,
      evidenceById,
      status: "UNRESOLVED",
      warnings: [
        "UNRESOLVED_DIFFERENCE — figures not averaged or winner-selected (Stage 12)",
      ],
      metadata: { figures: unique },
    });
  }

  const nums = unique[0]?.split("|").filter(Boolean) ?? [];
  const value = nums.join(", ") || claims[0]!.text;
  const howMany =
    nSources >= 2
      ? `${countWords(nSources)} retrieved sources report`
      : "A retrieved source reports";
  const temporalBit = sharedTemporal ? ` (${sharedTemporal})` : "";
  return makeStatement({
    text: `${howMany} ${value}${cat === "PRICE" ? " (pricing)" : ""}${temporalBit}.`,
    kind: nSources >= 2 ? "REPORTED_PATTERN" : "SUMMARY",
    claims,
    evidenceById,
    status: nSources >= 2 ? "SUPPORTED" : "LIMITED",
  });
}

function buildPainStatement(
  claims: ResearchClaim[],
  evidenceById: Map<string, ResearchEvidence>,
): SynthesizedStatement | null {
  const counts = countDistinctSources(
    evidenceIdsForClaims(claims),
    evidenceById,
  );
  const n = Math.max(counts.distinctSourceCount, claims.length);
  const label =
    n >= 3 ? "Several retrieved seller reports" : "Retrieved seller reports";
  const words = claims
    .flatMap((c) =>
      c.text
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length > 4),
    )
    .filter(
      (w) =>
        !["reports", "seller", "sellers", "their", "about", "every"].includes(
          w,
        ),
    );
  const freq = new Map<string, number>();
  for (const w of words) freq.set(w, (freq.get(w) ?? 0) + 1);
  const top = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([w]) => w);
  const theme =
    top.length >= 2
      ? top.slice(0, 3).join(" / ")
      : "the reported workload issue";

  return makeStatement({
    text: `${label} describe ${theme} as a recurring pain point.`,
    kind: "REPORTED_PATTERN",
    claims,
    evidenceById,
    status: counts.distinctSourceCount >= 2 ? "SUPPORTED" : "LIMITED",
    warnings: [
      "Community evidence is anecdotal and does not establish population prevalence.",
    ],
  });
}

function buildPainInference(
  claims: ResearchClaim[],
  evidenceById: Map<string, ResearchEvidence>,
): SynthesizedStatement | null {
  if (claims.length < 2) return null;
  return makeStatement({
    text: "The reported repetitive customer support workload described across these claims may present an automation opportunity.",
    kind: "SUPPORTED_INFERENCE",
    claims,
    evidenceById,
    status: "LIMITED",
    warnings: [
      "SUPPORTED_INFERENCE — not a source-reported fact; not a business recommendation or revenue projection.",
    ],
    metadata: { inferenceKind: "inferred" },
  });
}

function detectInsufficient(
  query: string | undefined,
  claims: ResearchClaim[],
  evidenceById: Map<string, ResearchEvidence>,
): SynthesizedStatement | null {
  if (!query?.trim()) return null;
  const q = query.toLowerCase();
  const wantsAverage =
    /\b(average|percent|percentage|how many|what percentage|profit margin|earnings)\b/i.test(
      q,
    );
  if (!wantsAverage) return null;

  const hasRepresentative = claims.some(
    (c) =>
      c.category === "NUMBER" &&
      /\b(survey|percent|% of|average)\b/i.test(c.text),
  );
  const onlyAnecdotes =
    claims.length > 0 &&
    claims.every(
      (c) =>
        c.category === "CUSTOMER_PAIN" ||
        c.category === "OPINION" ||
        /\bone (user|seller) reports/i.test(c.text),
    );

  if (
    wantsAverage &&
    (onlyAnecdotes || (!hasRepresentative && claims.length <= 3))
  ) {
    const evIds = evidenceIdsForClaims(claims);
    const counts = countDistinctSources(evIds, evidenceById);
    return {
      id: newResearchId("stmt"),
      text: "The retrieved material does not establish a reliable quantitative average or population percentage for this question.",
      kind: "UNKNOWN",
      claimIds: claims.map((c) => c.id),
      evidenceIds: evIds,
      sourceCount: counts.distinctSourceCount,
      distinctEvidenceCount: counts.distinctEvidenceCount,
      distinctSourceCount: counts.distinctSourceCount,
      distinctPublisherCount: counts.distinctPublisherCount,
      warnings: ["INSUFFICIENT_EVIDENCE"],
      status: "INSUFFICIENT_EVIDENCE",
      createdAt: nowIso(),
    };
  }
  return null;
}

export function filterClaimsForSynthesis(
  claims: ResearchClaim[],
  ctx: SynthesisContext,
  evidenceById: Map<string, ResearchEvidence>,
): { claims: ResearchClaim[]; warnings: string[] } {
  const warnings: string[] = [];
  if (ctx.mode === "live" && !ctx.allowFixtureInLive) {
    const kept: ResearchClaim[] = [];
    let blocked = 0;
    for (const c of claims) {
      if (isFixtureBacked(c, evidenceById)) {
        blocked += 1;
        continue;
      }
      kept.push(c);
    }
    if (blocked > 0) {
      warnings.push(
        `FIXTURE_CONTAMINATION_BLOCKED — excluded ${blocked} fixture-backed claim(s) from live synthesis`,
      );
    }
    return { claims: kept, warnings };
  }
  return { claims: [...claims], warnings };
}

function attachSupportWarnings(
  stmt: SynthesizedStatement,
  claims: ResearchClaim[],
  evidenceById: Map<string, ResearchEvidence>,
  ctx: SynthesisContext,
): void {
  if (
    claims.every((c) => isSearchOnly(c, evidenceById, ctx.evidenceQuality))
  ) {
    stmt.warnings.push(
      "Support is based only on search snippets; source pages were not verified.",
    );
    if (stmt.status === "SUPPORTED") stmt.status = "LIMITED";
  }
  if (claims.some((c) => (c.extractionConfidence?.value ?? 1) < 0.6)) {
    stmt.warnings.push(
      "One or more supporting claims have weak extraction confidence.",
    );
  }
  const bands = new Set(
    claims
      .flatMap((c) =>
        c.evidenceIds.map(
          (id) =>
            ctx.sourceCredibility?.find((a) => a.evidenceId === id)?.band,
        ),
      )
      .filter(Boolean),
  );
  if (bands.has("HIGH") && (bands.has("LOW") || bands.has("UNKNOWN"))) {
    stmt.warnings.push(
      "Mixed source credibility among supporting evidence — not averaged into truth.",
    );
  }
  if (
    ctx.purpose === "POLICY" ||
    claims.some((c) => c.category === "POLICY")
  ) {
    const classes = claims.flatMap((c) =>
      c.evidenceIds.map(
        (id) =>
          ctx.sourceCredibility?.find((a) => a.evidenceId === id)?.sourceClass,
      ),
    );
    if (
      classes.includes("PRIMARY_OFFICIAL") &&
      classes.some((c) => c === "FORUM" || c === "COMMUNITY")
    ) {
      stmt.warnings.push(
        "Official documentation and community discussion are not equivalent evidence for POLICY.",
      );
    }
  }
}

/**
 * Deterministic synthesis from Stage 6 claims.
 * Does not mutate claims or evidence.
 */
export function synthesizeFromClaims(
  claims: ResearchClaim[],
  ctx: SynthesisContext,
): ResearchSynthesis {
  const evidenceById = new Map(ctx.evidence.map((e) => [e.id, e]));
  const claimsById = new Map(claims.map((c) => [c.id, c]));
  const warnings: string[] = [];
  const unknowns: string[] = [];

  const filtered = filterClaimsForSynthesis(claims, ctx, evidenceById);
  warnings.push(...filtered.warnings);
  const usable = filtered.claims;
  const statements: SynthesizedStatement[] = [];

  const queryWantsQty =
    /\b(average|percent|percentage|earnings|profit margin)\b/i.test(
      ctx.query ?? "",
    );

  if (!usable.length) {
    statements.push({
      id: newResearchId("stmt"),
      text: "No usable claims were available for synthesis.",
      kind: "UNKNOWN",
      claimIds: [],
      evidenceIds: [],
      sourceCount: 0,
      distinctEvidenceCount: 0,
      distinctSourceCount: 0,
      warnings: ["INSUFFICIENT_EVIDENCE"],
      status: "INSUFFICIENT_EVIDENCE",
      createdAt: nowIso(),
    });
    unknowns.push("No usable claims for synthesis");
  } else {
    const insuff = detectInsufficient(ctx.query, usable, evidenceById);
    if (insuff && queryWantsQty) {
      statements.push(insuff);
      unknowns.push(insuff.text);
    }

    const groups = new Map<string, ResearchClaim[]>();
    for (const c of usable) {
      const key = claimNormKey(c);
      const list = groups.get(key) ?? [];
      list.push(c);
      groups.set(key, list);
    }

    const numericCats = new Set<ClaimCategory>([
      "PRICE",
      "NUMBER",
      "MARKET",
      "FORECAST",
    ]);
    const byCat = new Map<string, ResearchClaim[]>();
    for (const c of usable) {
      if (!c.category || !numericCats.has(c.category)) continue;
      const list = byCat.get(c.category) ?? [];
      list.push(c);
      byCat.set(c.category, list);
    }

    const handled = new Set<string>();

    // Skip heavy grouping when query is insufficient-evidence quantitative
    if (!(insuff && queryWantsQty)) {
      for (const [, catClaims] of byCat) {
        const numKeys = new Set(
          catClaims.map((c) =>
            extractMaterialNumbers(c.text).sort().join("|"),
          ),
        );
        if (numKeys.size > 1 || catClaims[0]?.category === "FORECAST") {
          const stmt = buildNumericGroupStatement(
            catClaims,
            evidenceById,
            ctx.sourceCredibility,
          );
          if (stmt) {
            attachSupportWarnings(stmt, catClaims, evidenceById, ctx);
            const v = validateSynthesizedStatement(
              stmt,
              claimsById,
              evidenceById,
            );
            if (v.ok) {
              statements.push(stmt);
              for (const c of catClaims) handled.add(c.id);
            } else warnings.push(`VALIDATION_REJECTED: ${v.reason}`);
          }
        }
      }

      const painClaims = usable.filter(
        (c) =>
          c.category === "CUSTOMER_PAIN" ||
          /\bone (user|seller) reports/i.test(c.text),
      );
      if (painClaims.length >= 2 && !queryWantsQty) {
        const stmt = buildPainStatement(painClaims, evidenceById);
        if (stmt) {
          attachSupportWarnings(stmt, painClaims, evidenceById, ctx);
          const v = validateSynthesizedStatement(
            stmt,
            claimsById,
            evidenceById,
          );
          if (v.ok) {
            statements.push(stmt);
            for (const c of painClaims) handled.add(c.id);
            const inf = buildPainInference(painClaims, evidenceById);
            if (inf) {
              const vi = validateSynthesizedStatement(
                inf,
                claimsById,
                evidenceById,
              );
              if (vi.ok) statements.push(inf);
            }
          }
        }
      }

      for (const [, group] of groups) {
        if (group.every((c) => handled.has(c.id))) continue;
        const remaining = group.filter((c) => !handled.has(c.id));
        if (!remaining.length) continue;

        const nums = extractMaterialNumbers(remaining[0]!.text);
        let stmt: SynthesizedStatement | null = null;
        if (nums.length) {
          stmt = buildNumericGroupStatement(
            remaining,
            evidenceById,
            ctx.sourceCredibility,
          );
        } else if (
          remaining[0]?.category === "CUSTOMER_PAIN" ||
          remaining[0]?.category === "OPINION"
        ) {
          stmt = buildPainStatement(remaining, evidenceById);
        } else {
          const nSources = countDistinctSources(
            evidenceIdsForClaims(remaining),
            evidenceById,
          ).distinctSourceCount;
          const prefix = attributionPrefix(
            remaining,
            evidenceById,
            ctx.sourceCredibility,
          );
          const sample = remaining[0]!.text.replace(/\.$/, "");
          stmt = makeStatement({
            text:
              nSources >= 2
                ? `${countWords(nSources)} retrieved sources report similar claims (e.g. "${sample}").`
                : `${prefix}: ${sample}.`,
            kind: nSources >= 2 ? "REPORTED_PATTERN" : "SUMMARY",
            claims: remaining,
            evidenceById,
            status: nSources >= 2 ? "SUPPORTED" : "LIMITED",
          });
        }

        if (stmt) {
          attachSupportWarnings(stmt, remaining, evidenceById, ctx);
          const v = validateSynthesizedStatement(
            stmt,
            claimsById,
            evidenceById,
          );
          if (v.ok) {
            statements.push(stmt);
            for (const c of remaining) handled.add(c.id);
          } else warnings.push(`VALIDATION_REJECTED: ${v.reason}`);
        }
      }
    }
  }

  let status: SynthesisStatus = "SUPPORTED";
  if (
    statements.some((s) => s.status === "INSUFFICIENT_EVIDENCE") &&
    statements.every(
      (s) =>
        s.status === "INSUFFICIENT_EVIDENCE" || s.kind === "UNKNOWN",
    )
  ) {
    status = "INSUFFICIENT_EVIDENCE";
  } else if (statements.some((s) => s.status === "UNRESOLVED")) {
    status = "UNRESOLVED";
  } else if (
    !statements.length ||
    statements.every(
      (s) => s.status === "LIMITED" || s.status === "INSUFFICIENT_EVIDENCE",
    )
  ) {
    status = statements.length ? "LIMITED" : "INSUFFICIENT_EVIDENCE";
  }

  const sourceClaimIds = [...new Set(statements.flatMap((s) => s.claimIds))];
  const sourceEvidenceIds = [
    ...new Set(statements.flatMap((s) => s.evidenceIds)),
  ];
  const supportDataKinds = dataKindsForEvidence(
    sourceEvidenceIds,
    evidenceById,
  );

  return normalizeResearchSynthesis({
    runId: ctx.runId,
    query: ctx.query,
    purpose: ctx.purpose,
    statements,
    sourceClaimIds,
    sourceEvidenceIds,
    supportDataKinds,
    warnings: [...new Set(warnings)],
    unknowns,
    status,
    method: "DETERMINISTIC",
  });
}

export type ResearchSynthesizer = {
  synthesize(
    claims: ResearchClaim[],
    context: SynthesisContext,
  ): Promise<ResearchSynthesis> | ResearchSynthesis;
};

export const deterministicResearchSynthesizer: ResearchSynthesizer = {
  synthesize: (claims, context) => synthesizeFromClaims(claims, context),
};

export function rejectUnsupportedSynthesis(
  text: string,
  kind: SynthesizedStatement["kind"],
  claimIds: string[],
  evidenceIds: string[],
  claims: ResearchClaim[],
  evidence: ResearchEvidence[],
): void {
  const claimsById = new Map(claims.map((c) => [c.id, c]));
  const evidenceById = new Map(evidence.map((e) => [e.id, e]));
  const result = validateSynthesizedStatement(
    { text, kind, claimIds, evidenceIds },
    claimsById,
    evidenceById,
  );
  if (!result.ok) {
    throw new Error(`VALIDATION_REJECTED: ${result.reason}`);
  }
}
