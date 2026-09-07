/**
 * Rick Eyes Stage 2 — registry/router smoke.
 * Run: npm run smoke:eyes-stage2
 */
import {
  assertRegistryIntegrity,
  checkSourceAvailability,
  formatCapabilityIntrospection,
  getSourceDescriptor,
  getSourcesForCapability,
  introspectAllCapabilities,
  introspectCapability,
  listSourceDescriptors,
  ResearchContractError,
  routeResearchCapability,
  SOURCE_DESCRIPTOR_REGISTRY,
  sourceSupportsCapability,
} from "../src/lib/rick-research";
import { createBookProject } from "../src/lib/rick-books/store";
import { runBookMarket } from "../src/lib/rick-books/opportunity";
import { createVideoProject } from "../src/lib/rick-video/store";
import { runVideoResearch } from "../src/lib/rick-video/research";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Rick Eyes Stage 2 registry/router smoke ===\n");

  // Test 1 — registry loads
  const all = listSourceDescriptors();
  assert(all.length >= 4, `Test 1: registry loads (${all.length} sources)`);

  // Test 2 — stable IDs
  assert(
    all.every((s) => typeof s.id === "string" && s.id.length > 0 && !/\s/.test(s.id)),
    "Test 2: every source has stable ID",
  );

  // Test 3 — duplicate IDs fail
  assertRegistryIntegrity();
  assert(true, "Test 3: duplicate source IDs fail (integrity OK)");
  try {
    const ids = all.map((s) => s.id);
    assert(new Set(ids).size === ids.length, "Test 3b: no duplicates in live registry");
  } catch (e) {
    if (e instanceof ResearchContractError) throw e;
    throw e;
  }

  // Test 4 — at least one capability each
  assert(
    all.every((s) => s.capabilities.length >= 1),
    "Test 4: every source declares ≥1 capability",
  );

  // Test 5 — fixture source fixture-compatible
  const fix = getSourceDescriptor("fixture_preschool_patterns");
  assert(!!fix, "Test 5: fixture source exists");
  assert(fix!.kind === "fixture", "Test 5: kind=fixture");
  assert(fix!.outputDataKinds.includes("FIXTURE"), "Test 5: outputDataKinds FIXTURE");
  assert(fix!.supportsModes.includes("fixture"), "Test 5: supports fixture mode");

  // Test 6 — PAGE_FETCH does not advertise GENERAL_WEB_SEARCH
  const page = getSourceDescriptor("web_wikipedia_childrens_lit");
  assert(!!page, "Test 6: page fetch source exists");
  assert(page!.capabilities.includes("PAGE_FETCH"), "Test 6: has PAGE_FETCH");
  assert(
    !page!.capabilities.includes("GENERAL_WEB_SEARCH"),
    "Test 6: PAGE_FETCH source does NOT advertise GENERAL_WEB_SEARCH",
  );

  // Test 7 — capability lookup compatible
  const market = getSourcesForCapability("MARKET_RESEARCH");
  assert(market.length >= 1, "Test 7: MARKET_RESEARCH returns compatible sources");
  assert(
    market.every((s) => sourceSupportsCapability(s, "MARKET_RESEARCH")),
    "Test 7: all returned support MARKET_RESEARCH",
  );

  // Test 8 — rejects incompatible
  assert(
    !market.some((s) => s.id === "web_wikipedia_childrens_lit"),
    "Test 8: PAGE_FETCH-only source not in MARKET_RESEARCH",
  );

  // Test 9 — disabled not routed
  const disabledRoute = routeResearchCapability({
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  assert(
    !disabledRoute.selectedSources.some((s) => s.id === "future_web_search"),
    "Test 9: disabled source is not routed",
  );

  // Test 10 — missing credentials → unavailable
  const future = getSourceDescriptor("future_web_search")!;
  const avail = checkSourceAvailability(future, {
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  assert(!avail.available, "Test 10: missing credentials → unavailable");
  assert(
    avail.reasons.includes("DISABLED") ||
      avail.reasons.includes("MISSING_CREDENTIALS"),
    "Test 10: reasons include DISABLED and/or MISSING_CREDENTIALS",
  );

  // Test 11 — credential values never emitted
  const blob = JSON.stringify({ avail, disabledRoute, registry: SOURCE_DESCRIPTOR_REGISTRY });
  assert(
    !blob.includes("sk-") &&
      !/"SEARCH_API_KEY"\s*:\s*"[^"]+"/.test(blob) &&
      !blob.includes("api_key_value"),
    "Test 11: credential values never emitted",
  );
  assert(
    JSON.stringify(future.credentialEnvVars) === '["SEARCH_API_KEY"]',
    "Test 11: only env var NAMES stored",
  );

  // Test 12 — requireLive prevents fixture
  const liveMarket = routeResearchCapability({
    capability: "MARKET_RESEARCH",
    mode: "live",
    requireLive: true,
  });
  assert(
    liveMarket.selectedSources.every((s) => s.kind !== "fixture"),
    "Test 12: requireLive prevents fixture selection",
  );

  // Test 13 / Critical — without Brave credentials, live GENERAL_WEB_SEARCH → UNAVAILABLE (not fixture)
  const hasBraveKey =
    typeof process.env.BRAVE_SEARCH_API_KEY === "string" &&
    process.env.BRAVE_SEARCH_API_KEY.trim().length > 0;
  const crit = routeResearchCapability({
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  if (!hasBraveKey) {
    assert(crit.status === "UNAVAILABLE", "Test 13: CRITICAL — UNAVAILABLE (no silent fixture)");
    assert(crit.selectedSources.length === 0, "Test 13: no sources selected");
  } else {
    assert(
      crit.status === "READY" || crit.status === "PARTIAL",
      "Test 13: Brave key present — route READY/PARTIAL",
    );
    assert(
      crit.selectedSources.some((s) => s.id === "brave_search"),
      "Test 13: brave_search selected when credentials present",
    );
  }
  assert(
    !crit.selectedSources.some((s) => s.kind === "fixture"),
    "Test 13: fixture not selected",
  );

  // Test 14 — fixture mode selects fixture
  const fixRoute = routeResearchCapability({
    capability: "MARKET_RESEARCH",
    mode: "fixture",
  });
  assert(
    fixRoute.status === "READY" || fixRoute.status === "PARTIAL",
    `Test 14: fixture mode status READY/PARTIAL (got ${fixRoute.status})`,
  );
  assert(
    fixRoute.selectedSources.some((s) => s.kind === "fixture"),
    "Test 14: fixture source selected",
  );

  // Test 15 — rejected sources listed
  assert(crit.rejectedSources.length >= 1 || crit.warnings.length >= 1, "Test 15: rejections/warnings listed");
  assert(
    crit.rejectedSources.some((r) => r.reasons.length > 0) ||
      crit.warnings.some((w) => /UNAVAILABLE/i.test(w)),
    "Test 15: reasons present",
  );

  // Test 16 — deterministic ordering
  const a = routeResearchCapability({ capability: "MARKET_RESEARCH", mode: "fixture" });
  const b = routeResearchCapability({ capability: "MARKET_RESEARCH", mode: "fixture" });
  assert(
    a.selectedSources.map((s) => s.id).join() ===
      b.selectedSources.map((s) => s.id).join(),
    "Test 16: source ordering deterministic",
  );

  // Test 17 — multiple compatible sources
  assert(
    fixRoute.selectedSources.length >= 2,
    `Test 17: multiple compatible sources (${fixRoute.selectedSources.length})`,
  );

  // Test 18 — introspection
  const intro = introspectAllCapabilities("live");
  assert(intro.length >= 10, "Test 18: introspection covers capabilities");
  const pageIntro = introspectCapability("PAGE_FETCH", "live");
  assert(
    pageIntro.liveAdapters >= 1 || pageIntro.status === "AVAILABLE",
    "Test 18: PAGE_FETCH available",
  );

  // Test 19 — declared but unimplemented
  const yt = introspectCapability("YOUTUBE_RESEARCH", "live");
  assert(yt.declared === true, "Test 19: YOUTUBE_RESEARCH declared");
  assert(yt.liveAdapters === 0, "Test 19: no live YouTube adapters");
  assert(
    yt.status === "FIXTURE_ONLY" || yt.status === "UNAVAILABLE",
    `Test 19: not live-available (got ${yt.status})`,
  );

  const gws = introspectCapability("GENERAL_WEB_SEARCH", "live");
  assert(gws.declared === true, "Test 19b: GENERAL_WEB_SEARCH declared");
  if (!hasBraveKey) {
    assert(gws.liveAdapters === 0, "Test 19b: live adapters 0 without Brave key");
    assert(gws.status === "UNAVAILABLE", "Test 19b: UNAVAILABLE (cached≠live)");
  } else {
    assert(gws.liveAdapters >= 1, "Test 19b: live adapters ≥1 with Brave key");
    assert(gws.status === "AVAILABLE", "Test 19b: AVAILABLE with Brave key");
  }

  // --- Integrity pack ---
  const {
    assertLegacyRegistryDerived,
    listLegacySources,
    sourcesForMode,
    SOURCE_REGISTRY,
  } = await import("../src/lib/rick-research");

  assertLegacyRegistryDerived();
  assert(true, "Integrity: legacy SOURCE_REGISTRY derived from canonical descriptors");
  assert(
    listLegacySources().every((s) =>
      listSourceDescriptors().some((d) => d.id === s.id),
    ),
    "Integrity: every legacy source exists in canonical registry",
  );
  assert(
    !listLegacySources().some((s) => s.id === "future_web_search"),
    "Integrity: disabled placeholder excluded from legacy collect view",
  );
  assert(
    !listLegacySources().some((s) => s.id === "test_cached_web_search"),
    "Integrity: test cached source excluded from legacy collect view",
  );
  assert(
    SOURCE_REGISTRY.length === listLegacySources().length,
    "Integrity: Proxy SOURCE_REGISTRY length matches listLegacySources()",
  );

  // Mode-aware introspection: PAGE_FETCH live vs fixture
  const pageLive = introspectCapability("PAGE_FETCH", "live");
  const pageFix = introspectCapability("PAGE_FETCH", "fixture");
  assert(pageLive.mode === "live", "Integrity: introspection records mode=live");
  assert(pageLive.liveAdapters >= 1, "Integrity: PAGE_FETCH liveAdapters count mode-aware (live)");
  assert(
    pageFix.liveAdapters === 0,
    "Integrity: PAGE_FETCH liveAdapters=0 in fixture mode (wiki does not support fixture)",
  );
  assert(
    pageFix.availableAdapters === 0,
    "Integrity: PAGE_FETCH availableAdapters=0 in fixture mode",
  );

  // Cached adapters clarification
  const gwsIntro = introspectCapability("GENERAL_WEB_SEARCH", "live");
  assert(
    gwsIntro.registeredCachedCapableAdapters >= 1,
    "Integrity: registeredCachedCapableAdapters ≥ 1 (test_cached_web_search)",
  );
  assert(
    gwsIntro.cachedAdapters >= 1,
    "Integrity: cachedAdapters counts mode-available CACHED sources",
  );
  if (!hasBraveKey) {
    assert(
      gwsIntro.liveAdapters === 0,
      "Integrity: cached does not inflate liveAdapters",
    );
  } else {
    assert(
      gwsIntro.liveAdapters >= 1,
      "Integrity: Brave liveAdapters ≥1 when key present",
    );
  }

  // kind:web ≠ GENERAL_WEB_SEARCH
  const liveModeSources = sourcesForMode("live");
  const wikiLegacy = liveModeSources.find((s) => s.id === "web_wikipedia_childrens_lit");
  assert(!!wikiLegacy && wikiLegacy.kind === "web", "Integrity: wikipedia in live mode as kind=web");
  const wikiDesc = getSourceDescriptor("web_wikipedia_childrens_lit")!;
  assert(
    !wikiDesc.capabilities.includes("GENERAL_WEB_SEARCH"),
    "Integrity: kind=web does NOT imply GENERAL_WEB_SEARCH",
  );

  // Manual user is not live GENERAL_WEB_SEARCH
  assert(
    !getSourceDescriptor("manual_user")!.capabilities.includes("GENERAL_WEB_SEARCH"),
    "Integrity: manual_user does not advertise GENERAL_WEB_SEARCH",
  );
  if (!hasBraveKey) {
    assert(
      gwsIntro.status !== "AVAILABLE",
      "Integrity: GENERAL_WEB_SEARCH not AVAILABLE without Brave credentials",
    );
  } else {
    assert(
      gwsIntro.sourceIds.includes("brave_search"),
      "Integrity: brave_search registered for GENERAL_WEB_SEARCH",
    );
  }

  // Scenario A
  const scenA = routeResearchCapability({
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  if (!hasBraveKey) {
    assert(scenA.status === "UNAVAILABLE", "Scenario A: GENERAL_WEB_SEARCH live requireLive → UNAVAILABLE");
    assert(scenA.selectedSources.length === 0, "Scenario A: no selection");
  } else {
    assert(
      scenA.status === "READY" || scenA.status === "PARTIAL",
      "Scenario A: with Brave key → READY/PARTIAL",
    );
    assert(
      scenA.selectedSources.some((s) => s.id === "brave_search"),
      "Scenario A: brave_search selected",
    );
  }

  // Scenario B
  const scenB = routeResearchCapability({ capability: "PAGE_FETCH", mode: "live" });
  assert(scenB.status === "READY", "Scenario B: PAGE_FETCH → READY");
  assert(
    scenB.selectedSources.some((s) => s.id === "web_wikipedia_childrens_lit"),
    "Scenario B: wikipedia selected",
  );

  // Scenario C
  const scenC = routeResearchCapability({
    capability: "YOUTUBE_RESEARCH",
    mode: "live",
  });
  assert(scenC.status === "UNAVAILABLE", "Scenario C: YOUTUBE_RESEARCH live → UNAVAILABLE");

  // Scenario D
  const scenD = routeResearchCapability({
    capability: "MARKET_RESEARCH",
    mode: "fixture",
  });
  assert(scenD.status === "READY" || scenD.status === "PARTIAL", "Scenario D: MARKET_RESEARCH fixture READY");
  assert(
    scenD.selectedSources.some((s) => s.kind === "fixture"),
    "Scenario D: fixture adapter explicitly selected",
  );

  // Scenario E — cached-only + requireLive
  const cached = getSourceDescriptor("test_cached_web_search")!;
  assert(cached.outputDataKinds.includes("CACHED"), "Scenario E setup: CACHED output");
  const scenE = routeResearchCapability({
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  if (!hasBraveKey) {
    assert(scenE.status === "UNAVAILABLE", "Scenario E: cached-only + requireLive → UNAVAILABLE");
  } else {
    assert(
      !scenE.selectedSources.some((s) => s.id === "test_cached_web_search"),
      "Scenario E: cached never selected under requireLive",
    );
  }
  assert(
    scenE.rejectedSources.some(
      (r) =>
        r.sourceId === "test_cached_web_search" &&
        r.reasons.includes("REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT"),
    ),
    "Scenario E: rejection REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT",
  );
  const cachedAvail = checkSourceAvailability(cached, {
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  assert(
    cachedAvail.reasons.includes("REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT"),
    "Scenario E: availability reason NON_LIVE_OUTPUT",
  );

  // Scenario F — disabled live adapter
  const scenF = routeResearchCapability({
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  if (!hasBraveKey) {
    assert(scenF.status === "UNAVAILABLE", "Scenario F: disabled adapter → UNAVAILABLE");
  }
  assert(
    scenF.rejectedSources.some(
      (r) =>
        r.sourceId === "future_web_search" && r.reasons.includes("DISABLED"),
    ),
    "Scenario F: future_web_search listed in rejected with DISABLED",
  );

  console.log("\n--- Scenarios A–F ---");
  console.log(
    JSON.stringify(
      {
        A: { status: scenA.status, selected: scenA.selectedSources.map((s) => s.id) },
        B: { status: scenB.status, selected: scenB.selectedSources.map((s) => s.id) },
        C: { status: scenC.status, selected: scenC.selectedSources.map((s) => s.id) },
        D: {
          status: scenD.status,
          selected: scenD.selectedSources.map((s) => `${s.id}[${s.kind}]`),
        },
        E: {
          status: scenE.status,
          cachedReject: scenE.rejectedSources.find(
            (r) => r.sourceId === "test_cached_web_search",
          ),
        },
        F: {
          status: scenF.status,
          disabledReject: scenF.rejectedSources.find(
            (r) => r.sourceId === "future_web_search",
          ),
        },
      },
      null,
      2,
    ),
  );

  // Demonstrations (compat with prior demos)
  console.log("\n--- Demo introspection (mode=live) ---");
  console.log(
    formatCapabilityIntrospection(
      intro.filter((r) =>
        ["GENERAL_WEB_SEARCH", "PAGE_FETCH", "MARKET_RESEARCH", "YOUTUBE_RESEARCH"].includes(
          r.capability,
        ),
      ),
    ),
  );

  // Test 20 — book fixture
  let book = createBookProject({ seedIdea: "stage2 robot bedtime", lane: "books" });
  book = {
    ...book,
    discovery: [
      { questionId: "audience", question: "a", answer: "kids" },
      { questionId: "promise", question: "p", answer: "calm" },
      { questionId: "format", question: "f", answer: "picture" },
    ],
  };
  book = await runBookMarket(book, { mode: "fixture" });
  assert(/LONG TERM SCORE:/i.test(book.marketSummary ?? ""), "Test 20: book research fixture works");

  // Test 21 — video fixture
  let video = createVideoProject({ seedIdea: "stage2 robot shorts", lane: "videos" });
  video = {
    ...video,
    discovery: [
      { questionId: "audience", question: "a", answer: "kids" },
      { questionId: "channel", question: "c", answer: "yt" },
      { questionId: "series", question: "s", answer: "yes" },
    ],
  };
  video = await runVideoResearch(video, { mode: "fixture" });
  assert(/LONG TERM SCORE:/i.test(video.researchSummary ?? ""), "Test 21: video research fixture works");

  console.log("\n=== Rick Eyes Stage 2 smoke PASS ===");
  console.log("(Tests 22–23: run smoke:phase2 + smoke:eyes-stage1 separately in regression)");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
