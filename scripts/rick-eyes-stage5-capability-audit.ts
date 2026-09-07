/**
 * Rick Eyes Stage 5 capability audit.
 * Run: npm run audit:eyes-stage5
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  assessEvidenceQuality,
  assessSourceCredibility,
  classifySource,
  runResearch,
} from "../src/lib/rick-research";
import type { ResearchEvidence } from "../src/lib/rick-research";

type Row = { item: string; status: "PASS" | "PARTIAL" | "GAP"; evidence: string };
const rows: Row[] = [];

function pass(item: string, evidence: string) {
  rows.push({ item, status: "PASS", evidence });
  console.log(`PASS  ${item} — ${evidence}`);
}
function gap(item: string, evidence: string) {
  rows.push({ item, status: "GAP", evidence });
  console.log(`GAP   ${item} — ${evidence}`);
}

function ev(p: Partial<ResearchEvidence> & { id: string; sourceName: string }): ResearchEvidence {
  return {
    runId: "rr_audit",
    query: "q",
    dataKind: "LIVE",
    sourceType: "web",
    retrievedAt: "2026-09-07T12:00:00.000Z",
    claims: [],
    ...p,
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 5 capability audit ===\n");
  const root = path.join(process.cwd(), "src/lib/rick-research");
  for (const f of [
    "assess.ts",
    "assess-credibility.ts",
    "assess-evidence-quality.ts",
    "source-classify.ts",
  ]) {
    try {
      await fs.access(path.join(root, f));
      pass(`module ${f}`, "present");
    } catch {
      gap(`module ${f}`, "missing");
    }
  }

  // Reuse Phase 2 credibility.ts still present
  try {
    await fs.access(path.join(root, "credibility.ts"));
    pass("Phase 2 credibility.ts retained", "rankDocsByCredibility still available");
  } catch {
    gap("Phase 2 credibility.ts retained", "missing");
  }

  const company = ev({
    id: "c1",
    url: "https://acme.example.com/pricing",
    sourceName: "acme.example.com",
    rawEvidence: "Plan costs $29/month.",
    metadata: { evidenceKind: "PAGE_CONTENT" },
  });
  // .example.com may be UNKNOWN or COMPANY - use productx.com
  const company2 = ev({
    id: "c2",
    url: "https://acme.com/pricing",
    sourceName: "acme.com",
    title: "Pricing",
    rawEvidence: "Plan costs $29/month. Best product ever.",
    metadata: { evidenceKind: "PAGE_CONTENT" },
  });

  const aFeat = assessSourceCredibility(company2, { purpose: "PRODUCT_FEATURE" });
  const aQual = assessSourceCredibility(company2, { purpose: "PRODUCT_QUALITY" });
  if (
    aFeat.overall.basis === "HEURISTIC" &&
    aFeat.band &&
    (aFeat.authority.value !== aQual.authority.value ||
      aFeat.independence.value !== aQual.independence.value)
  ) {
    pass("CRITICAL contextual company purpose", `featureAuth=${aFeat.authority.value} qualAuth=${aQual.authority.value}`);
  } else gap("CRITICAL contextual company purpose", "identical or missing");

  const reddit = ev({
    id: "r1",
    url: "https://www.reddit.com/r/Etsy/comments/x",
    sourceName: "reddit.com",
    rawEvidence: "Fees are frustrating.",
    metadata: { evidenceKind: "PAGE_CONTENT" },
  });
  const pain = assessSourceCredibility(reddit, { purpose: "CUSTOMER_PAIN" });
  const pol = assessSourceCredibility(reddit, { purpose: "POLICY" });
  if (pain.authority.value > pol.authority.value) {
    pass("CRITICAL community contextual", `pain=${pain.authority.value} policy=${pol.authority.value}`);
  } else gap("CRITICAL community contextual", "community treated as uniformly bad/good");

  const snip = ev({
    id: "s1",
    url: "https://example.com/a",
    sourceName: "example.com",
    excerpt: "snippet",
    metadata: { evidenceKind: "SEARCH_RESULT", searchProvider: "brave" },
  });
  const page = ev({
    id: "p1",
    url: "https://example.com/a",
    sourceName: "example.com",
    rawEvidence: "Fetched body with enough text for quality assessment of this page.",
    metadata: { evidenceKind: "PAGE_CONTENT" },
  });
  const qs = assessEvidenceQuality(snip);
  const qp = assessEvidenceQuality(page);
  if (
    qs.warnings.includes("SEARCH_SNIPPET_NOT_PAGE_VERIFIED") &&
    qp.directness.value > qs.directness.value &&
    qp.warnings.includes("FETCHED_PAGE_NOT_AUTOMATICALLY_TRUE")
  ) {
    pass("CRITICAL search vs page", `snipDir=${qs.directness.value} pageDir=${qp.directness.value}`);
  } else gap("CRITICAL search vs page", JSON.stringify({ qs, qp }));

  if (classifySource(ev({ id: "o", url: "https://example.org/x", sourceName: "example.org" })) === "UNKNOWN") {
    pass(".org not auto-authority", "UNKNOWN");
  } else gap(".org not auto-authority", classifySource(ev({ id: "o", url: "https://example.org/x", sourceName: "example.org" })));

  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  if (
    (run.sourceCredibilityAssessments?.length ?? 0) >= 1 &&
    (run.evidenceQualityAssessments?.length ?? 0) >= 1 &&
    run.evidence.every((e) => e.dataKind === "FIXTURE" || e.dataKind === "UNKNOWN")
  ) {
    pass("pipeline attaches assessments", `cred=${run.sourceCredibilityAssessments!.length}`);
  } else gap("pipeline attaches assessments", "missing");

  // Stage 6 not started
  const stage6 = ["claim-extract.ts", "extract-claims.ts"];
  let found6 = false;
  for (const f of stage6) {
    try {
      await fs.access(path.join(root, f));
      found6 = true;
    } catch {
      /* ok */
    }
  }
  if (!found6) pass("Stage 6 not started", "no claim extraction modules");
  else gap("Stage 6 not started", "modules present");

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

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
