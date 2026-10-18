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
import { errorScore, pct, render, total, WEIGHTS, type Area } from "../src/lib/rick-core-health/score";
import { scanUnifiedDiffForSecrets } from "../src/lib/rick-security/pr-diff-secret-scan";

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(`--${n}`);
const val = (n: string, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1]! : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const PAGE = "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/CORE HEALTH.md";
const baselineFile = path.join(hermes, "rick-health", "baseline.json");
const historyFile = path.join(hermes, "rick-health", "history.jsonl");
const readJson = (f: string): any => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch { return null; } };
const now = new Date();

// ---------- 1. repeat-mistake guards ----------
function guards(): Area {
  const status = readJson(path.join(hermes, "rick-loop-doctor", "lessons-status.json"));
  const tasks: Array<{ roadmap_item: string; state: string }> = readJson(process.env.RICK_ROADMAP_TASKS_PATH || "/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json")?.tasks ?? [];
  const rows = (status?.repeats ?? []).filter((r: { repeats: number }) => r.repeats >= 5).sort((a: { repeats: number }, b: { repeats: number }) => b.repeats - a.repeats);
  const done = rows.filter((r: { id: string }) => tasks.find((t) => t.roadmap_item === `loop-lesson-fix-${r.id.toLowerCase()}`)?.state === "DONE");
  return { id: "guards", name: "Repeat-mistake guards", weight: WEIGHTS.guards!, score: rows.length ? done.length / rows.length : 1, line: "lessons with 5+ repeats that have a code guard and a test (their loop-lesson-fix task is DONE)", details: [`${done.length} of ${rows.length} lessons are guarded.`, ...rows.map((r: { id: string; repeats: number; title: string }) => `${done.some((d: { id: string }) => d.id === r.id) ? "GUARDED" : "open   "} ${r.id} (${r.repeats} repeats): ${r.title}`)] };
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
    execFileSync("git", ["-C", root, "worktree", "add", "--detach", copy, "HEAD"], { stdio: "ignore" });
    try { fs.symlinkSync(fs.realpathSync(path.join(root, "node_modules")), path.join(copy, "node_modules")); } catch { /* none */ }
    for (const m of MUTATIONS) {
      const f = path.join(copy, m.file);
      const original = fs.readFileSync(f, "utf8");
      if (!original.includes(m.find)) { details.push(`MISSED  ${m.guard}: the line to switch off was not found (the guard moved: update the list)`); continue; }
      // The control run first: a guard counts as caught only if the same tests PASS with the guard on and FAIL with it off
      // (otherwise a broken test command would look like a catch).
      const control = spawnSync(m.run[0]!, m.run.slice(1), { cwd: copy, encoding: "utf8", timeout: 280_000 });
      if (control.status !== 0) { details.push(`MISSED  ${m.guard}: the tests fail even with the guard on (${String(control.stdout + control.stderr).split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 80) ?? "no output"}): nothing is proven`); continue; }
      fs.writeFileSync(f, original.replace(m.find, m.replace), "utf8");
      const r = spawnSync(m.run[0]!, m.run.slice(1), { cwd: copy, encoding: "utf8", timeout: 280_000 });
      fs.writeFileSync(f, original, "utf8");
      const ok = r.status !== 0;
      if (ok) caught += 1;
      details.push(`${ok ? "CAUGHT " : "MISSED "} ${m.guard}${ok ? "" : ": switching it off left every test passing"}`);
    }
  } finally {
    try { execFileSync("git", ["-C", root, "worktree", "remove", "--force", copy], { stdio: "ignore" }); } catch { fs.rmSync(copy, { recursive: true, force: true }); }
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
  const ok = SCENARIOS.filter((s) => s.drill != null && passed.has(s.drill)).length;
  return { id: "drills", name: "Drills", weight: WEIGHTS.drills!, score: ok / SCENARIOS.length, line: "outage scenarios with a drill that passes (it recovers on its own)", details: [`${ok} of ${SCENARIOS.length} scenarios have a passing drill.`, ...SCENARIOS.map((s) => `${s.drill != null && passed.has(s.drill) ? "DRILLED " : s.drill != null ? "FAILING " : "no drill"} ${s.name}`)] };
}

