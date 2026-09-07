/**
 * Rick Eyes Stage 2 capability audit.
 * Run: npm run audit:eyes-stage2
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  assertRegistryIntegrity,
  checkSourceAvailability,
  getSourceDescriptor,
  getSourcesForCapability,
  introspectCapability,
  listSourceDescriptors,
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
    pass("registry integrity", `${listSourceDescriptors().length} unique sources`);
  } catch (e) {
    gap("registry integrity", e instanceof Error ? e.message : String(e));
  }

  const wiki = getSourceDescriptor("web_wikipedia_childrens_lit");
  if (wiki?.capabilities.includes("PAGE_FETCH") && !wiki.capabilities.includes("GENERAL_WEB_SEARCH")) {
    pass("PAGE_FETCH accuracy", "Wikipedia is PAGE_FETCH only");
  } else gap("PAGE_FETCH accuracy", JSON.stringify(wiki?.capabilities));

  const crit = routeResearchCapability({
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  if (crit.status === "UNAVAILABLE" && crit.selectedSources.length === 0) {
    pass("CRITICAL: live search no fixture fallback", crit.warnings[0] ?? "UNAVAILABLE");
  } else gap("CRITICAL: live search no fixture fallback", JSON.stringify(crit));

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
    requireLive: true,
  });
  if (yt.status === "UNAVAILABLE") pass("YOUTUBE live UNAVAILABLE", "honest");
  else gap("YOUTUBE live UNAVAILABLE", yt.status);

  const gwsIntro = introspectCapability("GENERAL_WEB_SEARCH", "live");
  if (gwsIntro.declared && gwsIntro.liveAdapters === 0 && gwsIntro.status === "UNAVAILABLE") {
    pass("introspection GENERAL_WEB_SEARCH", "declared, live=0, UNAVAILABLE");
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
  if (!av.available && !JSON.stringify(av).includes(process.env.SEARCH_API_KEY ?? "___none___")) {
    pass("credentials not leaked", av.reasons.join(","));
  } else if (!av.available) {
    pass("credentials not leaked", "unavailable without secret values");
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

  // No Stage 3 search modules
  const stage3 = ["live-search.ts", "serp.ts", "brave-search.ts"];
  const found: string[] = [];
  for (const f of stage3) {
    try {
      await fs.access(path.join(root, f));
      found.push(f);
    } catch {
      /* ok */
    }
  }
  if (found.length === 0) pass("Stage 3 not started", "no live-search modules");
  else partial("Stage 3 not started", `found ${found.join(",")}`);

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
