/**
 * The daily hardening test (Michael, 2026-10-19), started by the doctor shortly after 3 AM New York time (src/lib/rick-core-health/nightly-step.ts):
 *   HERMES_HOME=<folder> npx tsx scripts/rick-nightly-hardening.mts [--date YYYY-MM-DD] [--root <checkout>]
 * One rotating safe drill, the full test suite with a fresh Core Health measurement, a secret scan of what changed since the last night, a license check of the locked packages,
 * and on Sundays the abuse tests. The result is written to <hermes>/rick-health/nightly-last.json (the doctor reports it once and, only when it is worse than the night before,
 * writes one silent Alerts row). Nothing here pushes, merges, spends or touches the live loop: the drill runs in a sandbox, the rest only reads.
 * RICK_NIGHTLY_CORE_HEALTH_CMD / RICK_NIGHTLY_ABUSE_CMD / RICK_NIGHTLY_PAGE_TIMES_CMD (a JSON array) replace the slow commands in tests, the same way RICK_HEALTH_SUITE_CMD does; RICK_NIGHTLY_DRILL_INDEX pins the drill.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PURE_DRILLS, recordDrill } from "../src/lib/rick-loop-doctor/drills";
import { acquireLock, releaseLock } from "../src/lib/rick-core-health/health-step";
import { drillIndexFor, etParts, etWeekday, licenseProblems, secretScanOfDiff, worseThan, type NightlyRecord } from "../src/lib/rick-core-health/nightly";
import { parseSuiteLog } from "../src/lib/rick-core-health/score";

const argValue = (name: string): string => (process.argv.indexOf(name) >= 0 ? String(process.argv[process.argv.indexOf(name) + 1] ?? "") : "");
// The checkout that is tested: the one this script is in, or --root <folder> (tests point it at a temporary repository).
const root = path.resolve(argValue("--root") || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const hermes = process.env.HERMES_HOME;
if (!hermes) {
  console.log("NIGHTLY_HARDENING=NO_HERMES_HOME (HERMES_HOME must name the Hermes folder)");
  process.exit(2);
}
const dateArg = argValue("--date");
const now = new Date();
const date = /^\d{4}-\d{2}-\d{2}$/.test(String(dateArg)) ? String(dateArg) : etParts(now).date;
const dir = path.join(hermes, "rick-health");
const lastFile = path.join(dir, "nightly-last.json");
const lockFile = path.join(dir, "NIGHTLY.lock");
fs.mkdirSync(dir, { recursive: true });
if (!acquireLock(lockFile, now, process.pid)) {
  console.log("NIGHTLY_HARDENING=ALREADY_RUNNING");
  process.exit(0);
}
process.on("exit", () => releaseLock(lockFile, process.pid));

const readJson = <T,>(file: string): T | null => { try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")) as T; } catch { return null; } };
// What the doctor wrote when it started this run: the numbers of the night before are carried in it.
const prev = readJson<NightlyRecord>(lastFile);
const steps: NightlyRecord["steps"] = [];
const step = (name: string, ok: boolean, detail: string) => { steps.push({ name, ok, detail }); console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${detail}`); };
const cmdFrom = (env: string | undefined, fallback: string[]): string[] => { try { return env ? (JSON.parse(env) as string[]) : fallback; } catch { return fallback; } };
const sh = (cmd: string[], timeoutMs: number) => spawnSync(cmd[0]!, cmd.slice(1), { cwd: root, encoding: "utf8", timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, HERMES_HOME: hermes } });
const git = (args: string[]) => spawnSync("git", args, { cwd: root, encoding: "utf8", timeout: 60_000, maxBuffer: 256 * 1024 * 1024 });

// 1. one rotating safe drill (a sandbox: nothing touches the live loop)
try {
  // RICK_NIGHTLY_DRILL_INDEX pins the drill (tests do: the rotating one depends on the date, and some drills need Windows).
  const pinned = Number(process.env.RICK_NIGHTLY_DRILL_INDEX);
  const index = process.env.RICK_NIGHTLY_DRILL_INDEX !== undefined && Number.isInteger(pinned) && pinned >= 0 && pinned < PURE_DRILLS.length ? pinned : drillIndexFor(date, PURE_DRILLS.length);
  const r = await PURE_DRILLS[index]!();
  recordDrill(hermes, r, now);
  step("drill", r.pass, `drill ${r.id} (${r.name}) ${r.pass ? "passed" : `FAILED: ${r.checks.filter((c) => !c.ok).map((c) => c.what).join("; ").slice(0, 200)}`}`);
} catch (error) {
  step("drill", false, `could not run: ${(error instanceof Error ? error.message : String(error)).slice(0, 160)}`);
}

// 2. the full test suite and a fresh Core Health measurement (the measurement runs the suite itself and saves its log)
let coreHealthTotal: number | null = null;
let suiteFailingFiles: number | null = null;
{
  const cmd = cmdFrom(process.env.RICK_NIGHTLY_CORE_HEALTH_CMD, ["npx", "tsx", "scripts/rick-core-health.mts", "--write", "--refresh-suite", "--note", `nightly hardening test ${date}`]);
  const r = sh(cmd, 80 * 60_000);
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  const total = /CORE_HEALTH=WRITTEN .* total=([\d.]+)/.exec(out)?.[1];
  if (/CORE_HEALTH=ALREADY_RUNNING/.test(out)) {
    step("core health", true, "skipped: another measurement was running (tomorrow's run measures again)");
  } else if (r.error || r.status !== 0 || total === undefined) {
    step("core health", false, `the measurement did not finish (${r.error ? r.error.message.slice(0, 80) : `exit ${r.status}, ${total === undefined ? "no total written" : "total written"}`})`);
  } else {
    coreHealthTotal = Number(total);
    step("core health", true, `measured ${coreHealthTotal.toFixed(1)}%`);
  }
  try {
    const parsed = parseSuiteLog(fs.readFileSync(path.join(dir, "suite.log"), "utf8"));
    suiteFailingFiles = parsed ? parsed.bad.length : null;
    step("full tests", parsed !== null, parsed ? `${parsed.tests} tests, ${parsed.fail} failing in ${parsed.bad.length} file(s)${parsed.bad.length ? `: ${parsed.bad.slice(0, 3).join(", ")}` : ""}` : "the suite log has no results");
  } catch {
    step("full tests", false, "the suite log could not be read");
  }
}

// 3. secret scan of what changed since the last night
let scannedTo: string | null = null;
{
  const head = git(["rev-parse", "HEAD"]);
  scannedTo = head.status === 0 ? head.stdout.trim() : null;
  let since = prev?.scannedTo ?? "";
  if (scannedTo && !since) {
    const day = git(["rev-list", "-1", "--before=24 hours ago", "HEAD"]);
    since = day.status === 0 ? day.stdout.trim() : "";
  }
  if (!scannedTo) {
    step("secret scan", false, "could not read the current commit");
  } else if (!since || since === scannedTo) {
    step("secret scan", true, since ? "nothing changed since the last night" : "no earlier commit to compare with: nothing to scan yet");
  } else {
    const diff = git(["diff", "--unified=0", since, scannedTo]);
    if (diff.status !== 0) step("secret scan", false, "git could not produce the diff since the last night");
    else {
      const scan = secretScanOfDiff(diff.stdout);
      step("secret scan", scan.ok, scan.ok ? "no secret in what changed since the last night" : `a secret-like value or file was added (${scan.findings.join(", ")})`);
    }
  }
}

// 4. license check of every locked package (offline: the license each package declares in package-lock.json)
let badLicenses: string[] = [];
try {
  const problems = licenseProblems(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
  badLicenses = problems.map((p) => `${p.name} (${p.license})`);
  step("license check", true, `${problems.length} package(s) with a license that is not allowed or not declared (new ones are reported as worse)`);
} catch (error) {
  step("license check", false, `package-lock.json could not be read (${(error instanceof Error ? error.message : String(error)).slice(0, 100)})`);
}

// 5. Every night: how long each main Command Center page takes (a real server on a temp folder, the real Hermes folder);
//    a page over 2 seconds fails the step (Michael, 2026-10-22: the Command Center felt slow switching pages).
{
  const r = sh(cmdFrom(process.env.RICK_NIGHTLY_PAGE_TIMES_CMD, ["node", "scripts/rick-cc-page-times.mjs", "--max-ms", "2000", "--json", path.join(dir, "page-times.json")]), 10 * 60_000);
  const line = `${r.stdout || ""}`.split("\n").find((l) => l.startsWith("PAGE_TIMES=")) || "";
  const ok = !r.error && r.status === 0;
  // The tool's own last line, in words: "PAGE_TIMES=OK 26 pages, slowest warm click /health 900 ms (limit 2000 ms), 0 failing"
  // or "PAGE_TIMES=SLOW ... N failing: /health (a warm click took 5581 ms (limit 2000))".
  step("page times", ok, ok ? line.replace(/^PAGE_TIMES=OK /, "every main page answered and under 2 s: ") : line ? line.replace(/^PAGE_TIMES=SLOW /, "a main page failed: ") : `the page timing did not run (${r.error ? r.error.message.slice(0, 80) : `exit ${r.status}`})`);
}

// 6. Sundays: the abuse tests (prompt injection, fake approvals, secret theft)
if (etWeekday(date) === 0) {
  const r = sh(cmdFrom(process.env.RICK_NIGHTLY_ABUSE_CMD, ["npm", "run", "security:regression"]), 15 * 60_000);
  step("abuse tests", !r.error && r.status === 0, !r.error && r.status === 0 ? "the security regression gate passed" : `failed (${r.error ? r.error.message.slice(0, 80) : `exit ${r.status}`})`);
}

const partial: Omit<NightlyRecord, "worse"> = { date, startedAt: prev?.date === date ? prev.startedAt : now.toISOString(), finishedAt: new Date().toISOString(), steps, coreHealthTotal: coreHealthTotal ?? prev?.coreHealthTotal ?? null, suiteFailingFiles: suiteFailingFiles ?? prev?.suiteFailingFiles ?? null, badLicenses, scannedTo: scannedTo ?? prev?.scannedTo ?? null };
const record: NightlyRecord = { ...partial, worse: worseThan(prev, partial) };
fs.writeFileSync(`${lastFile}.${process.pid}.tmp`, `${JSON.stringify(record, null, 1)}\n`, "utf8");
fs.renameSync(`${lastFile}.${process.pid}.tmp`, lastFile);
fs.appendFileSync(path.join(dir, "nightly-history.jsonl"), `${JSON.stringify({ date, at: record.finishedAt, total: record.coreHealthTotal, failingFiles: record.suiteFailingFiles, worse: record.worse })}\n`, "utf8");
console.log(`NIGHTLY_HARDENING=${record.worse.length ? "WORSE" : "DONE"} ${date}${record.worse.length ? `: ${record.worse.join("; ")}` : ""}`);
