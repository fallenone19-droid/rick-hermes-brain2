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
import { collectBreaks, suiteRunCompleted, type MutationIo } from "../src/lib/rick-core-health/break-collector";
import { acquireLock, markHandled, releaseLock } from "../src/lib/rick-core-health/health-step";
import { listenerCheckWithRetry, abuseEvidence, securityScore, type RunResult, countErrors, drillsScore, errorScore, guardsScore, parseSuiteLog, pct, render, suiteScore, total, WEIGHTS, type Area } from "../src/lib/rick-core-health/score";
import { ERR_PATTERN, MUTATIONS } from "../src/lib/rick-core-health/targets";
import { scanUnifiedDiffForSecrets } from "../src/lib/rick-security/pr-diff-secret-scan";

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(`--${n}`);
const val = (n: string, d = "") => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1]! : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const REAL_HERMES = process.env.RICK_CORE_HEALTH_REAL_HERMES || "/mnt/c/Users/falle/AppData/Local/hermes";
const REAL_PAGE = process.env.RICK_CORE_HEALTH_REAL_PAGE || "/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/CORE HEALTH.md";
const hermes = process.env.HERMES_HOME || REAL_HERMES;
const PAGE = process.env.RICK_CORE_HEALTH_PAGE || REAL_PAGE;
// The real page and the real baseline are Michael's record (CORE HEALTH.md and rick-health/baseline.json). A test run, or a run pointed at some other Hermes folder, must never write them:
// on 2026-10-21 a test run overwrote the real page with a 5% score and a reset baseline. Such a run prints the page and writes nothing.
if (flag("write")) {
  const touchesReal = path.resolve(PAGE) === path.resolve(REAL_PAGE) || path.resolve(hermes) === path.resolve(REAL_HERMES);
  const notReal = process.env.RICK_TEST_RUN === "1" || path.resolve(hermes) !== path.resolve(REAL_HERMES) || path.resolve(PAGE) !== path.resolve(REAL_PAGE);
  if (touchesReal && notReal) {
    console.log(`CORE_HEALTH=REFUSED_REAL_FILES (this run ${process.env.RICK_TEST_RUN === "1" ? "is a test run" : "mixes the real page with another folder"}; it would write the real page or baseline. Nothing was written.)`);
    process.exit(3);
  }
}
const LEDGER = process.env.RICK_ROADMAP_TASKS_PATH || "/home/omni/rick-hermes-brain2/.hermes/development/ROADMAP_TASKS.json";
const GIT_MS = 60_000;
const baselineFile = path.join(hermes, "rick-health", "baseline.json");
const historyFile = path.join(hermes, "rick-health", "history.jsonl");
const readJson = (f: string): Record<string, unknown> | null => { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch { return null; } };
const now = new Date();

// ---------- 1. repeat-mistake guards ----------
function guards(): Area {
  const status = readJson(path.join(hermes, "rick-loop-doctor", "lessons-status.json"));
  const tasks: Array<{ roadmap_item: string; state: string }> = (readJson(LEDGER)?.tasks as Array<{ roadmap_item: string; state: string }> | undefined) ?? [];
  const ids = new Set<string>(((status?.repeats ?? []) as Array<{ id: string }>).filter((r) => tasks.find((t) => t.roadmap_item === `loop-lesson-fix-${r.id.toLowerCase()}`)?.state === "DONE").map((r) => r.id));
  const g = guardsScore(status && Array.isArray(status.repeats) && tasks.length ? status.repeats : null, ids);
  return { id: "guards", name: "Repeat-mistake guards", weight: WEIGHTS.guards!, score: g.score, line: "lessons with 5+ repeats that have a code guard and a test (their loop-lesson-fix task is DONE)", details: g.details };
}

