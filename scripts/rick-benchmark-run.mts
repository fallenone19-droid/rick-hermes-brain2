#!/usr/bin/env -S npx tsx
/**
 * Rick's build benchmark (Michael, 2026-12-18).
 *   npx tsx scripts/rick-benchmark-run.mts --selftest                       no model: proves every hidden check passes the reference answer and fails an empty project
 *   npx tsx scripts/rick-benchmark-run.mts --out <dir> [--pipeline] [--tier 1|2] [--group js|kotlin|web] [--task <id>] [--limit N]    real run, needs OLLAMA_API_KEY in the environment
 * Writes <out>/results.jsonl (one line per task, appended as each finishes) and <out>/REPORT.md. The key is never printed or written.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BENCHMARK_TASKS } from "../src/lib/rick-benchmark/index";
import { seedAndroidTemplate } from "../src/lib/rick-android/android";
import { runOracle } from "../src/lib/rick-benchmark/oracles";
import { gitInitRepo, renderReport, runOneTask, type TaskRecord } from "../src/lib/rick-benchmark/run";
import { JOB_BUILDER_MODEL } from "../src/lib/rick-job-builder/builder";

const argv = process.argv.slice(2);
const arg = (n: string) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1]! : null; };

async function selftest(): Promise<number> {
  let bad = 0;
  const only = arg("--task");
  for (const t of BENCHMARK_TASKS.filter((x) => !only || x.id === only || only.split(",").includes(x.id))) {
    const ref = fs.mkdtempSync(path.join(os.tmpdir(), "bench-ref-"));
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "bench-empty-"));
    try {
      if (t.group === "android") { seedAndroidTemplate(ref, { commit: false }); seedAndroidTemplate(empty, { commit: false }); }
      for (const [f, c] of Object.entries(t.reference)) { fs.mkdirSync(path.dirname(path.join(ref, f)), { recursive: true }); fs.writeFileSync(path.join(ref, f), c); }
      const a = await runOracle(t, ref);
      const b = await runOracle(t, empty);
      // a page that exists but does nothing must fail too (the check cannot be satisfied by just having a file)
      let c = b;
      if (t.group === "web") {
        fs.writeFileSync(path.join(empty, "index.html"), "<!doctype html><html><body><p>hello</p></body></html>");
        c = await runOracle(t, empty);
      }
      const ok = a.passed && !b.passed && !b.skipped && !c.passed && !c.skipped;
      if (!ok) bad++;
      console.log(`${ok ? "ok  " : "BAD "} ${t.id}: reference ${a.passed ? "passes" : "FAILS (" + a.detail + ")"}, empty project ${b.passed ? "PASSES (check is useless)" : b.skipped ? "not judged" : "fails"}${t.group === "web" ? `, do-nothing page ${c.passed ? "PASSES (check is useless)" : c.skipped ? "not judged" : "fails"}` : ""}`);
    } finally {
      fs.rmSync(ref, { recursive: true, force: true });
      fs.rmSync(empty, { recursive: true, force: true });
    }
  }
  console.log(bad ? `${bad} task(s) have a broken check` : "all checks are sound");
  return bad ? 1 : 0;
}

async function real(): Promise<number> {
  const out = arg("--out");
  if (!out) { console.error("give --out <dir>"); return 2; }
  if (!process.env.OLLAMA_API_KEY) { console.error("OLLAMA_API_KEY is not set in this environment"); return 2; }
  const tier = Number(arg("--tier") || 0), group = arg("--group"), only = arg("--task"), limit = Number(arg("--limit") || 0);
  let tasks = BENCHMARK_TASKS.filter((t) => (!tier || (t.tier ?? 1) === tier) && (!group || t.group === group) && (!only || only.split(",").includes(t.id)));
  if (limit > 0) tasks = tasks.slice(0, limit);
  fs.mkdirSync(out, { recursive: true });
  const jobsRoot = path.join(out, "job-repos");
  fs.mkdirSync(jobsRoot, { recursive: true });
  const results = path.join(out, "results.jsonl");
  const done = new Set<string>(fs.existsSync(results) ? fs.readFileSync(results, "utf8").split("\n").filter(Boolean).map((l) => (JSON.parse(l) as TaskRecord).id) : []);
  const startedAt = new Date().toISOString();
  for (const t of tasks) {
    if (done.has(t.id)) continue; // resume
    const r = await runOneTask(t, { rootDir: jobsRoot, pipeline: argv.includes("--pipeline") });
    fs.appendFileSync(results, JSON.stringify(r) + "\n");
    console.log(`${r.hiddenSkipped ? "SKIP" : r.hiddenPassed ? "PASS" : "FAIL"} ${t.id} (${r.seconds}s, ${r.repairTurns} repairs)`);
  }
  const records = fs.readFileSync(results, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as TaskRecord);
  fs.writeFileSync(path.join(out, "REPORT.md"), renderReport(records, { model: JOB_BUILDER_MODEL, startedAt }));
  console.log(`report: ${path.join(out, "REPORT.md")}`);
  return 0;
}

void gitInitRepo; // exported for tests; the real run uses it through runOneTask
process.exit(await (argv.includes("--selftest") ? selftest() : real()));
