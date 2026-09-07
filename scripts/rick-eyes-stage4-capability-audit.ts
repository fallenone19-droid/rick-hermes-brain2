/**
 * Rick Eyes Stage 4 capability audit.
 * Run: npm run audit:eyes-stage4
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  PAGE_FETCH_MAX_BYTES,
  PAGE_FETCH_MAX_TEXT_CHARS,
  PAGE_FETCH_SOURCE_ID,
  PAGE_FETCH_TIMEOUT_MS,
  executePageFetches,
  fetchResearchPage,
  getSourceDescriptor,
  introspectCapability,
  listSourceDescriptors,
  runResearch,
  validateResearchPageUrl,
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
  console.log("=== Rick Eyes Stage 4 capability audit ===\n");

  const root = path.join(process.cwd(), "src/lib/rick-research");
  for (const f of [
    "adapters/page-fetch-types.ts",
    "adapters/url-safety.ts",
    "adapters/html-extract.ts",
    "adapters/page-fetch.ts",
    "execute-page-fetch.ts",
  ]) {
    try {
      await fs.access(path.join(root, f));
      pass(`module ${f}`, "present");
    } catch {
      gap(`module ${f}`, "missing");
    }
  }

  const d = getSourceDescriptor(PAGE_FETCH_SOURCE_ID);
  if (d?.capabilities.includes("PAGE_FETCH") && d.outputDataKinds.includes("LIVE")) {
    pass("registry web_page_fetch", "PAGE_FETCH + LIVE");
  } else gap("registry web_page_fetch", JSON.stringify(d));

  const intro = introspectCapability("PAGE_FETCH", "live");
  if (intro.liveAdapters >= 1 && intro.status === "AVAILABLE") {
    pass("PAGE_FETCH introspection", `liveAdapters=${intro.liveAdapters}`);
  } else gap("PAGE_FETCH introspection", JSON.stringify(intro));

  // SSRF
  let hit = false;
  const ssrf = await fetchResearchPage(
    { url: "http://127.0.0.1/x", runId: "audit_ssrf" },
    {
      fetchImpl: async () => {
        hit = true;
        return new Response("x");
      },
    },
  );
  if (
    (ssrf.status === "BLOCKED_PRIVATE_TARGET" || ssrf.status === "INVALID_URL") &&
    !hit
  ) {
    pass("CRITICAL SSRF localhost", ssrf.status);
  } else gap("CRITICAL SSRF localhost", JSON.stringify({ status: ssrf.status, hit }));

  const priv = validateResearchPageUrl("http://10.0.0.5/");
  if (!priv.ok && priv.status === "BLOCKED_PRIVATE_TARGET") {
    pass("private range blocked", priv.reason);
  } else gap("private range blocked", JSON.stringify(priv));

  // Success + provenance
  const page = await fetchResearchPage(
    {
      url: "https://example.com/a",
      runId: "audit_page",
      discoveredFromEvidenceId: "evidence_search_123",
      searchTitle: "Search title",
      query: "q",
    },
    {
      fetchImpl: async () =>
        new Response(
          "<html><head><title>Page T</title></head><body><main><p>Enough extracted page text for research usefulness.</p></main></body></html>",
          { status: 200, headers: { "Content-Type": "text/html" } },
        ),
    },
  );
  if (
    page.status === "SUCCESS" &&
    page.evidence?.dataKind === "LIVE" &&
    page.evidence.metadata?.discoveredFromEvidenceId === "evidence_search_123" &&
    page.evidence.metadata?.evidenceKind === "PAGE_CONTENT"
  ) {
    pass("CRITICAL provenance + LIVE page evidence", page.evidence.id);
  } else gap("CRITICAL provenance + LIVE page evidence", JSON.stringify(page));

  // Limits documented in constants
  pass(
    "response limits",
    `timeout=${PAGE_FETCH_TIMEOUT_MS}ms maxBytes=${PAGE_FETCH_MAX_BYTES} maxText=${PAGE_FETCH_MAX_TEXT_CHARS}`,
  );

  // Multi partial
  const batch = await executePageFetches({
    runId: "audit_batch",
    targets: [
      { url: "https://example.com/1" },
      { url: "https://example.com/2" },
    ],
    pageFetchDeps: {
      fetchImpl: async (input) => {
        if (String(input).includes("/2")) return new Response("no", { status: 403 });
        return new Response(
          "<html><body><p>Useful page text content for source one here.</p></body></html>",
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      },
    },
  });
  if (batch.status === "PARTIAL" && batch.succeeded === 1 && batch.failed === 1) {
    pass("multi-page partial", `succeeded=${batch.succeeded} failed=${batch.failed}`);
  } else gap("multi-page partial", JSON.stringify(batch));

  // Fixture preserved
  const fix = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  if (fix.evidence.some((e) => e.dataKind === "FIXTURE")) {
    pass("fixture pipeline preserved", fix.status);
  } else gap("fixture pipeline preserved", "broken");

  // No client imports
  const appDir = path.join(process.cwd(), "src");
  const hits: string[] = [];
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
          text.includes("page-fetch") ||
          text.includes("execute-page-fetch") ||
          text.includes("url-safety")
        ) {
          hits.push(path.relative(process.cwd(), p));
        }
      }
    }
  }
  await walk(appDir);
  if (hits.length === 0) pass("no client page-fetch imports", "tsx/jsx clean");
  else gap("no client page-fetch imports", hits.join(","));

  // Stage 5 not started
  const stage5 = ["credibility-engine.ts", "source-credibility.ts"];
  const found5: string[] = [];
  for (const f of stage5) {
    try {
      await fs.access(path.join(root, f));
      found5.push(f);
    } catch {
      /* ok */
    }
  }
  if (found5.length === 0) pass("Stage 5 not started", "no credibility engine modules");
  else partial("Stage 5 not started", found5.join(","));

  console.log("\n--- Registry PAGE_FETCH sources ---");
  console.log(
    listSourceDescriptors()
      .filter((s) => s.capabilities.includes("PAGE_FETCH"))
      .map((s) => `${s.id} enabled=${s.enabled}`)
      .join("\n"),
  );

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
