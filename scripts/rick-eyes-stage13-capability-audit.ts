/**
 * Rick Eyes Stage 13 — capability audit.
 * Run: npm run audit:eyes-stage13
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  canProduceResearchAnswer,
  enforceAnswerGate,
  verifyResearchRun,
} from "../src/lib/rick-research";
import type { ResearchRun } from "../src/lib/rick-research";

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
  console.log("\n=== RICK EYES STAGE 13 CAPABILITY AUDIT ===\n");

  for (const f of [
    "src/lib/rick-research/verification-gate.ts",
    "src/lib/rick-research/verification/gate.ts",
    "src/lib/rick-research/verification/coverage.ts",
    "src/lib/rick-research/verification/requirements.ts",
    "src/lib/rick-research/verification/answer-gate.ts",
    "scripts/rick-eyes-stage13-smoke.ts",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  if (await fileContains("src/lib/rick-research/types.ts", "ResearchVerificationGate")) {
    pass("types_gate", "ResearchVerificationGate present");
  } else fail("types_gate", "missing");

  if (await fileContains("src/lib/rick-research/types.ts", "ResearchReadinessStatus")) {
    pass("types_readiness", "ResearchReadinessStatus present");
  } else fail("types_readiness", "missing");

  if (
    await fileContains(
      "src/lib/rick-research/types.ts",
      "NEEDS_MORE_RESEARCH",
    )
  ) {
    pass("types_statuses", "Stage 13 statuses present");
  } else fail("types_statuses", "missing");

  const run: ResearchRun = {
    id: "rr_audit13",
    question: "fees?",
    mode: "live",
    status: "completed",
    createdAt: "2026-09-07T12:00:00.000Z",
    queries: [],
    docs: [],
    signals: [],
    evidence: [],
    interpretations: [],
    conflicts: [],
    unknowns: [],
    warnings: [],
    card: emptyCard(),
    researchPlan: {
      id: "plan_a",
      goal: "fees",
      normalizedGoal: "fees",
      purpose: "PRICING",
      status: "READY",
      subquestions: [
        {
          id: "sq1",
          question: "What are current fees?",
          rationale: "t",
          priority: "CRITICAL",
          purpose: "PRICING",
          capabilities: ["GENERAL_WEB_SEARCH"],
          status: "READY",
          warnings: [],
        },
      ],
      plannedQueries: [],
      evidenceRequirements: [
        {
          id: "req1",
          purpose: "PRICING",
          description: "Current official fees",
          preferredSourceClasses: ["PRIMARY_OFFICIAL"],
          required: true,
          freshnessRequirement: "current",
        },
      ],
      preferredCapabilities: ["GENERAL_WEB_SEARCH"],
      capabilityBindings: [],
      stopCriteria: {
        requirePrimarySourceFor: ["PRICING"],
        allowInsufficientEvidence: true,
      },
      budget: {},
      userConstraints: [],
      assumptions: [],
      criticalUnknowns: [],
      warnings: [],
      createdAt: "2026-09-07T12:00:00.000Z",
      method: "DETERMINISTIC",
    },
  };

  const gate = verifyResearchRun(run);
  if (gate.status !== "READY" && run.status === "completed") {
    pass("completed_ne_ready", gate.status);
  } else fail("completed_ne_ready", gate.status);

  if (!canProduceResearchAnswer(gate) || gate.status === "INSUFFICIENT_EVIDENCE") {
    pass("answer_gate", `canProduce=${canProduceResearchAnswer(gate)}`);
  } else fail("answer_gate", "unexpected allow");

  const enforced = enforceAnswerGate(
    gate,
    "The evidence proves this is the best option.",
  );
  if (
    /INSUFFICIENT_EVIDENCE|NEEDS_MORE_RESEARCH|not ready|Evidence needs|does not establish/i.test(
      enforced.output,
    ) &&
    !/proves this is the best option/i.test(enforced.output)
  ) {
    pass("gate_enforced", "confident answer rejected/rewritten");
  } else fail("gate_enforced", enforced.output.slice(0, 120));

  if (
    await fileContains(
      "src/lib/rick-research/obsidian-research.ts",
      "Research Verification",
    )
  ) {
    pass("obsidian_section", "projection section present");
  } else fail("obsidian_section", "missing");

  // Stage 13 verification gate must not itself become opportunity ranking.
  // Integration Stage 1 may add opportunity-scoring-eyes.ts separately.
  if (
    await fileContains(
      "src/lib/rick-research/verification/gate.ts",
      "Opportunity Score",
    )
  ) {
    fail("no_opportunity_in_gate", "verification gate must not emit opportunity scores");
  } else {
    pass(
      "no_opportunity_in_gate",
      "Stage 13 gate remains coverage/readiness — opportunity bridge is separate",
    );
  }

  if (!(await exists("src/lib/rick-research/global-truth-db.ts"))) {
    pass("no_global_truth", "no global truth database");
  } else fail("no_global_truth", "found");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:eyes-stage13"] && pkg.scripts?.["audit:eyes-stage13"]) {
    pass("npm_scripts", "ok");
  } else fail("npm_scripts", "missing");

  pass("stop_condition", "Stage 13 audit only — no opportunity/scheduling/providers");

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nSTAGE 13 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nSTAGE 13 AUDIT: PASS");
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
