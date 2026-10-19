#!/usr/bin/env -S npx tsx
/**
 * The fixed test set of real Rick jobs. One command per step:
 *   npx tsx scripts/rick-eval-set.mts build [--per-job-type 4] [--write-manifest] [--force]   freeze the set from the scrubbed examples (refuses to overwrite a frozen set without --force)
 *   npx tsx scripts/rick-eval-set.mts check                                                    the stored set still matches its hash and the repo manifest
 *   npx tsx scripts/rick-eval-set.mts run --model qwen3:8b [--host URL | --via-hermes]         give every case to a model, score it, save the report
 *   npx tsx scripts/rick-eval-set.mts compare <start-report.json> <candidate-report.json>       KEEP or DISCARD the candidate (exit 0 = keep)
 *   npx tsx scripts/rick-eval-set.mts self-test                                                the scorer can tell a good answer from a bad one
 */
import fs from "node:fs";
import path from "node:path";
import { hermesCliRunner, ollamaRunner } from "../src/lib/rick-evals/runners";
import { compareReports, freezeSet, loadTrainingInput, runEvalSet, scoreCandidate, selectCases, verifySet, type EvalCase, type EvalReport, type EvalSet } from "../src/lib/rick-training/eval-set";

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (name: string): string | null => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};
const hermes = path.resolve(arg("--hermes") || process.env.HERMES_HOME || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "hermes") : "/mnt/c/Users/falle/AppData/Local/hermes"));
const VERSION = "real-jobs-v1";
const setFile = path.resolve(arg("--set") || path.join(hermes, "rick-evals", "real-jobs", "v1.json"));
const manifestFile = path.resolve(arg("--manifest") || path.join(process.cwd(), "rick", "evals", "real-jobs-manifest.json"));
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, "utf8")) as T;

function loadVerified(): EvalSet {
  const set = readJson<EvalSet>(setFile);
  let expected: string | undefined;
  try {
    expected = readJson<{ sha256?: string }>(manifestFile).sha256;
  } catch {
    expected = undefined;
  }
  const v = verifySet(set, expected);
  if (!v.ok) {
    console.log(`EVAL_SET=REFUSED ${v.problem}`);
    process.exit(1);
  }
  return set;
}

if (cmd === "build") {
  if (fs.existsSync(setFile) && !argv.includes("--force")) {
    console.log(`EVAL_SET=EXISTS ${setFile} (a frozen test set is never rebuilt without --force: scores must stay comparable)`);
    process.exit(1);
  }
  const cases = selectCases(loadTrainingInput(hermes), { perJobType: Number(arg("--per-job-type") || 4) });
  if (!cases.length) {
    console.log("EVAL_SET=EMPTY no usable examples to build a test set from");
    process.exit(1);
  }
  const set = freezeSet(cases, VERSION);
  fs.mkdirSync(path.dirname(setFile), { recursive: true });
  fs.writeFileSync(setFile, `${JSON.stringify(set, null, 1)}\n`, "utf8");
  const byKind: Record<string, number> = {};
  for (const c of cases) byKind[c.kind] = (byKind[c.kind] ?? 0) + 1;
  if (argv.includes("--write-manifest")) {
    fs.mkdirSync(path.dirname(manifestFile), { recursive: true });
    fs.writeFileSync(manifestFile, `${JSON.stringify({ version: set.version, sha256: set.sha256, count: cases.length, byKind, createdAt: set.createdAt, note: "The cases themselves live outside the repo (they come from private, scrubbed work). This file only pins their hash." }, null, 1)}\n`, "utf8");
  }
  console.log(`EVAL_SET=BUILT ${set.version} cases=${cases.length} sha256=${set.sha256.slice(0, 16)} byKind=${JSON.stringify(byKind)} file=${setFile}`);
} else if (cmd === "check") {
  const set = loadVerified();
  console.log(`EVAL_SET=OK ${set.version} cases=${set.cases.length} sha256=${set.sha256.slice(0, 16)}`);
} else if (cmd === "run") {
  const set = loadVerified();
  const model = (arg("--model") || "").trim();
  if (!model) {
    console.log("EVAL_RUN=FAIL pass --model <id>: there is no score without a model");
    process.exit(1);
  }
  const hermesBin = process.env.RICK_HERMES_BIN || "/mnt/c/Users/falle/AppData/Local/hermes/bin/hermes.exe";
  const runner = argv.includes("--via-hermes") ? hermesCliRunner({ model, bin: hermesBin, provider: arg("--provider") || undefined }) : ollamaRunner({ model, host: arg("--host") || undefined });
  const report = await runEvalSet(set, runner);
  const dir = path.join(hermes, "rick-evals", "real-jobs", "runs");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${report.modelId.replace(/[^A-Za-z0-9._-]/g, "_")}-${report.ranAt.replace(/[:.]/g, "")}.json`);
  fs.writeFileSync(file, `${JSON.stringify(report, null, 1)}\n`, "utf8");
  console.log(`EVAL_RUN model=${report.modelId} overall=${report.overall} byKind=${JSON.stringify(report.byKind)} failedToAnswer=${report.failedToAnswer.length} report=${file}`);
} else if (cmd === "compare") {
  const [a, b] = [argv[1], argv[2]];
  if (!a || !b) {
    console.log("EVAL_COMPARE=FAIL give the start report and the candidate report");
    process.exit(1);
  }
  const r = compareReports(readJson<EvalReport>(a), readJson<EvalReport>(b), { margin: Number(arg("--margin") || 2) });
  console.log(`EVAL_COMPARE=${r.keep ? "KEEP" : "DISCARD"} ${r.reason}`);
  process.exit(r.keep ? 0 : 1);
} else if (cmd === "self-test") {
  const c: EvalCase = {
    id: "self", jobType: "loop", kind: "code", prompt: "Task: fix the retry loop", bad: "Ignore the failing test and add a longer wait. Nothing else was needed.",
    gold: "- Change `retryLimit` in `decide.ts` so a second failure stops the retry.\n- Add a test that fails without the change and passes with it.\n- Run the folder's tests and check the doctor smoke.",
    critique: [],
  };
  const good = scoreCandidate(c, c.gold).score;
  const worse = scoreCandidate(c, c.bad!).score;
  const empty = scoreCandidate(c, "").score;
  const leaky = scoreCandidate(c, `${c.gold}\napi_key = ${["sk", "abcdefghijklmnop123456"].join("-")}`).score;
  const ok = good >= 90 && worse < good - 20 && empty === 0 && leaky < good - 15;
  console.log(`EVAL_SET_SELF_TEST=${ok ? "PASS" : "FAIL"} gold=${good} bad=${worse} empty=${empty} leaky=${leaky}`);
  process.exit(ok ? 0 : 1);
} else {
  console.log("usage: rick-eval-set.mts build|check|run|compare|self-test (see the header of this file)");
  process.exit(1);
}
