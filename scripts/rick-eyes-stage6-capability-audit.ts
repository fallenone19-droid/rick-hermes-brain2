/**
 * Rick Eyes Stage 6 capability audit.
 * Run: npm run audit:eyes-stage6
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  claimSupportedByEvidence,
  extractClaimsFromEvidence,
  extractClaimsFromEvidenceList,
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

function ev(id: string, text: string, meta?: ResearchEvidence["metadata"]): ResearchEvidence {
  return {
    id,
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
    metadata: { evidenceKind: "PAGE_CONTENT", ...meta },
  };
}

async function main() {
  console.log("=== Rick Eyes Stage 6 capability audit ===\n");
  const root = path.join(process.cwd(), "src/lib/rick-research");
  for (const f of [
    "claims/extract.ts",
    "claims/support.ts",
    "claims/format.ts",
    "claims/index.ts",
  ]) {
    try {
      await fs.access(path.join(root, f));
      pass(`module ${f}`, "present");
    } catch {
      gap(`module ${f}`, "missing");
    }
  }

  const r = extractClaimsFromEvidence(
    ev(
      "p1",
      "Our Pro plan costs $49/month and includes 10 users. Annual billing saves 20%.",
    ),
  );
  if (
    r.claims.length >= 2 &&
    r.claims.every((c) => c.kind === "reported" && c.truthStatus === "NOT_EVALUATED")
  ) {
    pass("DoD multi-claim pricing", `n=${r.claims.length}`);
  } else gap("DoD multi-claim pricing", JSON.stringify(r.claims.map((c) => c.text)));

  const hall = claimSupportedByEvidence(
    "The software guarantees 99.99% uptime.",
    "The software includes automatic backups.",
    ev("h", "The software includes automatic backups."),
  );
  if (!hall.ok) pass("CRITICAL anti-hallucination", hall.reason ?? "rejected");
  else gap("CRITICAL anti-hallucination", "accepted unsupported claim");

  const neg = extractClaimsFromEvidence(ev("n", "The service does not charge setup fees."));
  if (
    neg.claims.some((c) => /does not charge setup fees/i.test(c.text)) &&
    !neg.claims.some(
      (c) => /charges setup fees/i.test(c.text) && !/not|don't|doesn't/i.test(c.text),
    )
  ) {
    pass("CRITICAL negation", neg.claims[0]?.text ?? "ok");
  } else gap("CRITICAL negation", JSON.stringify(neg.claims));

  const fc = extractClaimsFromEvidence(ev("f", "The market could reach $12B by 2030."));
  if (
    fc.claims.some(
      (c) =>
        /could reach|source/i.test(c.text) &&
        /12B|\$12B/i.test(c.text) &&
        !/\bwill reach\b/i.test(c.text),
    )
  ) {
    pass("CRITICAL uncertainty/forecast", fc.claims.map((c) => c.text).join(" | "));
  } else gap("CRITICAL uncertainty/forecast", JSON.stringify(fc.claims));

  const pain = extractClaimsFromEvidence(
    ev("pain", "I lost money on this product.", {
      /* reddit-like via URL set below */
    }),
  );
  // re-run with reddit URL
  const pain2 = extractClaimsFromEvidence({
    ...ev("pain2", "I lost money on this product."),
    url: "https://www.reddit.com/r/x/comments/1",
    sourceName: "reddit.com",
  });
  if (pain2.claims.some((c) => /one user reports/i.test(c.text))) {
    pass("CRITICAL community non-generalization", pain2.claims[0]!.text);
  } else gap("CRITICAL community non-generalization", JSON.stringify(pain2.claims));

  const snip: ResearchEvidence = {
    ...ev("s", "Industry grew by 80% last year."),
    rawEvidence: undefined,
    excerpt: "Industry grew by 80% last year.",
    metadata: { evidenceKind: "SEARCH_RESULT", searchProvider: "brave" },
  };
  const page = ev("sp", "Industry grew by 80% last year. Methodology notes included here.");
  page.url = snip.url;
  const list = extractClaimsFromEvidenceList([snip, page]);
  const snipResult = list.results.find((x) => x.evidenceId === snip.id);
  if ((snipResult?.claims.length ?? 0) === 0) {
    pass("CRITICAL page preferred over snippet", "snippet skipped");
  } else gap("CRITICAL page preferred over snippet", "snippet still extracted");

  const a = ev("a", "Fee equals 10%.");
  a.url = "https://a.test/fees";
  const b = ev("b", "Fee equals 12%.");
  b.url = "https://b.test/fees";
  const cross = extractClaimsFromEvidenceList([a, b]);
  if (
    cross.claims.some((c) => /10%/.test(c.text)) &&
    cross.claims.some((c) => /12%/.test(c.text))
  ) {
    pass("CRITICAL cross-source separate", "10% and 12% retained");
  } else gap("CRITICAL cross-source separate", JSON.stringify(cross.claims));

  const run = await runResearch({
    question: "Preschool educational stories niche viability?",
    mode: "fixture",
  });
  if (
    Array.isArray(run.extractedClaims) &&
    (run.sourceCredibilityAssessments?.length ?? 0) >= 1
  ) {
    pass("pipeline claims + assessments", `claims=${run.extractedClaims!.length}`);
  } else gap("pipeline claims + assessments", "missing");

  // Stage 8 not started (Stage 7 synthesis lives under synthesis/)
  const s8 = ["query-plan.ts", "query-planner.ts"];
  let found = false;
  for (const f of s8) {
    try {
      await fs.access(path.join(root, f));
      found = true;
    } catch {
      /* ok */
    }
  }
  if (!found) pass("Stage 8 not started", "no query planner modules");
  else gap("Stage 8 not started", "found query planner modules");

  void pain;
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
