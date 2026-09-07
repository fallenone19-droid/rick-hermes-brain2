/**
 * Rick Eyes Stage 2 — research capability router.
 * Selects adapters; does NOT execute searches.
 */
import type {
  CapabilityIntrospection,
  ResearchCapability,
  ResearchMode,
  ResearchRouteRequest,
  ResearchRouteResult,
  ResearchSourceDescriptor,
  SourceAvailability,
  SourceAvailabilityReason,
} from "@/lib/rick-research/types";
import {
  RESEARCH_CAPABILITIES,
  getSourcesForCapability,
  listSourceDescriptors,
  sourceSupportsCapability,
  sourceSupportsMode,
} from "@/lib/rick-research/registry";

function credentialPresent(envVar: string): boolean {
  const v = process.env[envVar];
  return typeof v === "string" && v.trim().length > 0;
}

export function isLiveOutputSource(source: ResearchSourceDescriptor): boolean {
  return (
    source.kind !== "fixture" &&
    source.outputDataKinds.includes("LIVE") &&
    !source.outputDataKinds.includes("FIXTURE")
  );
}

export function isFixtureSource(source: ResearchSourceDescriptor): boolean {
  return (
    source.kind === "fixture" ||
    (source.outputDataKinds.includes("FIXTURE") &&
      !source.outputDataKinds.includes("LIVE"))
  );
}

export function isCachedOutputSource(source: ResearchSourceDescriptor): boolean {
  return source.outputDataKinds.includes("CACHED");
}

/**
 * Check availability. Never returns secret values in reasons/detail.
 */
export function checkSourceAvailability(
  source: ResearchSourceDescriptor,
  opts: {
    capability: ResearchCapability;
    mode: ResearchMode;
    requireLive?: boolean;
    minimumTrustWeight?: number;
  },
): SourceAvailability {
  const reasons: SourceAvailabilityReason[] = [];
  const detail: string[] = [];

  if (!sourceSupportsCapability(source, opts.capability)) {
    reasons.push("CAPABILITY_NOT_SUPPORTED");
  }
  if (!source.enabled) {
    reasons.push("DISABLED");
  }
  if (!sourceSupportsMode(source, opts.mode)) {
    reasons.push("MODE_NOT_SUPPORTED");
  }
  if (source.requiresCredentials) {
    const missing = (source.credentialEnvVars ?? []).filter(
      (name) => !credentialPresent(name),
    );
    if (missing.length) {
      reasons.push("MISSING_CREDENTIALS");
      detail.push(`Missing env (names only): ${missing.join(", ")}`);
    }
  }

  if (opts.requireLive) {
    if (isFixtureSource(source)) {
      reasons.push("REQUIRE_LIVE_REJECTS_FIXTURE");
    }
    if (!isLiveOutputSource(source)) {
      reasons.push("REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT");
    }
  }

  const trust = source.trustWeight ?? source.trustScore?.value ?? 0;
  if (opts.minimumTrustWeight != null && trust < opts.minimumTrustWeight) {
    reasons.push("BELOW_MIN_TRUST");
  }

  const hard = reasons.filter((r) => r !== "NOT_PREFERRED");
  return {
    sourceId: source.id,
    available: hard.length === 0,
    reasons: hard.length ? hard : ["OK"],
    detail: detail.length ? detail : undefined,
  };
}

export function getAvailableSources(opts: {
  capability: ResearchCapability;
  mode: ResearchMode;
  requireLive?: boolean;
  minimumTrustWeight?: number;
}): ResearchSourceDescriptor[] {
  return getSourcesForCapability(opts.capability).filter((s) => {
    const a = checkSourceAvailability(s, opts);
    return a.available;
  });
}

function trustOf(s: ResearchSourceDescriptor): number {
  return s.trustWeight ?? s.trustScore?.value ?? 0;
}

