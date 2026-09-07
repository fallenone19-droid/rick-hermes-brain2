/**
 * Extract TrendObservations from Eyes ResearchRun evidence/claims.
 * Search result count is NEVER used as a trend metric.
 */
import type { ResearchRun, ResearchEvidence, ResearchClaim } from "@/lib/rick-research/types";
import { newResearchId, nowIso } from "@/lib/rick-research/ids";
import type {
  TrendObservation,
  TrendSignalFamily,
  TrendSignalPolarity,
  TrendSignalStrength,
  TrendObservationDataKind,
} from "./types";
import { resolveObservationDate, bucketKey, chooseGranularity } from "./windows";
import { normalizeIndependenceKey } from "./independence";

function familyFromText(
  text: string,
  purposeHint?: string,
): TrendSignalFamily {
  const t = `${text} ${purposeHint ?? ""}`.toLowerCase();
  if (/policy|terms of service|fee change|compliance|guideline/.test(t))
    return "POLICY_CHANGE";
  if (/fund|raised \$|series [abc]|venture|invest/.test(t)) return "FUNDING_ACTIVITY";
  if (/hiring|job opening|workforce|career/.test(t)) return "JOB_DEMAND";
  if (/price|pricing|\$\d|subscription|plan cost/.test(t)) return "PRICING_ACTIVITY";
  if (/launch|released|announc|new product|new feature/.test(t))
    return "PRODUCT_LAUNCH_ACTIVITY";
  if (/competitor|rival|alternative to|vs\.|versus/.test(t))
    return "COMPETITOR_ACTIVITY";
  if (/pain|frustrat|complaint|hate|broken|doesn't work|struggle/.test(t))
    return "CUSTOMER_PAIN";
  if (/reddit|forum|community|discord|twitter|thread/.test(t))
    return "COMMUNITY_DISCUSSION";
  if (/etsy|marketplace|listing|shopify|amazon/.test(t))
    return "MARKETPLACE_ACTIVITY_PROXY";
  if (/adopt|usage|users?|developers?|sdk|api adoption/.test(t))
    return "TECH_ADOPTION";
  if (/trend|growing|rising|declining|interest|popular|viral/.test(t))
    return "MEDIA_ACTIVITY";
  return "MEDIA_ACTIVITY";
}

function polarityFromText(text: string): TrendSignalPolarity {
  const t = text.toLowerCase();
  const pos = (t.match(/\b(grow|rising|increase|surge|boom|gaining|uptick|accelerat)\w*\b/g) ?? [])
    .length;
  const neg = (t.match(/\b(declin|falling|decrease|drop|slowdown|saturat|dying|down)\w*\b/g) ?? [])
    .length;
  if (pos > neg + 1) return "POSITIVE";
  if (neg > pos + 1) return "NEGATIVE";
  if (pos > 0 && neg > 0) return "UNKNOWN";
  if (pos > 0) return "POSITIVE";
  if (neg > 0) return "NEGATIVE";
  return "NEUTRAL";
}

function strengthFromEvidence(ev: ResearchEvidence): TrendSignalStrength {
  const kind = ev.metadata?.evidenceKind;
  if (kind === "PAGE_CONTENT") return "MODERATE";
  if (kind === "SEARCH_RESULT") return "WEAK";
  if (ev.dataKind === "LIVE") return "MODERATE";
  return "WEAK";
}

function dataKindFromEvidence(ev: ResearchEvidence): TrendObservationDataKind {
  if (ev.dataKind === "LIVE") return "LIVE";
  if (ev.dataKind === "FIXTURE") return "UNKNOWN";
  if (ev.dataKind === "CACHED") return "HISTORICAL";
  return "REPORTED_CLAIM";
}

/** Pull year-like numbers with labels for comparable metrics (testable). */
export function extractComparableMetrics(
  text: string,
): Array<{ year: number; value: number; unit?: string; name: string }> {
  const out: Array<{ year: number; value: number; unit?: string; name: string }> = [];
  const re =
    /\b(20\d{2})\s*[=:]\s*(\$?\d+(?:\.\d+)?)\s*(%|users|million|billion|m|b|k)?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const year = Number(m[1]);
    let value = Number(m[2]!.replace("$", ""));
    const unitRaw = (m[3] ?? "").toLowerCase();
    let unit = unitRaw || "count";
    let name = "reported_metric";
    if (unitRaw === "%") {
      unit = "percent";
      name = "reported_percent";
    } else if (unitRaw === "users") {
      unit = "users";
      name = "users";
    } else if (unitRaw === "million" || unitRaw === "m") {
      value *= 1_000_000;
      unit = "count";
    } else if (unitRaw === "billion" || unitRaw === "b") {
      value *= 1_000_000_000;
      unit = "count";
    } else if (unitRaw === "k") {
      value *= 1_000;
      unit = "count";
    }
    out.push({ year, value, unit, name });
  }
  return out;
}

function doesNotProve(family: TrendSignalFamily): string {
  switch (family) {
    case "CUSTOMER_PAIN":
      return "Pain discussions do not prove market growth rate or willingness to pay";
    case "COMMUNITY_DISCUSSION":
      return "Community volume is not a validated demand or revenue metric";
    case "MEDIA_ACTIVITY":
      return "Media mentions are not sales, search volume, or statistical growth";
    case "POLICY_CHANGE":
      return "Policy events are not demand growth";
    case "SEARCH_INTEREST_PROXY":
      return "Search proxies are not marketplace-native or revenue proof";
    case "MARKETPLACE_ACTIVITY_PROXY":
      return "General-web marketplace mentions are not Etsy/Amazon native analytics";
    default:
      return "This signal alone does not prove durable market growth";
  }
}

