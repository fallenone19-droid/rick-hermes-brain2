/**
 * Measures the CORE HEALTH SCORE (see src/lib/rick-core-health/score.ts for the six areas and why they are weighted as they are).
 *
 *   npx tsx scripts/rick-core-health.mts [--write] [--baseline] [--note "<what just landed>"] [--suite-log <file>] [--no-mutations] [--no-drills]
 *
 * Without --write it only prints. --write saves RickVault/02 Current State/CORE HEALTH.md and appends to its history; --baseline also saves
 * the numbers every later run is compared with (hermes/rick-health/baseline.json). Break tests run in a throwaway copy of the repo: the real
 * checkout is never touched.
 */
import { spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { classifyMutation, countErrors, drillsScore, errorScore, guardsScore, parseSuiteLog, pct, render, suiteScore, total, WEIGHTS, type Area } from "../src/lib/rick-core-health/score";
import { scanUnifiedDiffForSecrets } from "../src/lib/rick-security/pr-diff-secret-scan";

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(`--${n}`);
const val = (n: string, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1]! : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const PAGE = process.env.RICK_CORE_HEALTH_PAGE || "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/CORE HEALTH.md";
const LEDGER = process.env.RICK_ROADMAP_TASKS_PATH || "/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json";
const GIT_MS = 60_000;
const baselineFile = path.join(hermes, "rick-health", "baseline.json");
const historyFile = path.join(hermes, "rick-health", "history.jsonl");
const readJson = (f: string): any => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch { return null; } };
const now = new Date();

// ---------- 1. repeat-mistake guards ----------
function guards(): Area {
  const status = readJson(path.join(hermes, "rick-loop-doctor", "lessons-status.json"));
  const tasks: Array<{ roadmap_item: string; state: string }> = readJson(LEDGER)?.tasks ?? [];
  const ids = new Set<string>(((status?.repeats ?? []) as Array<{ id: string }>).filter((r) => tasks.find((t) => t.roadmap_item === `loop-lesson-fix-${r.id.toLowerCase()}`)?.state === "DONE").map((r) => r.id));
  const g = guardsScore(status && Array.isArray(status.repeats) && tasks.length ? status.repeats : null, ids);
  return { id: "guards", name: "Repeat-mistake guards", weight: WEIGHTS.guards!, score: g.score, line: "lessons with 5+ repeats that have a code guard and a test (their loop-lesson-fix task is DONE)", details: g.details };
}

// ---------- 2. break tests ----------
type Mutation = { guard: string; file: string; find: string; replace: string; run: string[] };
const MUTATIONS: Mutation[] = [
  { guard: "approvals: only an APPROVED gate may be landed", file: "src/lib/rick-loop-doctor/decide.ts", find: 'if (String(gate.status) !== "APPROVED") return false;', replace: "if (false) return false;", run: ["npx", "tsx", "scripts/rick-loop-doctor-smoke.mts"] },
  { guard: "merger: never push main, never force-push a merged PR", file: "src/lib/rick-loop-doctor/decide.ts", find: 'if (name === "main" || name === "master") return "REFUSE_PUSH_MAIN";', replace: "", run: ["npx", "tsx", "scripts/rick-loop-doctor-smoke.mts"] },
  { guard: "spending cap: no launch once the cap is reached", file: "src/lib/rick-loop-doctor/decide.ts", find: "    : opts.spendCapReached\n    ?", replace: "    : false\n    ?", run: ["npx", "tsx", "--test", "src/lib/rick-loop-doctor/spend-cap.test.ts"] },
  { guard: "notification rule: only four kinds may push", file: "control-center/lib/phone-push.js", find: '  if (kind === "test" || id === "alert:test") return "test";\n  return "silent";', replace: '  if (kind === "test" || id === "alert:test") return "test";\n  return "morning";', run: ["npx", "tsx", "--test", "control-center/test/phone-push.test.js"] },
  { guard: "secret scan: a key in a diff is caught", file: "src/lib/rick-security/secret-scan.ts", find: "sk-[A-Za-z0-9_-]{20,}`) }", replace: "sk-[A-Za-z0-9_-]{2000,}`) }", run: ["npx", "tsx", "--test", "src/lib/rick-security/secret-scan.test.ts", "src/lib/rick-security/pr-diff-secret-scan.test.ts"] },
  { guard: "kill switch: ON means stopped", file: "control-center/lib/kill-switch.js", find: "return parsed.enabled === true;", replace: "return false;", run: ["npx", "tsx", "--test", "control-center/test/kill-switch.test.js"] },
];
function breaks(): Area {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "rick-health-mut-"));
  const details: string[] = [];
  let caught = 0;
  try {
    execFileSync("git", ["-C", root, "worktree", "add", "--detach", copy, "HEAD"], { stdio: "ignore", timeout: GIT_MS });
    try { fs.symlinkSync(fs.realpathSync(path.join(root, "node_modules")), path.join(copy, "node_modules")); } catch { /* none */ }
    for (const m of MUTATIONS) {
      const f = path.join(copy, m.file);
      const original = fs.readFileSync(f, "utf8");
      const found = original.includes(m.find);
      // The control run first: a guard counts as caught only if the same tests PASS with the guard on and FAIL with it off
      // (otherwise a broken test command would look like a catch).
      const control = found ? spawnSync(m.run[0]!, m.run.slice(1), { cwd: copy, encoding: "utf8", timeout: 280_000 }) : null;
      let mutatedPassed = true;
      if (found && control?.status === 0) {
        fs.writeFileSync(f, original.replace(m.find, m.replace), "utf8");
        mutatedPassed = spawnSync(m.run[0]!, m.run.slice(1), { cwd: copy, encoding: "utf8", timeout: 280_000 }).status === 0;
        fs.writeFileSync(f, original, "utf8");
      }
      const c = classifyMutation({ found, controlPassed: control?.status === 0, mutatedPassed });
      if (c.caught) caught += 1;
      details.push(`${c.caught ? "CAUGHT " : "MISSED "} ${m.guard}${c.caught ? "" : `: ${c.why}`}`);
    }
  } finally {
    try { execFileSync("git", ["-C", root, "worktree", "remove", "--force", copy], { stdio: "ignore", timeout: GIT_MS }); } catch { fs.rmSync(copy, { recursive: true, force: true }); }
  }
  return { id: "breaks", name: "Break tests", weight: WEIGHTS.breaks!, score: caught / MUTATIONS.length, line: "safety guards where switching the guard off makes a test fail", details: [`${caught} of ${MUTATIONS.length} guards are caught by a test when switched off.`, ...details] };
}

