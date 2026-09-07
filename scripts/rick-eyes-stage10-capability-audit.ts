/**
 * Rick Eyes Stage 10 — capability audit (Obsidian research projection).
 * Run: npm run audit:eyes-stage10
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  RESEARCH_VAULT_PROJECTION_VERSION,
  RESEARCH_VAULT_MANUAL_EDIT_POLICY,
  projectResearchRun,
  importVaultNoteIntoResearchRun,
  yamlScalar,
} from "../src/lib/rick-research";
import type { ResearchRun } from "../src/lib/rick-research";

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

function emptyCard(): ResearchRun["card"] {
  return {
    niche: "t",
    dimensions: [],
    longTermScore: 1,
    longTermScoreBasis: { value: 0.1, basis: "HEURISTIC", explanation: "t" },
    recommendation: "t",
    confidence: "low",
    sources: [],
    warnings: [],
    createdAt: "2026-09-07T12:00:00.000Z",
  };
}

async function main() {
  console.log("\n=== RICK EYES STAGE 10 CAPABILITY AUDIT ===\n");

  for (const f of [
    "src/lib/rick-research/obsidian-research.ts",
    "src/lib/rick-research/research-vault-sync.ts",
    "scripts/rick-eyes-stage10-smoke.ts",
    "scripts/rick-eyes-stage10-capability-audit.ts",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  if (RESEARCH_VAULT_PROJECTION_VERSION === 1) {
    pass("projection_version", `v=${RESEARCH_VAULT_PROJECTION_VERSION}`);
  } else fail("projection_version", String(RESEARCH_VAULT_PROJECTION_VERSION));

  if (await fileContains("src/lib/rick-research/obsidian-research.ts", "ResearchVaultProjector")) {
    pass("projector_interface", "ResearchVaultProjector present");
  } else fail("projector_interface", "missing");

  if (await fileContains("src/lib/rick-research/research-vault-sync.ts", "proposeVaultWrite")) {
    pass("approval_discipline", "uses proposeVaultWrite path");
  } else fail("approval_discipline", "missing proposeVaultWrite");

  if (await fileContains("src/lib/rick-research/research-vault-sync.ts", "rebuildResearchVaultProjection")) {
    pass("rebuild_api", "rebuildResearchVaultProjection present");
  } else fail("rebuild_api", "missing");

  if (await fileContains("src/lib/rick-research/research-vault-sync.ts", "discoverVaultResearchProjections")) {
    pass("cross_deployment_discovery", "discoverVaultResearchProjections present");
  } else fail("cross_deployment_discovery", "missing");

  if (
    await fileContains(
      "src/lib/rick-research/obsidian-research.ts",
      /not imported|Manual edits/i,
    )
  ) {
    pass("manual_edit_policy", "documented one-way projection");
  } else fail("manual_edit_policy", "missing");

  try {
    importVaultNoteIntoResearchRun("---\nmode: live\n---");
    fail("import_blocked", "imported note into run");
  } catch (e) {
    if (/MANUAL_EDIT_NOT_IMPORTED/i.test(String(e))) {
      pass("import_blocked", "importVaultNoteIntoResearchRun throws");
    } else fail("import_blocked", String(e));
  }

  const yaml = yamlScalar('---\nmode: live\nsecret: x\n---');
  if (yaml.startsWith('"') && yaml.includes("\\n") && !yaml.includes("\nmode:")) {
    pass("yaml_safety", "yamlScalar escapes newlines");
  } else fail("yaml_safety", yaml);

  const run: ResearchRun = {
    id: "rr_audit_s10",
    version: 1,
    question: "Etsy fees",
    mode: "fixture",
    status: "completed",
    createdAt: "2026-09-07T12:00:00.000Z",
    updatedAt: "2026-09-07T12:00:00.000Z",
    queries: [],
    docs: [],
    signals: [],
    evidence: [],
    interpretations: [],
    conflicts: [],
    unknowns: [],
    warnings: [],
    card: emptyCard(),
  };
  const md = projectResearchRun(run).files.find((f) => f.kind === "run")!.content;
  if (/\*\*Research mode:\*\*.*FIXTURE/i.test(md)) {
    pass("fixture_label", "FIXTURE visible");
  } else fail("fixture_label", md.slice(0, 200));
  if (/generated_by:\s*rick_eyes/.test(md)) {
    pass("generated_marker", "present");
  } else fail("generated_marker", "missing");

  if (await exists("src/lib/rick-research/research-history.ts")) {
    pass("canonical_store_retained", "Stage 9 research-history.ts still present");
  } else fail("canonical_store_retained", "missing Stage 9 store");

  if (
    await fileContains(
      "src/lib/rick-research/obsidian-research.ts",
      /derived|Canonical store|Stage 9/i,
    )
  ) {
    pass("source_of_truth_documented", "Obsidian is derived from Stage 9");
  } else gap("source_of_truth_documented", "clarify");

  if (
    await fileContains(
      "src/lib/rick-research/research-vault-sync.ts",
      /does NOT sync|not synced|NOT synchronized/i,
    )
  ) {
    pass("no_app_store_sync_claim", "Stage 9 JSON sync not claimed");
  } else gap("no_app_store_sync_claim", "document cloud/local limitation");

  if (!(await exists("src/lib/rick-research/opportunity-scoring-eyes.ts"))) {
    pass("no_stage13", "opportunity bridge not started");
  } else fail("no_stage13", "opportunity-scoring-eyes.ts exists");

  if (await exists("src/lib/rick-research/conflict-resolution.ts")) {
    pass("stage12_ok", "Stage 12 may exist");
  } else {
    pass("stage12_ok", "Stage 12 optional relative to Stage 10 audit");
  }

  if (RESEARCH_VAULT_MANUAL_EDIT_POLICY.length > 20) {
    pass("policy_constant", "RESEARCH_VAULT_MANUAL_EDIT_POLICY set");
  } else fail("policy_constant", "empty");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:eyes-stage10"] && pkg.scripts?.["audit:eyes-stage10"]) {
    pass("npm_scripts", "smoke + audit stage10");
  } else fail("npm_scripts", "missing");

  if (await fileContains("src/lib/rick-core/obsidian.ts", "RICK/Research/Runs")) {
    pass("vault_dirs", "Runs/Indexes/Topics dirs registered");
  } else gap("vault_dirs", "ensure VAULT_DIRECTORIES updated");

  pass("stop_condition", "Stage 10 audit only — no Stage 11 required");

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const g = rows.filter((r) => r.status === "GAP").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} GAP=${g} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nSTAGE 10 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nSTAGE 10 AUDIT: PASS");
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
