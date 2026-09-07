/**
 * Rick Eyes Stage 2 capability audit.
 * Run: npm run audit:eyes-stage2
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  assertRegistryIntegrity,
  assertLegacyRegistryDerived,
  checkSourceAvailability,
  getSourceDescriptor,
  getSourcesForCapability,
  introspectCapability,
  listSourceDescriptors,
  listLegacySources,
  routeResearchCapability,
  SOURCE_REGISTRY,
  sourcesForMode,
  runResearch,
} from "../src/lib/rick-research";

type Row = { item: string; status: "PASS" | "PARTIAL" | "GAP"; evidence: string };
const rows: Row[] = [];

function pass(item: string, evidence: string) {
  rows.push({ item, status: "PASS", evidence });
  console.log(`PASS  ${item} — ${evidence}`);
}
function partial(item: string, evidence: string) {
  rows.push({ item, status: "PARTIAL", evidence });
  console.log(`PART  ${item} — ${evidence}`);
}
function gap(item: string, evidence: string) {
  rows.push({ item, status: "GAP", evidence });
  console.log(`GAP   ${item} — ${evidence}`);
}

async function main() {
  console.log("=== Rick Eyes Stage 2 capability audit ===\n");

  const root = path.join(process.cwd(), "src/lib/rick-research");
  for (const f of ["registry.ts", "router.ts", "sources.ts", "types.ts"]) {
    try {
      await fs.access(path.join(root, f));
      pass(`module ${f}`, "present");
    } catch {
      gap(`module ${f}`, "missing");
    }
  }

  try {
    assertRegistryIntegrity();
    assertLegacyRegistryDerived();
    pass(
      "registry integrity + derived legacy",
      `${listSourceDescriptors().length} descriptors; legacy=${listLegacySources().length}`,
    );
  } catch (e) {
    gap("registry integrity + derived legacy", e instanceof Error ? e.message : String(e));
  }

  if (SOURCE_REGISTRY.length === listLegacySources().length) {
    pass("SOURCE_REGISTRY proxy freshness", `length=${SOURCE_REGISTRY.length}`);
  } else gap("SOURCE_REGISTRY proxy freshness", "stale proxy");

  const wiki = getSourceDescriptor("web_wikipedia_childrens_lit");
  if (wiki?.capabilities.includes("PAGE_FETCH") && !wiki.capabilities.includes("GENERAL_WEB_SEARCH")) {
    pass("PAGE_FETCH accuracy", "Wikipedia is PAGE_FETCH only");
  } else gap("PAGE_FETCH accuracy", JSON.stringify(wiki?.capabilities));

  const pageFixMode = introspectCapability("PAGE_FETCH", "fixture");
  if (pageFixMode.liveAdapters === 0 && pageFixMode.availableAdapters === 0) {
    pass("introspection mode-aware", "PAGE_FETCH fixture mode excludes live wiki");
  } else gap("introspection mode-aware", JSON.stringify(pageFixMode));

  const gwsLive = introspectCapability("GENERAL_WEB_SEARCH", "live");
  const hasBraveKey =
    typeof process.env.BRAVE_SEARCH_API_KEY === "string" &&
    process.env.BRAVE_SEARCH_API_KEY.trim().length > 0;
  if (
    gwsLive.registeredCachedCapableAdapters >= 1 &&
    (hasBraveKey ? gwsLive.liveAdapters >= 1 : gwsLive.liveAdapters === 0) &&
    gwsLive.cachedAdapters >= 1
  ) {
    pass(
      "cachedAdapters vs registeredCachedCapable",
      `cachedAvail=${gwsLive.cachedAdapters} registeredCapable=${gwsLive.registeredCachedCapableAdapters} live=${gwsLive.liveAdapters}`,
    );
  } else gap("cachedAdapters vs registeredCachedCapable", JSON.stringify(gwsLive));

  const crit = routeResearchCapability({
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  if (!hasBraveKey) {
    if (crit.status === "UNAVAILABLE" && crit.selectedSources.length === 0) {
      pass("CRITICAL: live search no fixture fallback", crit.warnings[0] ?? "UNAVAILABLE");
    } else gap("CRITICAL: live search no fixture fallback", JSON.stringify(crit));
  } else {
    if (
      (crit.status === "READY" || crit.status === "PARTIAL") &&
      crit.selectedSources.some((s) => s.id === "brave_search") &&
      !crit.selectedSources.some((s) => s.kind === "fixture")
    ) {
      pass("CRITICAL: live search no fixture fallback", "brave_search selected; fixtures excluded");
    } else gap("CRITICAL: live search no fixture fallback", JSON.stringify(crit));
  }

  if (
    crit.rejectedSources.some(
      (r) =>
        r.sourceId === "test_cached_web_search" &&
        r.reasons.includes("REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT"),
    )
  ) {
    pass("requireLive rejects CACHED", "REQUIRE_LIVE_REJECTS_NON_LIVE_OUTPUT");
  } else gap("requireLive rejects CACHED", JSON.stringify(crit.rejectedSources));

  if (
    crit.rejectedSources.some(
      (r) => r.sourceId === "future_web_search" && r.reasons.includes("DISABLED"),
    )
  ) {
    pass("disabled adapter rejected", "future_web_search DISABLED");
  } else gap("disabled adapter rejected", JSON.stringify(crit.rejectedSources));

  const liveSources = sourcesForMode("live");
  const wikiInLive = liveSources.find((s) => s.id === "web_wikipedia_childrens_lit");
  if (
    wikiInLive?.kind === "web" &&
    !getSourceDescriptor("web_wikipedia_childrens_lit")!.capabilities.includes(
      "GENERAL_WEB_SEARCH",
    )
  ) {
    pass("sourcesForMode: kind=web ≠ GENERAL_WEB_SEARCH", "wikipedia PAGE_FETCH only");
  } else gap("sourcesForMode: kind=web ≠ GENERAL_WEB_SEARCH", "failed");

  if (
    !getSourceDescriptor("manual_user")!.capabilities.includes("GENERAL_WEB_SEARCH") &&
    (hasBraveKey ? gwsLive.status === "AVAILABLE" : gwsLive.status !== "AVAILABLE")
  ) {
    pass(
      "manual_user not live web search",
      hasBraveKey
        ? "ESTIMATE only; GWS AVAILABLE via brave_search"
        : "ESTIMATE only; GWS not AVAILABLE",
    );
  } else gap("manual_user not live web search", "failed");

  const fix = routeResearchCapability({
    capability: "MARKET_RESEARCH",
    mode: "fixture",
  });
  if (
    (fix.status === "READY" || fix.status === "PARTIAL") &&
    fix.selectedSources.some((s) => s.kind === "fixture")
  ) {
    pass("fixture MARKET_RESEARCH routes", fix.selectedSources.map((s) => s.id).join(","));
  } else gap("fixture MARKET_RESEARCH routes", JSON.stringify(fix));

  const page = routeResearchCapability({ capability: "PAGE_FETCH", mode: "live" });
  if (page.selectedSources.some((s) => s.id === "web_wikipedia_childrens_lit")) {
    pass("PAGE_FETCH routes wikipedia", "web_wikipedia_childrens_lit");
  } else gap("PAGE_FETCH routes wikipedia", JSON.stringify(page));

  const yt = routeResearchCapability({
    capability: "YOUTUBE_RESEARCH",
    mode: "live",
  });
  if (yt.status === "UNAVAILABLE") pass("YOUTUBE live UNAVAILABLE", "honest");
  else gap("YOUTUBE live UNAVAILABLE", yt.status);

  const gwsIntro = introspectCapability("GENERAL_WEB_SEARCH", "live");
  if (
    gwsIntro.declared &&
    (hasBraveKey
      ? gwsIntro.liveAdapters >= 1 && gwsIntro.status === "AVAILABLE"
      : gwsIntro.liveAdapters === 0 && gwsIntro.status === "UNAVAILABLE")
  ) {
    pass(
      "introspection GENERAL_WEB_SEARCH",
      hasBraveKey
        ? "declared, live≥1, AVAILABLE (Brave)"
        : "declared, live=0, UNAVAILABLE",
    );
  } else gap("introspection GENERAL_WEB_SEARCH", JSON.stringify(gwsIntro));

  const mktIntro = introspectCapability("MARKET_RESEARCH", "fixture");
  if (mktIntro.fixtureAdapters >= 1) {
    pass("introspection MARKET_RESEARCH fixture", `fixtureAdapters=${mktIntro.fixtureAdapters}`);
  } else gap("introspection MARKET_RESEARCH fixture", JSON.stringify(mktIntro));

  const future = getSourceDescriptor("future_web_search")!;
  const av = checkSourceAvailability(future, {
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  if (!av.available) {
    pass("credentials not leaked", av.reasons.join(","));
  } else gap("credentials not leaked", "unexpectedly available");

  // sourcesForMode compat
  const fixtureSources = sourcesForMode("fixture");
  if (fixtureSources.some((s) => s.kind === "fixture") && SOURCE_REGISTRY.length >= 2) {
    pass("sourcesForMode/SOURCE_REGISTRY compat", `fixture=${fixtureSources.length} registry=${SOURCE_REGISTRY.length}`);
  } else gap("sourcesForMode/SOURCE_REGISTRY compat", "broken");

  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  if (run.card.dimensions.length === 8 && run.evidence.every((e) => e.dataKind === "FIXTURE")) {
    pass("fixture pipeline preserved", `score=${run.card.longTermScore}`);
  } else gap("fixture pipeline preserved", "broken");

  // Stage 3 Brave adapter may exist after Eyes Stage 3
  const stage3 = ["adapters/brave-search.ts", "execute-search.ts"];
  const found: string[] = [];
  for (const f of stage3) {
    try {
      await fs.access(path.join(root, f));
      found.push(f);
    } catch {
      /* ok */
    }
  }
  if (found.length === stage3.length) {
    pass("Stage 3 Brave modules", found.join(","));
  } else if (found.length === 0) {
    pass("Stage 3 not started", "no live-search modules");
  } else {
    partial("Stage 3 modules", `partial: ${found.join(",")}`);
  }

  // Capability matrix facts
  const news = getSourcesForCapability("NEWS_SEARCH");
  const etsy = getSourcesForCapability("ETSY_RESEARCH");
  if (news.length === 0 && etsy.length === 0) {
    pass("unimplemented capabilities have zero adapters", "NEWS/ETSY");
  } else partial("unimplemented capabilities have zero adapters", `news=${news.length} etsy=${etsy.length}`);

  const counts = {
    PASS: rows.filter((r) => r.status === "PASS").length,
    PARTIAL: rows.filter((r) => r.status === "PARTIAL").length,
    GAP: rows.filter((r) => r.status === "GAP").length,
  };
  console.log("\n=== Summary ===");
  console.log(JSON.stringify(counts));
  console.log(JSON.stringify(rows, null, 2));
  if (counts.GAP > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
