/**
 * Rick Eyes Stage 7 capability audit.
 * Run: npm run audit:eyes-stage7
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  countDistinctSources,
  runResearch,
  statementSupportedByClaims,
  synthesizeFromClaims,
} from "../src/lib/rick-research";
import type { ResearchClaim, ResearchEvidence } from "../src/lib/rick-research";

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

function ev(id: string, text: string, extra: Partial<ResearchEvidence> = {}): ResearchEvidence {
  const { id: _id, metadata: metaIn, ...rest } = extra;
  return {
    runId: "rr_a",
    query: "q",
    title: "t",
    sourceName: "example.com",
    sourceType: "web",
    url: `https://example.com/${id}`,
    dataKind: "LIVE",
    retrievedAt: "2026-09-07T12:00:00.000Z",
    rawEvidence: text,
    claims: [],
    ...rest,
    id,
    metadata: { evidenceKind: "PAGE_CONTENT", ...(metaIn ?? {}) },
  };
}

function cl(
  id: string,
  text: string,
  evidenceIds: string[],
  category?: ResearchClaim["category"],
): ResearchClaim {
  return {
    id,
    text,
    kind: "reported",
    evidenceIds,
    category,
    truthStatus: "NOT_EVALUATED",
    createdAt: "2026-09-07T12:00:00.000Z",
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 7 capability audit ===\n");
  const root = path.join(process.cwd(), "src/lib/rick-research");
  for (const f of [
    "synthesis/synthesize.ts",
    "synthesis/support.ts",
    "synthesis/format.ts",
    "synthesis/index.ts",
  ]) {
    try {
      await fs.access(path.join(root, f));
      pass(`module ${f}`, "present");
    } catch {
      gap(`module ${f}`, "missing");
    }
  }

  const e1 = ev("e1", "Plan = $29/month", {
    url: "https://a.com/p",
    sourceName: "a.com",
  });
  const e2 = ev("e2", "Plan = $29/month", {
    url: "https://b.com/p",
    sourceName: "b.com",
  });
  const syn = synthesizeFromClaims(
    [
      cl("c1", "The plan costs $29/month.", ["e1"], "PRICE"),
      cl("c2", "The plan costs $29/month.", ["e2"], "PRICE"),
    ],
    { runId: "rr_a", mode: "live", evidence: [e1, e2], query: "price?" },
  );
  if (
    syn.statements.some(
      (s) =>
        s.claimIds.length > 0 &&
        s.evidenceIds.length > 0 &&
        /\$29/.test(s.text),
    )
  ) {
    pass("DoD grouped pricing synthesis", `n=${syn.statements.length}`);
  } else gap("DoD grouped pricing synthesis", JSON.stringify(syn.statements));

  const hall = statementSupportedByClaims(
    "Product offers HIPAA compliance.",
    "SUMMARY",
    [
      cl("h1", "Product includes automatic backups.", ["e1"], "FEATURE"),
      cl("h2", "Product includes file export.", ["e2"], "FEATURE"),
    ],
  );
  if (!hall.ok) pass("CRITICAL anti-hallucination", hall.reason ?? "rejected");
  else gap("CRITICAL anti-hallucination", "accepted");

  const invent = statementSupportedByClaims(
    "Market is $12B.",
    "SUMMARY",
    [
      cl("m1", "Market estimate is $10B.", ["e1"], "MARKET"),
      cl("m2", "Market estimate is $14B.", ["e2"], "MARKET"),
    ],
  );
  if (!invent.ok) pass("CRITICAL no invented midpoint", invent.reason ?? "rejected");
  else gap("CRITICAL no invented midpoint", "accepted $12B");

  const fees = synthesizeFromClaims(
    [
      cl("f1", "Fee is 10%.", ["e1"], "PRICE"),
      cl("f2", "Fee is 12%.", ["e2"], "PRICE"),
    ],
    { runId: "rr_a", mode: "live", evidence: [e1, e2] },
  );
  if (
    fees.statements.some(
      (s) => s.kind === "UNRESOLVED_DIFFERENCE" && /10%/.test(s.text) && /12%/.test(s.text),
    )
  ) {
    pass("CRITICAL unresolved difference", "10% vs 12%");
  } else gap("CRITICAL unresolved difference", JSON.stringify(fees.statements));

  const snip = ev("snip", "Fee is 5%.", {
    url: "https://help.example.com/fees",
    metadata: { evidenceKind: "SEARCH_RESULT", searchProvider: "brave" },
  });
  const page = ev("page", "Fee is 5%.", {
    url: "https://help.example.com/fees",
    metadata: {
      evidenceKind: "PAGE_CONTENT",
      discoveredFromEvidenceId: "snip",
    },
  });
  const cnt = countDistinctSources(
    ["snip", "page"],
    new Map([
      [snip.id, snip],
      [page.id, page],
    ]),
  );
  if (cnt.distinctSourceCount === 1) {
    pass("CRITICAL search/page provenance", "1 underlying source");
  } else gap("CRITICAL search/page provenance", `count=${cnt.distinctSourceCount}`);

  const fixEv = ev("fix", "Fixture 99%", { dataKind: "FIXTURE" });
  const liveEv = ev("live", "Live 5%", { dataKind: "LIVE", url: "https://live.example/x" });
  const liveSyn = synthesizeFromClaims(
    [
      cl("lf", "Fee is 5%.", ["live"], "PRICE"),
      cl("ff", "Fee is 99%.", ["fix"], "PRICE"),
    ],
    { runId: "rr_a", mode: "live", evidence: [liveEv, fixEv] },
  );
  if (
    liveSyn.warnings.some((w) => /FIXTURE_CONTAMINATION/i.test(w)) &&
    !liveSyn.statements.some((s) => /99%/.test(s.text))
  ) {
    pass("CRITICAL fixture contamination", "blocked");
  } else gap("CRITICAL fixture contamination", JSON.stringify(liveSyn));

  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  if (Array.isArray(run.syntheses) && (run.extractedClaims?.length ?? 0) >= 0) {
    pass("pipeline stores syntheses", `syn=${run.syntheses!.length}`);
  } else gap("pipeline stores syntheses", "missing");

  // Stage 13+ not started (Stage 12 conflict-resolution.ts exists)
  const s13 = ["opportunity-scoring-eyes.ts", "research-opportunity-bridge.ts"];
  let found = false;
  for (const f of s13) {
    try {
      await fs.access(path.join(root, f));
      found = true;
    } catch {
      /* ok */
    }
  }
  if (!found) pass("Stage 13 not started", "no opportunity-bridge modules");
  else gap("Stage 13 not started", "found opportunity-bridge modules");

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