// ---------- 3. drills ----------
const SCENARIOS: Array<{ name: string; drill: number | null }> = [
  { name: "WSL crash (the Windows guard climbs: restart the task, then WSL)", drill: 4 },
  { name: "full disk (/tmp at 91%)", drill: 3 },
  { name: "expired Claude login", drill: 2 },
  { name: "stuck job", drill: 1 },
  { name: "rebase conflict", drill: null },
  { name: "duplicate gate", drill: null },
  { name: "Cursor timeout", drill: null },
  { name: "PC sleep and wake", drill: null },
];
function drills(): Area {
  const r = spawnSync("npx", ["tsx", "scripts/rick-reliability-drills.mts", "--all"], { cwd: root, encoding: "utf8", timeout: 280_000 });
  const passed = new Set<number>();
  for (const m of `${r.stdout}`.matchAll(/^PASS\s+drill (\d+):/gm)) passed.add(Number(m[1]));
  const d = drillsScore(passed, SCENARIOS);
  return { id: "drills", name: "Drills", weight: WEIGHTS.drills!, score: d.score, line: "outage scenarios with a drill that passes (it recovers on its own)", details: d.details };
}

// ---------- 4. test suite ----------
function suite(): Area {
  const log = val("suite-log") || path.join(hermes, "rick-health", "suite.log");
  let text = "";
  let age = "";
  try { text = fs.readFileSync(log, "utf8"); age = ` (log from ${new Date(fs.statSync(log).mtimeMs).toISOString().slice(0, 16)}Z)`; } catch { text = ""; }
  const s4 = suiteScore(text ? parseSuiteLog(text) : null);
  return { id: "suite", name: "Test suite green", weight: WEIGHTS.suite!, score: s4.score, line: "green means ZERO failing top-level test files on main: each failing one costs 10 points of this area", details: [s4.details[0]! + age, ...s4.details.slice(1)] };
}

// ---------- 5. error rate ----------
const ERR = /Skipped a step|STEP_TIMEOUT|Command failed|could not be (brought|checked|written|synced)|Doctor failed|DOCTOR_TREE_|launch failed|Phone not sent|refused to force-push|SUPERVISOR_BLOCKED|REFUSE_|crash|Error:|not parse|timed out|Could not (close|land|rebase|merge)/i;
function errors(): Area {
  let text: string | null = null;
  try { text = fs.readFileSync(path.join(hermes, "rick-loop-doctor", "LOG.txt"), "utf8"); } catch { text = null; }
  const c = countErrors(text, now, ERR);
  if (!c) return { id: "errors", name: "Error rate", weight: WEIGHTS.errors!, score: 0, line: "doctor-log errors in the last 24 hours against the 7-day baseline", details: ["INPUT MISSING: the doctor log could not be read, so the error rate is unknown (counted as 0%)."] };
  const base = readJson(baselineFile)?.errorsPerDayBaseline as number | undefined;
  const days: string[] = [];
  for (let i = 7; i >= 1; i -= 1) days.push(new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10));
  const baseline = base ?? Math.round((days.reduce((a, d) => a + (c.byDay.get(d) ?? 0), 0) / 7) * 10) / 10;
  return { id: "errors", name: "Error rate", weight: WEIGHTS.errors!, score: errorScore(c.last24, baseline), line: "doctor-log errors in the last 24 hours against the 7-day baseline", details: [`${c.last24} errors in the last 24 hours; baseline ${baseline} per day (the 7 days before the baseline was saved).`, `Per day: ${[...c.byDay].slice(-8).map(([d, n]) => `${d.slice(5)}=${n}`).join(" ")}`] };
}