// ---------- 2. break tests ----------
function breaks(): Area {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "rick-health-mut-"));
  const details: string[] = [];
  let caught = 0;
  try {
    try {
      execFileSync("git", ["-C", root, "worktree", "add", "--detach", copy, "HEAD"], { stdio: "ignore", timeout: GIT_MS });
    } catch {
      // No throwaway copy: the area is unknown (0%), the rest of the page is still written.
      return { id: "breaks", name: "Break tests", weight: WEIGHTS.breaks!, score: 0, line: "safety guards where switching the guard off makes a test fail", details: ["INPUT MISSING: the throwaway copy of the repo could not be made (git worktree add failed), so no guard was tested (counted as 0%)."] };
    }
    try { fs.symlinkSync(fs.realpathSync(path.join(root, "node_modules")), path.join(copy, "node_modules")); } catch { /* none */ }
    const io: MutationIo = {
      read: (file) => fs.readFileSync(path.join(copy, file), "utf8"),
      write: (file, text) => fs.writeFileSync(path.join(copy, file), text, "utf8"),
      run: (cmd) => { const r = spawnSync(cmd[0]!, cmd.slice(1), { cwd: copy, encoding: "utf8", timeout: 280_000 }); return { status: r.status, signal: r.signal, stdout: String(r.stdout), stderr: String(r.stderr), error: r.error?.message }; },
    };
    const res = collectBreaks(MUTATIONS, io);
    caught = res.caught;
    details.push(...res.details);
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
  { name: "rebase conflict", drill: 6 },
  { name: "duplicate gate", drill: 7 },
  { name: "Cursor timeout", drill: 8 },
  { name: "PC sleep and wake", drill: 9 },
  { name: "a task that would flash a window (hidden launcher)", drill: 10 },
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
function errors(): Area {
  let text: string | null = null;
  try { text = fs.readFileSync(path.join(hermes, "rick-loop-doctor", "LOG.txt"), "utf8"); } catch { text = null; }
  const c = countErrors(text, now, ERR_PATTERN);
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
  const key = ["sk", "proj", "abcdefghijklmnopqrstuvwxyz123456"].join("-");
  const caught = !scanUnifiedDiffForSecrets(`+++ b/a.ts\n+const k = "${key}";\n`).ok;
  details.push(`${caught ? "PASS" : "FAIL"} secret scan catches a key added in a diff`);
  // stdin is closed and PowerShell is told not to wait for input (a detached run has no terminal); up to two tries of 45 s.
  const listener = listenerCheckWithRetry(() => {
    const ps = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-NetTCPConnection -State Listen -LocalPort 8788 | Select-Object -ExpandProperty LocalAddress"], { encoding: "utf8", timeout: 45_000, stdio: ["ignore", "pipe", "pipe"] });
    return { status: ps.status, signal: ps.signal, error: ps.error?.message, stdout: String(ps.stdout) };
  });
  const notPublic = listener.ok;
  details.push(`${notPublic ? "PASS" : "FAIL"} Command Center is not listening on a public address (Windows listeners on 8788: ${listener.addrs.join(", ") || "none read"}${listener.why ? `; ${listener.why}` : ""}; the router has no inbound ports is Michael's to confirm: item rick-sec-network)`);
  // Real evidence only: Rick's existing abuse smoke and its injection / least-privilege tests are RUN here; credit needs every run to complete affirmatively.
  const runs: RunResult[] = [
    { name: "scripts/rick-security-abuse-smoke.mts", kind: "smoke", args: ["tsx", "scripts/rick-security-abuse-smoke.mts"] },
    { name: "src/lib/rick-security/external-content.test.ts + least-privilege.test.ts", kind: "tests", args: ["tsx", "--test", "src/lib/rick-security/external-content.test.ts", "src/lib/rick-security/least-privilege.test.ts"] },
  ].map((r) => {
    const x = spawnSync("npx", r.args, { cwd: root, encoding: "utf8", timeout: 5 * 60_000 });
    return { name: r.name, kind: r.kind as RunResult["kind"], status: x.status, stdout: String(x.stdout), error: x.error?.message };
  });
  const ev = abuseEvidence(runs);
  details.push(`${ev.ok ? "PASS" : "FAIL"} prompt-injection and abuse checks pass (${ev.details.join("; ")})`);
  return { id: "security", name: "Security", weight: WEIGHTS.security!, score: securityScore({ secretScan: caught, notPublic, abuse: ev.ok }), line: "secret scan works, Command Center not public, abuse tests exist", details };
}

// One measurement at a time (the doctor also checks this lock): the lock is taken atomically; a fresh lock held by another run means stop.
const lockFile = path.join(hermes, "rick-health", "RUN.lock");
if (flag("write")) {
  if (!acquireLock(lockFile, now, process.pid)) { console.log("CORE_HEALTH=ALREADY_RUNNING"); process.exit(0); }
  process.on("exit", () => releaseLock(lockFile, process.pid));
}
// --refresh-suite: a full run of every test, saved for the suite area (only a log that contains results replaces the old one).
let refreshFailed = false;
if (flag("refresh-suite")) {
  const out = path.join(hermes, "rick-health", "suite.log");
  const suiteCmd: string[] = process.env.RICK_HEALTH_SUITE_CMD ? JSON.parse(process.env.RICK_HEALTH_SUITE_CMD) : ["node", "scripts/with-test-tmp.mjs", "--", "npx", "tsx", "--test", "--test-concurrency=2"];
  const r = spawnSync(suiteCmd[0]!, suiteCmd.slice(1), { cwd: root, encoding: "utf8", timeout: 45 * 60_000, maxBuffer: 512 * 1024 * 1024 });
  const completed = suiteRunCompleted({ status: r.status, signal: r.signal, error: r.error?.message, stdout: String(r.stdout) });
  if (completed.ok && parseSuiteLog(String(r.stdout))) {
    fs.writeFileSync(out, String(r.stdout), "utf8");
    const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", timeout: GIT_MS });
    const commit = head.status === 0 ? String(head.stdout).trim() : `unknown (${head.error ? head.error.message : `git exit ${head.status}`})`;
    if (commit.startsWith("unknown")) console.log(`CORE_HEALTH=GIT_REV_PARSE_FAILED ${commit}`);
    fs.writeFileSync(path.join(hermes, "rick-health", "suite.meta.json"), `${JSON.stringify({ commit, at: now.toISOString() })}\n`, "utf8");
  }
  else {
    refreshFailed = true;
    // The last part of what the run printed is kept, so a failed refresh can be understood the next morning (on 2026-10-22 it was "sh: tsx: not found" and nobody could see it).
    const tail = (t: string) => (t.length > 20_000 ? `[... ${t.length - 20_000} characters cut]\n${t.slice(-20_000)}` : t);
    fs.writeFileSync(path.join(hermes, "rick-health", "suite.failed.log"), `# suite refresh failed ${now.toISOString()}: ${completed.ok ? "no results in the output" : completed.why}\n# command: ${suiteCmd.join(" ")}\n# exit ${r.status} signal ${r.signal ?? ""} ${r.error ? `error ${r.error.message}` : ""}\n## stdout\n${tail(String(r.stdout ?? ""))}\n## stderr\n${tail(String(r.stderr ?? ""))}\n`, "utf8");
    console.log(`CORE_HEALTH=SUITE_REFRESH_FAILED (the old suite log is kept; the output is in rick-health/suite.failed.log): ${completed.ok ? "no results in the output" : completed.why}`);
  }
}
const areas: Area[] = [guards()];
areas.push(flag("no-mutations") ? { id: "breaks", name: "Break tests", weight: WEIGHTS.breaks!, score: 0, line: "skipped", details: ["skipped (--no-mutations)"] } : breaks());
areas.push(flag("no-drills") ? { id: "drills", name: "Drills", weight: WEIGHTS.drills!, score: 0, line: "skipped", details: ["skipped (--no-drills)"] } : drills());
areas.push(suite(), security(), errors());
const sum = total(areas);
const note = val("note");
const base = flag("baseline") ? null : (readJson(baselineFile) as { at: string; total: number; areas: Record<string, number> } | null);
const history = (() => { try { return fs.readFileSync(historyFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } })();
const baselineObj = { at: now.toISOString(), total: sum, areas: Object.fromEntries(areas.map((a) => [a.id, pct(a.score)])), errorsPerDayBaseline: Number(/baseline ([\d.]+) per day/.exec(areas.find((a) => a.id === "errors")!.details[0]!)?.[1] ?? 0) };
const md = render({ at: now.toISOString(), areas, baseline: base, history: [...history, ...(flag("write") ? [{ at: now.toISOString(), total: sum, note: note || (flag("baseline") ? "baseline" : "") }] : [])].slice(-40) });
console.log(md);
if (flag("write")) {
  const markPrs = val("mark-pr", "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
  fs.mkdirSync(path.dirname(baselineFile), { recursive: true });
  if (flag("baseline")) fs.writeFileSync(baselineFile, `${JSON.stringify(baselineObj, null, 1)}\n`, "utf8");
  fs.appendFileSync(historyFile, `${JSON.stringify({ at: now.toISOString(), total: sum, note: note || (flag("baseline") ? "baseline" : "") })}\n`, "utf8");
  fs.writeFileSync(PAGE, md, "utf8");
  // Only after the page was written is the landing marked done (the doctor retries otherwise).
  // A failed suite refresh is not a finished measurement: the landings stay pending (the doctor retries after 30 minutes) and the exit is non-zero.
  if (markPrs.length && !refreshFailed) markHandled(path.join(hermes, "rick-health"), markPrs, now);
  console.log(`CORE_HEALTH=WRITTEN ${PAGE} total=${sum}`);
  if (refreshFailed) process.exitCode = 2;
}
