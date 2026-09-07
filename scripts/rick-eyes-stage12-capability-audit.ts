/**
 * Rick Eyes Stage 12 — capability audit.
 * Run: npm run audit:eyes-stage12
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  detectConflicts,
  resolveConflict,
  compareClaims,
} from "../src/lib/rick-research";
import type { ResearchClaim } from "../src/lib/rick-research";

type Row = { id: string; status: "PASS" | "GAP" | "FAIL"; detail: string };
const rows: Row[] = [];
function pass(id: string, detail: string) {
  rows.push({ id, status: "PASS", detail });
  console.log(`PASS  ${id} — ${detail}`);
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

function c(id: string, text: string): ResearchClaim {
  return {
    id,
    text,
    kind: "reported",
    evidenceIds: ["e"],
    category: "PRICE",
    subject: "fee",
    truthStatus: "NOT_EVALUATED",
    createdAt: "2026-09-07T12:00:00.000Z",
  };
}

async function main() {
  console.log("\n=== RICK EYES STAGE 12 CAPABILITY AUDIT ===\n");

  for (const f of [
    "src/lib/rick-research/conflict-resolution.ts",
    "src/lib/rick-research/conflict/detect.ts",
    "src/lib/rick-research/conflict/resolve.ts",
    "src/lib/rick-research/conflict/compare.ts",
    "scripts/rick-eyes-stage12-smoke.ts",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  if (await fileContains("src/lib/rick-research/types.ts", "ConflictResolution")) {
    pass("types_resolution", "ConflictResolution present");
  } else fail("types_resolution", "missing");

  if (await fileContains("src/lib/rick-research/types.ts", "NOT_ACTUALLY_CONFLICTING")) {
    pass("types_statuses", "Stage 12 statuses present");
  } else fail("types_statuses", "missing");

  const detected = detectConflicts(
    [c("a", "Fee is 5%"), c("b", "Fee is 6.5%")],
    { runId: "r", evidence: [] },
  );
  if (detected.length >= 1) pass("detect_works", `n=${detected.length}`);
  else fail("detect_works", "none");

  const res = resolveConflict(detected[0]!, {
    runId: "r",
    claims: [c("a", "Fee is 5%"), c("b", "Fee is 6.5%")],
    evidence: [],
  });
  if (res.rationale.length && !/truthProbability/i.test(res.rationale.join(" "))) {
    pass("resolve_explainable", res.status);
  } else fail("resolve_explainable", "bad");

  const cmp = compareClaims(
    c("a", "US fee is 5%"),
    c("b", "UK fee is 6%"),
  );
  if (!cmp.comparable || cmp.sameRegion === false) {
    pass("comparability", "regional scope handled");
  } else fail("comparability", JSON.stringify(cmp));

  if (
    await fileContains(
      "src/lib/rick-research/obsidian-research.ts",
      "Conflicts & Resolutions",
    )
  ) {
    pass("obsidian_section", "projection section present");
  } else fail("obsidian_section", "missing");

  if (!(await exists("src/lib/rick-research/opportunity-scoring-eyes.ts"))) {
    pass("no_opportunity_bridge", "opportunity scoring not integrated");
  } else fail("no_opportunity_bridge", "found");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:eyes-stage12"] && pkg.scripts?.["audit:eyes-stage12"]) {
    pass("npm_scripts", "ok");
  } else fail("npm_scripts", "missing");

  pass("stop_condition", "Stage 12 audit only — no next Eyes stage required here");

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nSTAGE 12 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nSTAGE 12 AUDIT: PASS");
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