// ---------- 6. security ----------
function security(): Area {
  const details: string[] = [];
  let ok = 0;
  const key = ["sk", "proj", "abcdefghijklmnopqrstuvwxyz123456"].join("-");
  const caught = !scanUnifiedDiffForSecrets(`+++ b/a.ts\n+const k = "${key}";\n`).ok;
  details.push(`${caught ? "PASS" : "FAIL"} secret scan catches a key added in a diff`);
  if (caught) ok += 1;
  let publicListener = "unknown";
  const ps = spawnSync("powershell.exe", ["-NoProfile", "-Command", "Get-NetTCPConnection -State Listen -LocalPort 8788 | Select-Object -ExpandProperty LocalAddress"], { encoding: "utf8", timeout: 20_000 });
  const addrs = `${ps.stdout}`.split(/\s+/).filter(Boolean);
  if (addrs.length) publicListener = addrs.every((a) => a === "127.0.0.1" || a === "::1") ? "no" : "YES";
  const notPublic = publicListener === "no";
  details.push(`${notPublic ? "PASS" : "FAIL"} Command Center is not listening on a public address (Windows listeners on 8788: ${addrs.join(", ") || "could not read"}; the router has no inbound ports is Michael's to confirm: item rick-sec-network)`);
  if (notPublic) ok += 1;
  const tasks: Array<{ roadmap_item: string; state: string }> = readJson(LEDGER)?.tasks ?? [];
  const abuseFiles = (() => { try { return fs.readdirSync(path.join(root, "src", "lib", "rick-security")).filter((f) => /abuse.*\.test\.ts$/.test(f)); } catch { return []; } })();
  const abuse = abuseFiles.length > 0 || tasks.find((t) => t.roadmap_item === "rick-sec-abuse-tests")?.state === "DONE";
  details.push(`${abuse ? "PASS" : "FAIL"} prompt-injection and abuse tests exist (${abuseFiles.length} abuse test file(s) in src/lib/rick-security; rick-sec-abuse-tests is ${tasks.find((t) => t.roadmap_item === "rick-sec-abuse-tests")?.state ?? "missing"})`);
  if (abuse) ok += 1;
  return { id: "security", name: "Security", weight: WEIGHTS.security!, score: ok / 3, line: "secret scan works, Command Center not public, abuse tests exist", details };
}

const areas: Area[] = [guards()];
areas.push(flag("no-mutations") ? { id: "breaks", name: "Break tests", weight: WEIGHTS.breaks!, score: 0, line: "skipped", details: ["skipped (--no-mutations)"] } : breaks());
areas.push(flag("no-drills") ? { id: "drills", name: "Drills", weight: WEIGHTS.drills!, score: 0, line: "skipped", details: ["skipped (--no-drills)"] } : drills());
areas.push(suite(), security(), errors());
const sum = total(areas);
const note = val("note");
const base = flag("baseline") ? null : readJson(baselineFile);
const history = (() => { try { return fs.readFileSync(historyFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } })();
const baselineObj = { at: now.toISOString(), total: sum, areas: Object.fromEntries(areas.map((a) => [a.id, pct(a.score)])), errorsPerDayBaseline: Number(/baseline ([\d.]+) per day/.exec(areas.find((a) => a.id === "errors")!.details[0]!)?.[1] ?? 0) };
const md = render({ at: now.toISOString(), areas, baseline: base, history: [...history, ...(flag("write") ? [{ at: now.toISOString(), total: sum, note: note || (flag("baseline") ? "baseline" : "") }] : [])].slice(-40) });
console.log(md);
if (flag("write")) {
  const markPr = Number(val("mark-pr", "0")) || 0;
  fs.mkdirSync(path.dirname(baselineFile), { recursive: true });
  if (flag("baseline")) fs.writeFileSync(baselineFile, `${JSON.stringify(baselineObj, null, 1)}\n`, "utf8");
  fs.appendFileSync(historyFile, `${JSON.stringify({ at: now.toISOString(), total: sum, note: note || (flag("baseline") ? "baseline" : "") })}\n`, "utf8");
  fs.writeFileSync(PAGE, md, "utf8");
  // Only after the page was written is the landing marked done (the doctor retries otherwise).
  if (markPr) fs.writeFileSync(path.join(hermes, "rick-health", "STATE.json"), `${JSON.stringify({ lastPr: markPr, at: now.toISOString() })}\n`, "utf8");
  console.log(`CORE_HEALTH=WRITTEN ${PAGE} total=${sum}`);
}
