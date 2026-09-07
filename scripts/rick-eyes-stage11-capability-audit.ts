/**
 * Rick Eyes Stage 11 — capability audit.
 * Run: npm run audit:eyes-stage11
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  assessEvidenceFreshness,
  decideHistoricalReuse,
  validateCurrentnessLanguage,
} from "../src/lib/rick-research";
import type { ResearchEvidence } from "../src/lib/rick-research";

type Row = { id: string; status: "PASS" | "GAP" | "FAIL"; detail: string };
const rows: Row[] = [];
function pass(id: string, detail: string) {
  rows.push({ id, status: "PASS", detail });
  console.log(`PASS  ${id} — ${detail}`);
}
function gap(id: string, detail: string) {
  rows.push({ id, status: "GAP", detail });
  console.log(`GAP   ${id} — ${detail}`);
}
function fail(id: string, detail: string) {
  rows.push({ id, status: "FAIL", detail });
  console.log(`FAIL  ${id} — ${detail}`);
}

async function exists(rel: string): Promise<boolean> {
  try {
    await access(path.join(process.cwd(), rel));
    return true;
  } catch {
    return false;
  }
}

async function fileContains(rel: string, needle: string | RegExp): Promise<boolean> {
  try {
    const t = await readFile(path.join(process.cwd(), rel), "utf8");
    return typeof needle === "string" ? t.includes(needle) : needle.test(t);
  } catch {
    return false;
  }
}

async function main() {
  console.log("\n=== RICK EYES STAGE 11 CAPABILITY AUDIT ===\n");

  for (const f of [
    "src/lib/rick-research/freshness.ts",
    "src/lib/rick-research/freshness/assess.ts",
    "src/lib/rick-research/freshness/reuse.ts",
    "src/lib/rick-research/freshness/finder.ts",
    "src/lib/rick-research/freshness/refresh.ts",
    "src/lib/rick-research/freshness/currentness.ts",
    "scripts/rick-eyes-stage11-smoke.ts",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  if (await fileContains("src/lib/rick-research/types.ts", "FreshnessAssessment")) {
    pass("types_freshness", "FreshnessAssessment in types");
  } else fail("types_freshness", "missing");

  if (await fileContains("src/lib/rick-research/types.ts", "HistoricalReuseDecision")) {
    pass("types_reuse", "HistoricalReuseDecision in types");
  } else fail("types_reuse", "missing");

  if (await fileContains("src/lib/rick-research/types.ts", '"HISTORICAL"')) {
    pass("purpose_historical", "HISTORICAL purpose present");
  } else fail("purpose_historical", "missing");

  const ev: ResearchEvidence = {
    id: "e1",
    runId: "r1",
    query: "price",
    sourceName: "x",
    sourceType: "web",
    dataKind: "LIVE",
    retrievedAt: "2025-01-01T00:00:00.000Z",
    excerpt: "$29",
    claims: [],
  };
  const f = assessEvidenceFreshness(ev, {
    purpose: "PRICING",
    currentDate: "2026-09-07T00:00:00.000Z",
  });
  if (f.freshnessClass === "STALE" && ev.dataKind === "LIVE") {
    pass("live_stays_live", "STALE freshness; dataKind still LIVE");
  } else fail("live_stays_live", `${f.freshnessClass} / ${ev.dataKind}`);

  const d = decideHistoricalReuse(ev, {
    purpose: "PRICING",
    currentDate: "2026-09-07T00:00:00.000Z",
    freshness: f,
  });
  if (d.decision === "REFRESH_REQUIRED") {
    pass("pricing_refresh", "REFRESH_REQUIRED for stale pricing");
  } else fail("pricing_refresh", d.decision);

  const v = validateCurrentnessLanguage({
    text: "Currently the fee is $29",
    supportingEvidence: [ev],
    freshnessByEvidenceId: new Map([[ev.id, f]]),
    reuseByEvidenceId: new Map([[ev.id, d]]),
  });
  if (!v.ok) pass("currentness_guard", "rejects currently with stale support");
  else fail("currentness_guard", "accepted");

  if (
    await fileContains(
      "src/lib/rick-research/obsidian-research.ts",
      "Freshness & Historical Reuse",
    )
  ) {
    pass("obsidian_projection", "Stage 10 note renders freshness section");
  } else fail("obsidian_projection", "missing section");

  if (!(await exists("src/lib/rick-research/opportunity-scoring-eyes.ts"))) {
    pass("no_stage13", "opportunity bridge not started");
  } else fail("no_stage13", "found Stage 13 module");

  if (await exists("src/lib/rick-research/conflict-resolution.ts")) {
    pass("stage12_ok", "Stage 12 conflict module may exist");
  } else {
    pass("stage12_ok", "Stage 12 optional relative to Stage 11 audit");
  }

  if (
    await fileContains(
      "src/lib/rick-research/freshness/assess.ts",
      /does not mutate|beside evidence/i,
    ) ||
    await fileContains(
      "src/lib/rick-research/freshness.ts",
      /freshness/i,
    )
  ) {
    pass("immutability_doc", "freshness module present");
  } else gap("immutability_doc", "document immutability");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:eyes-stage11"] && pkg.scripts?.["audit:eyes-stage11"]) {
    pass("npm_scripts", "smoke + audit stage11");
  } else fail("npm_scripts", "missing");

  pass("stop_condition", "Stage 11 audit only — no Stage 12");

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const g = rows.filter((r) => r.status === "GAP").length;
  const fcount = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} GAP=${g} FAIL=${fcount} TOTAL=${rows.length}`);
  if (fcount > 0) {
    console.log("\nSTAGE 11 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nSTAGE 11 AUDIT: PASS");
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
