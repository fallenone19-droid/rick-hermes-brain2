import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { RICK_EVAL_FIXTURES } from "@/lib/rick-evals/fixtures";
import { runRubricSelfCheck } from "@/lib/rick-evals/run";
import { isEngineInstalled, loadToolkitConfig, resolveInstalledPath, toolkitRoot } from "./registry";

/** Portable areas: pure text-pattern rubrics (rick/toolkit/evals/rubrics.json). */
export const PORTABLE_AREAS = ["code", "books", "video_scripts", "research"] as const;
type PortableArea = (typeof PORTABLE_AREAS)[number];

export type RubricCheck = { id: string; regex: string; flags?: string; mustMatch: boolean };
export type Rubrics = Record<PortableArea, RubricCheck[]>;
export type EvalCase = { id: string; area: PortableArea; candidate: string };

export type ToolkitEvalResult = {
  capability: "rick-evals";
  /** Engine that actually produced the result (may be a fallback). */
  engine: string;
  requestedEngine: string;
  mock: boolean;
  ok: boolean;
  total: number;
  passed: number;
  failed: { id: string; checks: string[] }[];
  /** Engines tried and skipped before this one, with the reason. */
  skipped: { engine: string; reason: string }[];
};

export function loadRubrics(repoRoot = process.cwd()): Rubrics {
  const file = path.join(toolkitRoot(repoRoot), "evals", "rubrics.json");
  return (JSON.parse(fs.readFileSync(file, "utf8")) as { areas: Rubrics }).areas;
}

export function portableCases(): EvalCase[] {
  const out: EvalCase[] = [];
  for (const area of PORTABLE_AREAS) {
    for (const c of RICK_EVAL_FIXTURES.areas[area] as { id: string; candidate: string }[]) {
      out.push({ id: c.id, area, candidate: c.candidate });
    }
  }
  return out;
}

/** promptfoo config: the echo provider returns the candidate text unchanged, so no model, key or network is involved. */
export function buildPromptfooConfig(cases: EvalCase[], rubrics: Rubrics) {
  return {
    description: "Rick evals (fixed golden candidates, deterministic rubric)",
    prompts: ["{{candidate}}"],
    providers: ["echo"],
    tests: cases.map((c) => ({
      description: c.id,
      vars: { candidate: c.candidate },
      metadata: { caseId: c.id, area: c.area },
      assert: rubrics[c.area].map((r) => ({
        type: "javascript",
        metric: r.id,
        value: `${r.mustMatch ? "" : "!"}new RegExp(${JSON.stringify(r.regex)}, ${JSON.stringify(r.flags ?? "")}).test(output)`,
      })),
    })),
  };
}

type Engine = {
  id: string;
  run(opts: { repoRoot: string; cases: EvalCase[]; rubrics: Rubrics }): { passed: number; total: number; failed: { id: string; checks: string[] }[] };
};

const SAFE_ENV = { PROMPTFOO_DISABLE_TELEMETRY: "1", PROMPTFOO_DISABLE_UPDATE: "1", PROMPTFOO_DISABLE_SHARING: "1", DEEPEVAL_TELEMETRY_OPT_OUT: "YES" };

function installedPath(repoRoot: string, capEngine: string): string {
  const cfg = loadToolkitConfig(repoRoot).capabilities["rick-evals"]!.engines[capEngine];
  return resolveInstalledPath(cfg.installedAt!, repoRoot);
}