// ---------- 4. test suite ----------
/** "Green" is all or nothing for a person, so a plain pass fraction (99%) would hide a red suite: every failing top-level file costs 15 points of the area. */
const SUITE_PENALTY = 0.15;
function suite(): Area {
  const log = val("suite-log");
  const text = log && fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
  const top = [...text.matchAll(/^(not ok|ok) \d+ - (.+?)(?: #.*)?$/gm)].map((m) => ({ ok: m[1] === "ok", name: m[2]! }));
  if (!top.length) return { id: "suite", name: "Test suite green", weight: WEIGHTS.suite!, score: 0, line: "top-level test files and suites that pass on main", details: ["No suite log was given (--suite-log <file> of a full `npx tsx --test` run): counted as 0%."] };
  const bad = top.filter((t) => !t.ok);
  const tests = /^# tests (\d+)/m.exec(text)?.[1], fail = /^# fail (\d+)/m.exec(text)?.[1];
  return { id: "suite", name: "Test suite green", weight: WEIGHTS.suite!, score: Math.max(0, 1 - SUITE_PENALTY * bad.length), line: `green means ZERO failing top-level test files on main: each failing one costs ${Math.round(SUITE_PENALTY * 100)} points of this area`, details: [`${top.length - bad.length} of ${top.length} top-level test files/suites pass; ${bad.length} failing${tests ? ` (${tests} tests, ${fail} failing)` : ""}.`, ...bad.slice(0, 40).map((b) => `FAILING ${b.name}`)] };
}

// ---------- 5. error rate ----------
const ERR = /Skipped a step|STEP_TIMEOUT|Command failed|could not be (brought|checked|written|synced)|Doctor failed|DOCTOR_TREE_|launch failed|Phone not sent|refused to force-push|SUPERVISOR_BLOCKED|REFUSE_|crash|Error:|not parse|timed out|Could not (close|land|rebase|merge)/i;
function errors(): Area {
  const byDay = new Map<string, number>();
  const lines: string[] = [];
  try { lines.push(...fs.readFileSync(path.join(hermes, "rick-loop-doctor", "LOG.txt"), "utf8").split("\n")); } catch { /* none */ }
  const cut24 = now.getTime() - 24 * 3_600_000;
  let last24 = 0;
  for (const l of lines) {
    const m = /^(\d{4}-\d{2}-\d{2})T([\d:.]+)Z (.*)$/.exec(l);
    if (!m || !ERR.test(m[3]!)) continue;
    byDay.set(m[1]!, (byDay.get(m[1]!) ?? 0) + 1);
    if (Date.parse(`${m[1]}T${m[2]}Z`) >= cut24) last24 += 1;
  }
  const base = readJson(baselineFile)?.errorsPerDayBaseline as number | undefined;
  const days: string[] = [];
  for (let i = 7; i >= 1; i -= 1) days.push(new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10));
  const baseline = base ?? Math.round((days.reduce((a, d) => a + (byDay.get(d) ?? 0), 0) / 7) * 10) / 10;
  return { id: "errors", name: "Error rate", weight: WEIGHTS.errors!, score: errorScore(last24, baseline), line: "doctor-log errors in the last 24 hours against the 7-day baseline", details: [`${last24} errors in the last 24 hours; baseline ${baseline} per day (the 7 days before the baseline was saved).`, `Per day: ${[...byDay].slice(-8).map(([d, n]) => `${d.slice(5)}=${n}`).join(" ")}`] };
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
  const tasks: Array<{ roadmap_item: string; state: string }> = readJson(process.env.RICK_ROADMAP_TASKS_PATH || "/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json")?.tasks ?? [];
  const abuse = tasks.find((t) => t.roadmap_item === "rick-sec-abuse-tests")?.state === "DONE";
  details.push(`${abuse ? "PASS" : "FAIL"} prompt-injection and abuse tests exist (rick-sec-abuse-tests is ${tasks.find((t) => t.roadmap_item === "rick-sec-abuse-tests")?.state ?? "missing"})`);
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
const md = render({ at: now.toISOString(), areas, baseline: base ?? (flag("baseline") ? null : null), history: [...history, ...(flag("write") ? [{ at: now.toISOString(), total: sum, note: note || (flag("baseline") ? "baseline" : "") }] : [])].slice(-40) });
console.log(md);
if (flag("write")) {
  fs.mkdirSync(path.dirname(baselineFile), { recursive: true });
  if (flag("baseline")) fs.writeFileSync(baselineFile, `${JSON.stringify(baselineObj, null, 1)}\n`, "utf8");
  fs.appendFileSync(historyFile, `${JSON.stringify({ at: now.toISOString(), total: sum, note: note || (flag("baseline") ? "baseline" : "") })}\n`, "utf8");
  fs.writeFileSync(PAGE, md, "utf8");
  console.log(`CORE_HEALTH=WRITTEN ${PAGE} total=${sum}`);
}