/** Deterministic: preferred → trust desc → registry order. */
function sortSources(
  sources: ResearchSourceDescriptor[],
  preferredSourceIds?: string[],
): ResearchSourceDescriptor[] {
  const preferred = new Set(preferredSourceIds ?? []);
  const order = new Map(
    listSourceDescriptors().map((s, i) => [s.id, i] as const),
  );
  return [...sources].sort((a, b) => {
    const ap = preferred.has(a.id) ? 0 : 1;
    const bp = preferred.has(b.id) ? 0 : 1;
    if (ap !== bp) return ap - bp;
    const tw = trustOf(b) - trustOf(a);
    if (tw !== 0) return tw;
    return (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  });
}

function rejectReasonForNonLive(
  source: ResearchSourceDescriptor,
): SourceAvailabilityReason {
  if (isFixtureSource(source)) return "REQUIRE_LIVE_REJECTS_FIXTURE";
  return "REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT";
}

/**
 * Route a capability request to adapters.
 * Does NOT execute research. Never silently falls back fixture for live-required.
 */
export function routeResearchCapability(
  request: ResearchRouteRequest,
): ResearchRouteResult {
  const fallbackPolicy = request.fallbackPolicy ?? "none";
  const liveRequired = request.requireLive === true;
  const warnings: string[] = [];
  const rejected: ResearchRouteResult["rejectedSources"] = [];
  const selected: ResearchSourceDescriptor[] = [];

  for (const source of listSourceDescriptors()) {
    if (!sourceSupportsCapability(source, request.capability)) {
      continue;
    }
    const availability = checkSourceAvailability(source, {
      capability: request.capability,
      mode: request.mode,
      requireLive: liveRequired,
      minimumTrustWeight: request.minimumTrustWeight,
    });
    if (availability.available) {
      selected.push(source);
    } else {
      rejected.push({
        sourceId: source.id,
        reasons: availability.reasons,
        detail: availability.detail,
      });
    }
  }

  let ordered = sortSources(selected, request.preferredSourceIds);

  if (liveRequired) {
    const liveOnly = ordered.filter(isLiveOutputSource);
    const removed = ordered.filter((s) => !isLiveOutputSource(s));
    for (const s of removed) {
      rejected.push({
        sourceId: s.id,
        reasons: [rejectReasonForNonLive(s)],
        detail: [
          "Safety net: non-LIVE output removed under requireLive",
        ],
      });
    }
    if (liveOnly.length === 0) {
      warnings.push(
        `UNAVAILABLE: No enabled live source currently provides ${request.capability}. Fixture/cached fallback is forbidden (fallbackPolicy=${fallbackPolicy}).`,
      );
      return {
        status: "UNAVAILABLE",
        capability: request.capability,
        mode: request.mode,
        selectedSources: [],
        rejectedSources: rejected,
        warnings,
      };
    }
    return {
      status: "READY",
      capability: request.capability,
      mode: request.mode,
      selectedSources: liveOnly,
      rejectedSources: rejected,
      warnings,
    };
  }

  // Live mode without requireLive: still never select fixture-only
  if (request.mode === "live") {
    const withoutFixture = ordered.filter((s) => !isFixtureSource(s));
    if (withoutFixture.length === 0 && ordered.length > 0) {
      warnings.push(
        "INTEGRITY: live mode cannot silently downgrade to fixture-only sources.",
      );
      return {
        status: "UNAVAILABLE",
        capability: request.capability,
        mode: request.mode,
        selectedSources: [],
        rejectedSources: [
          ...rejected,
          ...ordered.map((s) => ({
            sourceId: s.id,
            reasons: ["REQUIRE_LIVE_REJECTS_FIXTURE" as const],
          })),
        ],
        warnings,
      };
    }
    ordered = withoutFixture;
  }

  if (ordered.length === 0) {
    warnings.push(
      `No available adapter for capability=${request.capability} mode=${request.mode}.`,
    );
    return {
      status: "UNAVAILABLE",
      capability: request.capability,
      mode: request.mode,
      selectedSources: [],
      rejectedSources: rejected,
      warnings,
    };
  }

  const status =
    rejected.length > 0 && ordered.length > 0 ? "PARTIAL" : "READY";

  return {
    status,
    capability: request.capability,
    mode: request.mode,
    selectedSources: ordered,
    rejectedSources: rejected,
    warnings,
  };
}

function credentialsOk(s: ResearchSourceDescriptor): boolean {
  if (!s.requiresCredentials) return true;
  return (s.credentialEnvVars ?? []).every(credentialPresent);
}

/**
 * Mode-aware capability introspection.
 * liveAdapters / availableAdapters / status respect the requested mode.
 */
export function introspectCapability(
  capability: ResearchCapability,
  mode: ResearchMode = "live",
): CapabilityIntrospection {
  const registered = getSourcesForCapability(capability);
  const enabled = registered.filter((s) => s.enabled);
  const available = getAvailableSources({ capability, mode });

  const fixtureAdapters = registered.filter(
    (s) =>
      s.enabled &&
      isFixtureSource(s) &&
      sourceSupportsMode(s, mode),
  );

  const liveAdapters = registered.filter(
    (s) =>
      s.enabled &&
      isLiveOutputSource(s) &&
      sourceSupportsMode(s, mode) &&
      credentialsOk(s),
  );

  const registeredCachedCapableAdapters = registered.filter((s) =>
    isCachedOutputSource(s),
  ).length;

  // Available cached = mode-aware available AND outputs CACHED
  const cachedAdapters = available.filter(isCachedOutputSource).length;

  let status: CapabilityIntrospection["status"] = "UNAVAILABLE";
  if (liveAdapters.length > 0) status = "AVAILABLE";
  else if (fixtureAdapters.length > 0) status = "FIXTURE_ONLY";

  return {
    capability,
    declared: true,
    mode,
    registeredAdapters: registered.length,
    enabledAdapters: enabled.length,
    availableAdapters: available.length,
    fixtureAdapters: fixtureAdapters.length,
    liveAdapters: liveAdapters.length,
    cachedAdapters,
    registeredCachedCapableAdapters,
    status,
    sourceIds: registered.map((s) => s.id),
  };
}

export function introspectAllCapabilities(
  mode: ResearchMode = "live",
): CapabilityIntrospection[] {
  return RESEARCH_CAPABILITIES.map((c) => introspectCapability(c, mode));
}

export function formatCapabilityIntrospection(
  rows: CapabilityIntrospection[],
): string {
  return rows
    .map((r) =>
      [
        r.capability,
        `  Mode: ${r.mode}`,
        `  Declared: yes`,
        `  Registered adapters: ${r.registeredAdapters}`,
        `  Enabled adapters: ${r.enabledAdapters}`,
        `  Available (mode-aware): ${r.availableAdapters}`,
        `  Fixture adapters (mode-aware): ${r.fixtureAdapters}`,
        `  Live adapters (mode-aware): ${r.liveAdapters}`,
        `  Cached available (mode-aware): ${r.cachedAdapters}`,
        `  Registered cached-capable: ${r.registeredCachedCapableAdapters}`,
        `  Status: ${r.status}`,
        r.sourceIds.length
          ? `  Source IDs: ${r.sourceIds.join(", ")}`
          : `  Source IDs: (none)`,
      ].join("\n"),
    )
    .join("\n\n");
}

export {
  getSourcesForCapability,
  listSourceDescriptors,
  sourceSupportsCapability,
  RESEARCH_CAPABILITIES,
} from "@/lib/rick-research/registry";
