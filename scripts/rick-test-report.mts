/**
 * Writes the report for the 24-hour no-limit test (RICK_TEST_MODE.json: started_at + hours) to
 *   RickVault/02 Current State/Claude Handoff/TEST-REPORT.md   (and a copy in Hermes: rick-test/REPORT.md)
 *
 *   npx tsx scripts/rick-test-report.mts [--start <iso>] [--end <iso>] [--out <file>] [--print]
 *
 * With no arguments it reports the test in RICK_TEST_MODE.json up to now (or its end). The doctor runs it once, right after the test ends.
 */
import fs from "node:fs";
import path from "node:path";
import { loadPackIndex, packForTask } from "../src/lib/rick-skill-packs/packs";
import { readRules } from "../src/lib/rick-skill-packs/rules";
import { buildTestReport, type JobRow, type VerdictRow } from "../src/lib/rick-test-report/test-report";
import { afterReport } from "../src/lib/rick-test-report/schedule";
import { inspectorDir } from "../src/lib/rick-inspector/store";
import { loadTaskLedger } from "../src/lib/rick-worker-orchestrator/task-state";
import { listWorkerJobs } from "../src/lib/rick-worker-orchestrator/worker-job-store";

const arg = (name: string, d = "") => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1]! : d; };
const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const repo = process.env.RICK_LOOP_DOCTOR_REPO || "/home/omni/rick-dev";
const HANDOFF = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/Claude Handoff/TEST-REPORT.md";
const readJson = (f: string): any => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch { return null; } };

// The report must never hang the doctor's machine: the detached run gives up after two minutes.
setTimeout(() => { console.error("TEST_REPORT_TIMEOUT"); process.exit(1); }, 120_000).unref();

async function main() {
  const now = new Date();
  const mode = readJson(path.join(hermes, "RICK_TEST_MODE.json"));
  const start = arg("start") || mode?.started_at;
  if (!start) throw new Error("no test window: RICK_TEST_MODE.json has no started_at (or pass --start)");
  const end = arg("end") || new Date(Math.min(now.getTime(), Date.parse(start) + (Number(mode?.hours) || 24) * 3_600_000)).toISOString();

  const verdicts: VerdictRow[] = [];
  const dir = inspectorDir(hermes);
  let names: string[] = [];
  try { names = fs.readdirSync(dir); } catch { names = []; }
  for (const name of names) {
    if (!/^pr-\d+\.json$/.test(name)) continue;
    for (const v of readJson(path.join(dir, name))?.history ?? []) verdicts.push({ pr: v.pr, item: v.roadmapItem, grade: v.grade, inspectedAt: v.inspectedAt, inspector: String(v.model || "") });
  }
  const jobs: JobRow[] = (await listWorkerJobs()).map((j: any) => ({ item: String(j.roadmap_item || ""), createdAt: String(j.created_at || ""), started: Boolean(j.started_at || j.provider_run_id), state: String(j.state || ""), model: j.result_metadata?.cursor_model ?? null }));
  const index = loadPackIndex(repo);
  const typeOf = (item: string) => packForTask({ roadmap_item: item }, index)?.type ?? `other (${item.split("-")[0]})`;
  const ledger = await loadTaskLedger();
  const sMs = Date.parse(start), eMs = Date.parse(end);
  const escalatedItems = ledger.tasks.filter((t: any) => t.state === "ESCALATED" && Date.parse(String(t.updated_at || "")) >= sMs && Date.parse(String(t.updated_at || "")) < eMs).map((t: any) => t.roadmap_item);

  let usage: Array<{ at: string; purpose: string; costUsd: number }> = [];
  try { usage = fs.readFileSync(path.join(dir, "openai-usage.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { usage = []; }
  const cal = readJson(path.join(dir, "openai-calibration.json"));
  const rules = ["activity-book", ...Object.keys(index?.types ?? {})].filter((v, i, a) => a.indexOf(v) === i).flatMap((type) => readRules(hermes, type).map((r) => ({ type, text: r.text, addedAt: r.addedAt, seen: r.seen })));

  const buckets = readJson(path.join(hermes, "rick-spend", "BUCKETS.json"));
  const cursorLine = buckets?.summary ? String(buckets.summary) : "no estimate written (RICK_CURSOR_SPEND.json)";
  const maxRaw = readJson(path.join(hermes, "RICK_CLAUDE_MAX.json"));
  const maxLine = maxRaw && Number.isFinite(Number(maxRaw.percent_used)) ? `Claude Max usage: ${maxRaw.percent_used}% at ${String(maxRaw.as_of).slice(0, 16).replace("T", " ")}Z (reading from Michael; resets ${String(maxRaw.resets_at).slice(0, 16).replace("T", " ")}Z)` : "no reading yet (RICK_CLAUDE_MAX.json): send the percentage from the Claude usage page";
  let stops: string[] = [];
  try {
    stops = fs.readFileSync(path.join(hermes, "rick-loop-doctor", "LOG.txt"), "utf8").split("\n").filter((l) => /Rick stopped:|Rick is working again|Claude Max is on track|OpenAI Inspector reached/.test(l)).filter((l) => { const m = /^(\d{4}-\d{2}-\d{2}T[\d:.]+Z)/.exec(l); return !m || (Date.parse(m[1]!) >= sMs && Date.parse(m[1]!) < eMs); }).slice(-30);
  } catch { stops = []; }

  const md = buildTestReport({ start, end, now: now.toISOString(), verdicts, jobs, typeOf, escalatedItems, openai: { calibration: cal ? { agreed: cal.agreed, of: cal.of, passed: cal.passed, costUsd: cal.costUsd } : null, usage, capUsd: Number(readJson(path.join(hermes, "RICK_OPENAI_INSPECTOR.json"))?.spend_cap_usd) || 40 }, rules, cursorLine, maxLine, stops });
  if (process.argv.includes("--print")) { console.log(md); return; }
  const handoffFile = arg("out") || HANDOFF;
  let handoffWritten = false;
  for (const file of [handoffFile, path.join(hermes, "rick-test", "REPORT.md")]) {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, md, "utf8"); if (file === handoffFile) handoffWritten = true; console.log(`TEST_REPORT=WRITTEN ${file}`); } catch (e) { console.log(`TEST_REPORT=NOT_WRITTEN ${file} ${e instanceof Error ? e.message : e}`); }
  }
  // Only a report that Michael's copy was really written for is marked done (the doctor retries otherwise, at most every 30 minutes).
  const mark = arg("mark");
  if (mark && handoffWritten) {
    const stateFile = path.join(hermes, "rick-test", "REPORT_STATE.json");
    const st = readJson(stateFile) ?? {};
    fs.writeFileSync(stateFile, `${JSON.stringify(afterReport({ lastMorning: String(st.lastMorning ?? ""), finalDone: st.finalDone === true }, mark === "final" ? "final" : "morning", now))}\n`, "utf8");
  }
}
main().catch((e) => { console.error(`TEST_REPORT_FAILED ${e instanceof Error ? e.message : String(e)}`); process.exit(1); });