const promptfooEngine: Engine = {
  id: "promptfoo",
  run({ repoRoot, cases, rubrics }) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-pf-"));
    try {
      const cfgFile = path.join(tmp, "promptfooconfig.json");
      const outFile = path.join(tmp, "out.json");
      fs.writeFileSync(cfgFile, JSON.stringify(buildPromptfooConfig(cases, rubrics)));
      const entry = path.join(installedPath(repoRoot, "promptfoo"), "dist", "src", "entrypoint.js");
      const r = spawnSync(process.execPath, [entry, "eval", "-c", cfgFile, "--no-cache", "--no-write", "-o", outFile], {
        encoding: "utf8",
        timeout: 180_000,
        env: { ...process.env, ...SAFE_ENV, PROMPTFOO_CONFIG_DIR: path.join(tmp, "cfg") },
      });
      if (!fs.existsSync(outFile)) throw new Error(`promptfoo_no_output:${(r.stderr || "").slice(0, 200)}`);
      const rows = (JSON.parse(fs.readFileSync(outFile, "utf8")) as {
        results: { results: { success: boolean; testCase: { metadata?: { caseId?: string } }; gradingResult?: { componentResults?: { pass: boolean; assertion?: { metric?: string } }[] } }[] };
      }).results.results;
      const failed = rows
        .filter((x) => !x.success)
        .map((x) => ({
          id: x.testCase.metadata?.caseId ?? "?",
          checks: (x.gradingResult?.componentResults ?? []).filter((c) => !c.pass).map((c) => c.assertion?.metric ?? "?"),
        }));
      return { passed: rows.length - failed.length, total: rows.length, failed };
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  },
};

const deepevalEngine: Engine = {
  id: "deepeval",
  run({ repoRoot, cases, rubrics }) {
    const py = installedPath(repoRoot, "deepeval");
    const runner = path.join(toolkitRoot(repoRoot), "evals", "deepeval_runner.py");
    const r = spawnSync(py, ["-I", runner], {
      input: JSON.stringify({ cases, rubrics }),
      encoding: "utf8",
      timeout: 180_000,
      env: { ...process.env, ...SAFE_ENV },
    });
    if (r.status !== 0) throw new Error(`deepeval_failed:${(r.stderr || "").slice(-200)}`);
    const res = (JSON.parse(r.stdout) as { results: { id: string; passed: boolean; failed: string[] }[] }).results;
    const failed = res.filter((x) => !x.passed).map((x) => ({ id: x.id, checks: x.failed }));
    return { passed: res.length - failed.length, total: res.length, failed };
  },
};

/** The existing in-repo graders: always available, also covers the listings area. */
const builtinEngine: Engine = {
  id: "builtin",
  run() {
    const report = runRubricSelfCheck();
    const cases = report.areas.flatMap((a) => a.cases);
    const failed = cases.filter((c) => !c.passed).map((c) => ({ id: c.id, checks: c.checks.filter((k) => !k.pass).map((k) => k.id) }));
    return { passed: cases.length - failed.length, total: cases.length, failed };
  },
};

const ENGINES: Record<string, Engine> = { promptfoo: promptfooEngine, deepeval: deepevalEngine, builtin: builtinEngine };

/**
 * The one entry point Rick calls. Tries the configured engine, then each fallback, and says which ran.
 * `mock: true` answers without spawning anything (for tests and machines with nothing installed).
 */
export function runToolkitEvals(opts: { repoRoot?: string; engine?: string; mock?: boolean } = {}): ToolkitEvalResult {
  const repoRoot = opts.repoRoot ?? process.cwd();
  const cap = loadToolkitConfig(repoRoot).capabilities["rick-evals"];
  if (!cap) throw new Error("rick_evals_not_configured");
  const requested = opts.engine ?? cap.engine;
  if (opts.mock) {
    return { capability: "rick-evals", engine: requested, requestedEngine: requested, mock: true, ok: true, total: 0, passed: 0, failed: [], skipped: [] };
  }
  const order = [requested, ...(cap.fallback ?? []).filter((e) => e !== requested)];
  const skipped: ToolkitEvalResult["skipped"] = [];
  const cases = portableCases();
  const rubrics = loadRubrics(repoRoot);
  for (const id of order) {
    const engine = ENGINES[id];
    const cfg = cap.engines[id];
    if (!engine || !cfg) {
      skipped.push({ engine: id, reason: "engine_not_configured" });
      continue;
    }
    if (!isEngineInstalled(cfg, repoRoot)) {
      skipped.push({ engine: id, reason: "not_installed" });
      continue;
    }
    try {
      const r = engine.run({ repoRoot, cases, rubrics });
      return { capability: "rick-evals", engine: id, requestedEngine: requested, mock: false, ok: r.failed.length === 0 && r.total > 0, ...r, skipped };
    } catch (e) {
      skipped.push({ engine: id, reason: e instanceof Error ? e.message.slice(0, 160) : "error" });
    }
  }
  throw new Error(`rick_evals_no_engine_ran:${JSON.stringify(skipped)}`);
}