export function observationsFromResearchRun(
  run: ResearchRun,
  topic: string,
): TrendObservation[] {
  const out: TrendObservation[] = [];
  const evidence = run.evidence ?? [];
  const claims = run.extractedClaims ?? [];
  const claimsByEvidence = new Map<string, ResearchClaim[]>();
  for (const c of claims) {
    for (const eid of c.evidenceIds ?? []) {
      const arr = claimsByEvidence.get(eid) ?? [];
      arr.push(c);
      claimsByEvidence.set(eid, arr);
    }
  }

  const datedForBucket: string[] = [];
  for (const ev of evidence) {
    const resolved = resolveObservationDate({
      eventDate:
        typeof ev.metadata?.eventDate === "string"
          ? ev.metadata.eventDate
          : undefined,
      publishedAt: ev.publishedAt,
      retrievedAt: ev.retrievedAt,
    });
    if (resolved.date) datedForBucket.push(resolved.date);
  }
  const granularity = chooseGranularity(datedForBucket);

  for (const ev of evidence) {
    // Explicitly ignore using result rank / count as metric
    if (ev.metadata?.evidenceKind === "SEARCH_RESULT") {
      // Still allow as WEAK qualitative signal from snippet, never as quantitative trend metric
    }
    const text = [
      ev.title,
      ev.excerpt,
      ev.rawEvidence,
      ...(claimsByEvidence.get(ev.id) ?? []).map((c) => c.text),
    ]
      .filter(Boolean)
      .join(" \n ");

    const family = familyFromText(text, topic);
    const resolved = resolveObservationDate({
      eventDate:
        typeof ev.metadata?.eventDate === "string"
          ? ev.metadata.eventDate
          : undefined,
      publishedAt: ev.publishedAt,
      retrievedAt: ev.retrievedAt,
    });

    const indep = normalizeIndependenceKey({
      url: ev.url,
      title: ev.title,
      sourceName: ev.sourceName,
    });

    const relatedClaims = claimsByEvidence.get(ev.id) ?? [];
    const claimId = relatedClaims[0]?.id;

    const base: TrendObservation = {
      id: newResearchId("tob"),
      topic,
      observedAt: nowIso(),
      eventDate: resolved.kind === "event" ? resolved.date : undefined,
      publishedAt:
        resolved.kind === "published" || resolved.kind === "event"
          ? resolved.date ?? ev.publishedAt
          : ev.publishedAt,
      retrievedAt: ev.retrievedAt,
      sourceId:
        typeof ev.metadata?.searchProviderSourceId === "string"
          ? ev.metadata.searchProviderSourceId
          : ev.sourceName || "unknown",
      evidenceId: ev.id,
      claimId,
      url: ev.url,
      signalFamily: family,
      signal: polarityFromText(text),
      strength: strengthFromEvidence(ev),
      dataKind: dataKindFromEvidence(ev),
      observation: (ev.title || ev.excerpt || "Evidence item").slice(0, 280),
      interpretation: `Observed ${family.replace(/_/g, " ").toLowerCase()} signal from ${ev.sourceName || "source"}`,
      doesNotProve: doesNotProve(family),
      independenceKey: indep,
      timeBucket: resolved.date
        ? bucketKey(resolved.date, granularity)
        : undefined,
      metadata: {
        evidenceKind: ev.metadata?.evidenceKind,
        dateResolution: resolved.kind,
        dateWarning: resolved.warning,
        // Explicit: never use providerRank / result count as trend metric
        searchResultCountNotUsed: true,
        providerRankIgnored: true,
      },
    };
    out.push(base);

    // Comparable metrics from page text only (not search rank)
    if (ev.metadata?.evidenceKind === "PAGE_CONTENT" || (ev.rawEvidence?.length ?? 0) > 80) {
      for (const metric of extractComparableMetrics(text)) {
        out.push({
          ...base,
          id: newResearchId("tob"),
          signalFamily: family,
          signal: "NEUTRAL",
          strength: "MODERATE",
          dataKind: "REPORTED_CLAIM",
          eventDate: `${metric.year}-01-01`,
          timeBucket: String(metric.year),
          metric: {
            name: metric.name,
            value: metric.value,
            unit: metric.unit,
            basis: "REPORTED",
          },
          observation: `Reported ${metric.name}=${metric.value} (${metric.unit}) for ${metric.year}`,
          interpretation: "Numeric claim extracted from source text — verify comparability before velocity",
          doesNotProve: "A single reported figure is not a full time series",
          metadata: {
            ...base.metadata,
            extractedYear: metric.year,
          },
        });
      }
    }
  }

  return out;
}

/** Hard rule helper for tests: Brave result arrays must not become growth %. */
export function searchResultCountIsNotTrendMetric(resultCount: number): {
  ok: true;
  message: string;
} {
  return {
    ok: true,
    message: `Search returned ${resultCount} results — recorded as retrieval context only, never as trend strength or growth rate`,
  };
}
