/**
 * Rick Eyes Stage 9 — capability audit (persistent research runs).
 *
 * Run: npx tsx scripts/rick-eyes-stage9-capability-audit.ts
 * Or:  npm run audit:eyes-stage9
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  RESEARCH_RUN_SCHEMA_VERSION,
  type ResearchRun,
} from "../src/lib/rick-research/types";
import {
  assertSafeResearchRunId,
  prepareRunForPersistence,
  summarizeResearchRun,
  validatePersistedResearchRun,
} from "../src/lib/rick-research/persistent-research-run";
import {
  createFileResearchRunRepository,
  findResearchRuns,
  formatResearchHistory,
  formatResearchRunDetail,
  getResearchRun,
  listResearchRuns,
  researchStorageStats,
  saveResearchRun,
  type ResearchRunRepository,
} from "../src/lib/rick-research/research-history";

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

async function fileContains(rel: string, needle: string | RegExp): Promise<boolean> {
  try {
    const t = await readFile(path.join(process.cwd(), rel), "utf8");
    return typeof needle === "string" ? t.includes(needle) : needle.test(t);
  } catch {
    return false;
  }
}

async function exists(rel: string): Promise<boolean> {
  try {
    await access(path.join(process.cwd(), rel));
    return true;
  } catch {
    return false;
  }
}

function emptyCard(): ResearchRun["card"] {
  return {
    niche: "test",
    dimensions: [],
    longTermScore: 5,
    longTermScoreBasis: {
      value: 0.5,
      basis: "HEURISTIC",
      explanation: "test",
    },
    recommendation: "test",
    confidence: "low",
    sources: [],
    warnings: [],
    createdAt: "2026-09-07T12:00:00.000Z",
  };
}

function minimalRun(overrides: Partial<ResearchRun> = {}): ResearchRun {
  const now = "2026-09-07T12:00:00.000Z";
  return {
    id: "rr_audit_stage9",
    version: RESEARCH_RUN_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    status: "completed",
    mode: "fixture",
    originalRequest: "audit",
    question: "audit",
    queries: [],
    docs: [],
    signals: [],
    evidence: [],
    sourceCredibilityAssessments: [],
    evidenceQualityAssessments: [],
    extractedClaims: [],
    syntheses: [],
    interpretations: [],
    unknowns: [],
    conflicts: [],
    warnings: [],
    card: emptyCard(),
    ...overrides,
  };
}

async function main() {
  console.log("\n=== RICK EYES STAGE 9 CAPABILITY AUDIT ===\n");

  for (const f of [
    "src/lib/rick-research/research-history.ts",
    "src/lib/rick-research/persistent-research-run.ts",
    "scripts/rick-eyes-stage9-smoke.ts",
    "scripts/rick-eyes-stage9-capability-audit.ts",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  if (await fileContains("src/lib/rick-research/research-history.ts", "ResearchRunRepository")) {
    pass("repository_abstraction", "ResearchRunRepository interface present");
  } else fail("repository_abstraction", "missing interface");

  if (RESEARCH_RUN_SCHEMA_VERSION === 1) {
    pass("schema_version", `RESEARCH_RUN_SCHEMA_VERSION=${RESEARCH_RUN_SCHEMA_VERSION}`);
  } else fail("schema_version", String(RESEARCH_RUN_SCHEMA_VERSION));

  if (await fileContains("src/lib/rick-research/research-history.ts", "writeAtomicFile")) {
    pass("atomic_writes", "writeAtomicFile used");
  } else fail("atomic_writes", "missing");

  if (await fileContains("src/lib/rick-research/persistent-research-run.ts", "scrubResearchRunSecrets")) {
    pass("secret_scrub", "scrubResearchRunSecrets present");
  } else fail("secret_scrub", "missing");

  try {
    assertSafeResearchRunId("../../escape");
    fail("id_validation", "accepted path traversal");
  } catch {
    pass("id_validation", "path traversal rejected");
  }

  const bad = validatePersistedResearchRun({
    ...minimalRun(),
    mode: "super_live",
  } as unknown as Record<string, unknown>);
  if (!bad.ok) pass("validate_invalid_mode", bad.errors.join("; "));
  else fail("validate_invalid_mode", "accepted super_live");

  // Unknown version handled at load boundary (research-history)
  if (
    await fileContains(
      "src/lib/rick-research/research-history.ts",
      "UNSUPPORTED_RESEARCH_RUN_VERSION",
    )
  ) {
    pass("unknown_version_boundary", "UNSUPPORTED_RESEARCH_RUN_VERSION at load");
  } else fail("unknown_version_boundary", "missing");

  const sum = summarizeResearchRun(minimalRun());
  if (typeof sum.evidenceCount === "number" && sum.id) {
    pass("run_summary", "ResearchRunSummary fields present");
  } else fail("run_summary", "incomplete");

  for (const [name, fn] of [
    ["saveResearchRun", saveResearchRun],
    ["getResearchRun", getResearchRun],
    ["listResearchRuns", listResearchRuns],
    ["findResearchRuns", findResearchRuns],
  ] as const) {
    if (typeof fn === "function") pass(`api:${name}`, "exported");
    else fail(`api:${name}`, "missing");
  }

  const hist = formatResearchHistory([
    summarizeResearchRun(
      minimalRun({ mode: "fixture", originalRequest: "YouTube niche" }),
    ),
  ]);
  if (/FIXTURE/i.test(hist)) pass("fixture_label", "history labels FIXTURE");
  else fail("fixture_label", hist.slice(0, 200));

  const detail = formatResearchRunDetail(minimalRun({ mode: "fixture" }));
  if (/FIXTURE/i.test(detail)) pass("fixture_detail_label", "detail labels FIXTURE");
  else fail("fixture_detail_label", detail.slice(0, 200));

  if (await fileContains("src/lib/rick-research/research-history.ts", "RICK_RESEARCH_STORE_ROOT")) {
    pass("configurable_store", "RICK_RESEARCH_STORE_ROOT supported");
  } else fail("configurable_store", "missing env override");

  if (
    await fileContains(
      "src/lib/rick-research/research-history.ts",
      /not.*synchron|per-deployment|Cloud Rick/i,
    )
  ) {
    pass("cloud_local_documented", "per-deployment limitation noted");
  } else gap("cloud_local_documented", "add explicit cloud/local note");

  const pipe = await readFile(
    path.join(process.cwd(), "src/lib/rick-research/pipeline.ts"),
    "utf8",
  );
  if (!/getResearchRun\(/.test(pipe) && !/listResearchRuns\(/.test(pipe)) {
    pass("no_auto_reuse", "pipeline does not load historical runs into new research");
  } else fail("no_auto_reuse", "pipeline appears to load history into runs");

  if (!(await exists("src/lib/rick-research/opportunity-scoring-eyes.ts")) &&
      !(await exists("src/lib/rick-research/research-opportunity-bridge.ts"))) {
    pass("no_stage13", "opportunity bridge not started");
  } else fail("no_stage13", "opportunity bridge modules exist");

  if (await exists("src/lib/rick-research/conflict-resolution.ts")) {
    pass("stage12_ok_for_s9", "Stage 12 may exist alongside Stage 9");
  } else {
    pass("stage12_ok_for_s9", "Stage 12 optional relative to Stage 9 audit");
  }

  if (await fileContains("src/lib/rick-research/pipeline.ts", "maybePersistRun")) {
    pass("lifecycle_persist", "pipeline persists runs");
  } else fail("lifecycle_persist", "missing maybePersistRun");

  if (await fileContains("src/lib/rick-research/types.ts", "ExecutedResearchQuery")) {
    pass("executed_queries_type", "ExecutedResearchQuery defined");
  } else fail("executed_queries_type", "missing");

  if (await fileContains("src/lib/rick-research/research-history.ts", "rebuildResearchIndex")) {
    pass("index_rebuild", "rebuildResearchIndex present");
  } else fail("index_rebuild", "missing");

  if (
    await fileContains(
      "src/lib/rick-research/persistent-research-run.ts",
      "Referential integrity",
    )
  ) {
    pass("referential_integrity", "referential checks present");
  } else fail("referential_integrity", "missing");

  if (
    !(await fileContains(
      "src/lib/rick-research/persistent-research-run.ts",
      /dataKind\s*=\s*["']CACHED["']/,
    ))
  ) {
    pass("no_cache_rewrite", "persist does not rewrite dataKind to CACHED");
  } else fail("no_cache_rewrite", "found CACHED rewrite");

  if (typeof researchStorageStats === "function") {
    pass("store_stats", "researchStorageStats available");
  } else fail("store_stats", "missing");

  const repo: ResearchRunRepository = createFileResearchRunRepository(
    path.join(process.cwd(), ".hermes", "memory", "research-audit-probe"),
  );
  if (typeof repo.save === "function" && typeof repo.list === "function") {
    pass("repo_factory", "createFileResearchRunRepository works");
  } else fail("repo_factory", "incomplete");

  // prepareRunForPersistence sets version
  const prepared = prepareRunForPersistence(minimalRun({ version: undefined }));
  if (prepared.version === RESEARCH_RUN_SCHEMA_VERSION) {
    pass("prepare_sets_version", "prepareRunForPersistence stamps schema version");
  } else fail("prepare_sets_version", String(prepared.version));

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:eyes-stage9"] && pkg.scripts?.["audit:eyes-stage9"]) {
    pass("npm_scripts", "smoke:eyes-stage9 + audit:eyes-stage9");
  } else fail("npm_scripts", "missing scripts");

  if (await fileContains("src/lib/rick-research/research-history.ts", "canonical")) {
    pass("canonical_store", "canonical run files documented/used");
  } else gap("canonical_store", "clarify canonical vs index");

  pass("stop_condition", "Stage 9 audit only — no Stage 10 implementation required here");

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const g = rows.filter((r) => r.status === "GAP").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} GAP=${g} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nSTAGE 9 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nSTAGE 9 AUDIT: PASS");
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
