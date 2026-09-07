/**
 * Rick Eyes Stage 3 capability audit.
 * Run: npm run audit:eyes-stage3
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  BRAVE_ENV_VAR,
  BRAVE_SOURCE_ID,
  checkSourceAvailability,
  executeResearchSearch,
  formatCapabilityIntrospection,
  getSourceDescriptor,
  introspectAllCapabilities,
  introspectCapability,
  listSourceDescriptors,
  runResearch,
  SearchProviderError,
  braveWebSearch,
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

function mockOk(results: unknown[]) {
  return async () =>
    new Response(JSON.stringify({ web: { results } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
}

async function main() {
  console.log("=== Rick Eyes Stage 3 capability audit ===\n");
  const prev = process.env[BRAVE_ENV_VAR];
  delete process.env[BRAVE_ENV_VAR];

  const root = path.join(process.cwd(), "src/lib/rick-research");
  for (const f of [
    "adapters/types.ts",
    "adapters/brave-search.ts",
    "execute-search.ts",
    "registry.ts",
    "pipeline.ts",
  ]) {
    try {
      await fs.access(path.join(root, f));
      pass(`module ${f}`, "present");
    } catch {
      gap(`module ${f}`, "missing");
    }
  }

  const brave = getSourceDescriptor(BRAVE_SOURCE_ID);
  if (
    brave?.capabilities.includes("GENERAL_WEB_SEARCH") &&
    brave.outputDataKinds.includes("LIVE") &&
    brave.requiresCredentials &&
    brave.credentialEnvVars?.includes(BRAVE_ENV_VAR)
  ) {
    pass("registry brave_search", "GENERAL_WEB_SEARCH + LIVE + credentials");
  } else gap("registry brave_search", JSON.stringify(brave));

  const missing = checkSourceAvailability(brave!, {
    capability: "GENERAL_WEB_SEARCH",
    mode: "live",
    requireLive: true,
  });
  if (!missing.available && missing.reasons.includes("MISSING_CREDENTIALS")) {
    pass("MISSING_CREDENTIALS without key", missing.reasons.join(","));
  } else gap("MISSING_CREDENTIALS without key", JSON.stringify(missing));

  process.env[BRAVE_ENV_VAR] = "audit-secret-never-emit";
  const intro = introspectCapability("GENERAL_WEB_SEARCH", "live");
  const printed = formatCapabilityIntrospection([intro]);
  if (
    !printed.includes("audit-secret-never-emit") &&
    !JSON.stringify(listSourceDescriptors()).includes("audit-secret-never-emit")
  ) {
    pass("credential never in introspection", "env name only");
  } else gap("credential never in introspection", "LEAK");

  if (intro.liveAdapters >= 1 && intro.status === "AVAILABLE") {
    pass("introspection AVAILABLE with key", `liveAdapters=${intro.liveAdapters}`);
  } else gap("introspection AVAILABLE with key", JSON.stringify(intro));

  try {
    const r = await braveWebSearch(
      { query: "AI video trends", runId: "rr_audit", maxResults: 5 },
      {
        apiKey: "k",
        fetchImpl: mockOk([
          {
            title: "Example",
            url: "https://example.com/a",
            description: "hello",
          },
        ]),
      },
    );
    if (
      r.results.length === 1 &&
      r.results[0].dataKind === "LIVE" &&
      r.results[0].url === "https://example.com/a" &&
      r.provider === "brave"
    ) {
      pass("mocked Brave → LIVE evidence", r.results[0].id);
    } else gap("mocked Brave → LIVE evidence", JSON.stringify(r));
  } catch (e) {
    gap("mocked Brave → LIVE evidence", e instanceof Error ? e.message : String(e));
  }

  const fail = await executeResearchSearch({
    query: "x",
    mode: "live",
    requireLive: true,
    braveDeps: {
      apiKey: "k",
      fetchImpl: async () => new Response("no", { status: 503 }),
    },
  });
  if (
    fail.status === "FAILED" &&
    fail.errorCode === "PROVIDER_UNAVAILABLE" &&
    fail.evidence.length === 0
  ) {
    pass("provider failure typed", fail.errorCode);
  } else gap("provider failure typed", JSON.stringify(fail));

  const liveFail = await runResearch({
    question: "online business trends",
    mode: "live",
    braveDeps: {
      apiKey: "k",
      fetchImpl: async () => new Response("no", { status: 503 }),
    },
  });
  if (
    liveFail.status === "failed" &&
    !liveFail.evidence.some((e) => e.dataKind === "FIXTURE") &&
    /LIVE RESEARCH FAILED/i.test(liveFail.error ?? liveFail.warnings.join(" "))
  ) {
    pass("CRITICAL no fixture fallback", liveFail.error ?? "failed");
  } else gap("CRITICAL no fixture fallback", JSON.stringify({
    status: liveFail.status,
    kinds: liveFail.evidence.map((e) => e.dataKind),
    error: liveFail.error,
  }));

  const fixture = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  if (fixture.evidence.some((e) => e.dataKind === "FIXTURE")) {
    pass("fixture pipeline preserved", fixture.status);
  } else gap("fixture pipeline preserved", "no FIXTURE evidence");

  // Security: adapter not imported by client components
  const appDir = path.join(process.cwd(), "src");
  const clientHits: string[] = [];
  async function walk(dir: string) {
    const ents = await fs.readdir(dir, { withFileTypes: true });
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === "node_modules" || e.name === ".next") continue;
        await walk(p);
      } else if (/\.(tsx|jsx)$/.test(e.name)) {
        const text = await fs.readFile(p, "utf8");
        if (
          text.includes("brave-search") ||
          text.includes("BRAVE_SEARCH_API_KEY") ||
          text.includes("execute-search")
        ) {
          clientHits.push(path.relative(process.cwd(), p));
        }
      }
    }
  }
  await walk(appDir);
  if (clientHits.length === 0) {
    pass("no client import of Brave adapter", "tsx/jsx clean");
  } else gap("no client import of Brave adapter", clientHits.join(","));

  // Capability matrix snapshot
  const matrix = introspectAllCapabilities("live");
  console.log("\n--- Capability matrix (live) ---");
  console.log(
    formatCapabilityIntrospection(
      matrix.filter((r) =>
        [
          "GENERAL_WEB_SEARCH",
          "PAGE_FETCH",
          "MARKET_RESEARCH",
          "YOUTUBE_RESEARCH",
          "ETSY_RESEARCH",
          "NEWS_SEARCH",
        ].includes(r.capability),
      ),
    ),
  );

  // Optional real API (one call)
  const realKey = prev?.trim() || process.env[BRAVE_ENV_VAR]?.trim();
  if (realKey && realKey !== "audit-secret-never-emit") {
    process.env[BRAVE_ENV_VAR] = realKey;
    try {
      const live = await braveWebSearch({
        query: "artificial intelligence news",
        maxResults: 5,
        runId: "rr_optional_live",
      });
      if (live.results.length >= 1 && live.results.every((e) => e.dataKind === "LIVE")) {
        pass(
          "optional real Brave API",
          `count=${live.results.length} provider=${live.provider}`,
        );
      } else partial("optional real Brave API", "unexpected shape");
    } catch (e) {
      if (e instanceof SearchProviderError) {
        partial("optional real Brave API", `${e.code}: ${e.message}`);
      } else {
        partial("optional real Brave API", String(e));
      }
    }
  } else {
    partial("optional real Brave API", "skipped — BRAVE_SEARCH_API_KEY not set");
  }

  if (prev === undefined) delete process.env[BRAVE_ENV_VAR];
  else process.env[BRAVE_ENV_VAR] = prev;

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
