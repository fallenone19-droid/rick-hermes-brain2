import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { execFileSync, spawnSync } from "node:child_process";
import { firstTryReport, laneOf, readPrRounds, readUsageLog, renderFirstTryReport, type PrRounds } from "./first-try";

const made: string[] = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const home = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "first-try-"));
  made.push(d);
  fs.mkdirSync(path.join(d, "rick-inspections", "jobs"), { recursive: true });
  return d;
};
const usage = (h: string, rows: Array<Record<string, unknown>>) => fs.writeFileSync(path.join(h, "rick-inspections", "usage.jsonl"), `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`, "utf8");
const verdictFile = (h: string, pr: number, branch: string) => fs.writeFileSync(path.join(h, "rick-inspections", `pr-${pr}.json`), JSON.stringify({ latest: { branch }, history: [{ branch }] }), "utf8");
const line = (pr: number, verdict: "PASS" | "FAIL", inspectedAt: string, costUsd: number | null = 1) => ({ pr, model: "m", tokensIn: 1, tokensOut: 1, costUsd, inspectedAt, verdict, grade: verdict === "PASS" ? "B" : "C" });
const mk = (pr: number, branch: string, verdicts: Array<"PASS" | "FAIL">, day = "2026-10-20"): PrRounds => ({
  pr,
  branch,
  lane: laneOf(branch),
  rounds: verdicts.map((verdict, i) => ({ verdict, inspectedAt: `${day}T0${i}:00:00.000Z`, costUsd: 1 })),
});

describe("lane from the branch", () => {
  it("claude/ and loop- are Claude Code, cursor/ is Cursor, local/ is the local workers, the rest is other", () => {
    assert.equal(laneOf("claude/first-try-report"), "claude-code");
    assert.equal(laneOf("loop-gate-carry-over"), "claude-code");
    assert.equal(laneOf("cursor/rick-cc-poll-4b54"), "cursor");
    assert.equal(laneOf("local/demo-site-1"), "local");
    assert.equal(laneOf("feature/x"), "other");
    assert.equal(laneOf(""), "other");
  });
});

describe("first-try report", () => {
  it("a pull request that failed first and passed later is NOT a first-try pass; one that passed straight away is", () => {
    const r = firstTryReport([mk(1, "claude/a", ["PASS"]), mk(2, "claude/b", ["FAIL", "PASS"]), mk(3, "claude/c", ["FAIL", "FAIL", "PASS"]), mk(4, "claude/d", ["PASS"])]);
    assert.equal(r.lanes["claude-code"].prs, 4);
    assert.equal(r.lanes["claude-code"].firstTryPass, 2);
    assert.equal(r.lanes["claude-code"].firstTryPct, 50);
    assert.equal(r.lanes["claude-code"].endedPass, 4);
    assert.equal(r.lanes["claude-code"].meanRounds, 1.75);
  });
  it("a pull request that never passed counts as not first-try and not ended with a pass", () => {
    const r = firstTryReport([mk(1, "cursor/a", ["FAIL"]), mk(2, "cursor/b", ["PASS"])]);
    assert.equal(r.lanes.cursor.firstTryPass, 1);
    assert.equal(r.lanes.cursor.endedPass, 1);
    assert.equal(r.lanes.cursor.prs, 2);
  });
  it("lanes are counted apart and the total adds them up", () => {
    const r = firstTryReport([mk(1, "claude/a", ["PASS"]), mk(2, "cursor/b", ["FAIL"]), mk(3, "local/c", ["PASS"]), mk(4, "weird", ["PASS"])]);
    assert.deepEqual([r.lanes["claude-code"].prs, r.lanes.cursor.prs, r.lanes.local.prs, r.lanes.other.prs, r.total.prs], [1, 1, 1, 1, 4]);
    assert.equal(r.total.firstTryPct, 75);
  });
  it("--since keeps only pull requests whose FIRST verdict is on or after the day", () => {
    const r = firstTryReport([mk(1, "claude/a", ["PASS"], "2026-10-10"), mk(2, "claude/b", ["FAIL", "PASS"], "2026-10-20"), mk(3, "claude/c", ["PASS"], "2026-10-19")], { since: "2026-10-19" });
    assert.equal(r.lanes["claude-code"].prs, 2);
    assert.equal(r.lanes["claude-code"].firstTryPass, 1);
  });
  it("no pull requests gives zeros, not NaN", () => {
    const r = firstTryReport([]);
    assert.deepEqual(r.total, { prs: 0, firstTryPass: 0, firstTryPct: 0, endedPass: 0, meanRounds: 0, meanCostUsd: 0 });
    assert.match(renderFirstTryReport(r), /No inspected pull requests yet/);
  });
  it("the plain-English text names the lane, the percentage and the counts, and skips empty lanes", () => {
    const text = renderFirstTryReport(firstTryReport([mk(1, "claude/a", ["FAIL", "PASS"]), mk(2, "claude/b", ["PASS"])]));
    assert.match(text, /Claude Code: 50% first-try \(1 of 2\)/);
    assert.doesNotMatch(text, /Cursor workers/);
    assert.match(text, /All lanes: 50% first-try \(1 of 2\)/);
  });
});

describe("reading the Inspector's own files", () => {
  it("builds the rounds from usage.jsonl in time order, whatever order the lines are in, and takes the branch from pr-N.json", () => {
    const h = home();
    usage(h, [line(7, "PASS", "2026-10-20T03:00:00.000Z"), line(7, "FAIL", "2026-10-20T01:00:00.000Z", 2), line(8, "PASS", "2026-10-21T00:00:00.000Z", null)]);
    verdictFile(h, 7, "cursor/seven");
    verdictFile(h, 8, "claude/eight");
    const rounds = readPrRounds(h);
    assert.equal(rounds.length, 2);
    assert.deepEqual(rounds[0]!.rounds.map((r) => r.verdict), ["FAIL", "PASS"]);
    assert.equal(rounds[0]!.lane, "cursor");
    assert.equal(rounds[1]!.lane, "claude-code");
    const r = firstTryReport(rounds);
    assert.equal(r.lanes.cursor.firstTryPass, 0, "the EARLIEST verdict decides, not the order of the lines");
    assert.equal(r.lanes["claude-code"].firstTryPass, 1);
    assert.equal(r.lanes.cursor.meanCostUsd, 3);
  });
  it("falls back to the inspection job file for the branch, and to 'other' when neither file is there", () => {
    const h = home();
    usage(h, [line(9, "PASS", "2026-10-20T00:00:00.000Z"), line(10, "PASS", "2026-10-20T00:00:00.000Z")]);
    fs.writeFileSync(path.join(h, "rick-inspections", "jobs", "pr-9.job.json"), JSON.stringify({ branch: "local/demo" }), "utf8");
    const byPr = new Map(readPrRounds(h).map((p) => [p.pr, p.lane]));
    assert.equal(byPr.get(9), "local");
    assert.equal(byPr.get(10), "other");
  });
  it("ignores a usage line with no time, no number, or no verdict, and an unreadable file is an empty report", () => {
    const h = home();
    usage(h, [{ pr: 1, verdict: "PASS" }, { inspectedAt: "2026-10-20T00:00:00.000Z", verdict: "PASS" }, { pr: 2, inspectedAt: "2026-10-20T00:00:00.000Z", verdict: "MAYBE" }, line(3, "PASS", "2026-10-20T00:00:00.000Z")]);
    assert.deepEqual(readPrRounds(h).map((p) => p.pr), [3]);
    assert.deepEqual(readPrRounds(fs.mkdtempSync(path.join(os.tmpdir(), "first-try-empty-"))), []);
  });
});

describe("a broken or missing log", () => {
  it("one half-written line is skipped and counted, and the good line before it still counts", () => {
    const h = home();
    fs.writeFileSync(path.join(h, "rick-inspections", "usage.jsonl"), `${JSON.stringify(line(5, "PASS", "2026-10-20T00:00:00.000Z"))}\n{"pr":5,\n`, "utf8");
    verdictFile(h, 5, "claude/five");
    const log = readUsageLog(h);
    assert.equal(log.exists, true);
    assert.equal(log.skipped, 1);
    const prs = readPrRounds(h, log);
    assert.equal(prs.length, 1);
    const text = renderFirstTryReport(firstTryReport(prs, { skippedLines: log.skipped }));
    assert.match(text, /1 unreadable line in usage\.jsonl skipped/);
    assert.match(text, /Claude Code: 100% first-try \(1 of 1\)/);
  });
  it("a JSON line that is not an object (a number, an array) is skipped too", () => {
    const h = home();
    fs.writeFileSync(path.join(h, "rick-inspections", "usage.jsonl"), `5\n[1,2]\n${JSON.stringify(line(6, "FAIL", "2026-10-20T00:00:00.000Z"))}\n`, "utf8");
    const log = readUsageLog(h);
    assert.equal(log.skipped, 2);
    assert.equal(log.rows.length, 1);
  });
  it("no usage.jsonl at all is told apart from an empty one", () => {
    const missing = fs.mkdtempSync(path.join(os.tmpdir(), "first-try-none-"));
    made.push(missing);
    assert.equal(readUsageLog(missing).exists, false);
    const h = home();
    fs.writeFileSync(path.join(h, "rick-inspections", "usage.jsonl"), "", "utf8");
    assert.equal(readUsageLog(h).exists, true);
  });
  it("the command says FAIL and exits 1 for a folder with no usage.jsonl, and works for a real one", () => {
    const script = path.join(process.cwd(), "scripts", "rick-first-try-report.mts");
    const bad = spawnSync("npx", ["tsx", script, "--hermes", path.join(os.tmpdir(), "first-try-does-not-exist")], { encoding: "utf8" });
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /FIRST_TRY_REPORT=FAIL no usage\.jsonl at /);
    const h = home();
    usage(h, [line(1, "PASS", "2026-10-20T00:00:00.000Z")]);
    verdictFile(h, 1, "claude/one");
    const ok = execFileSync("npx", ["tsx", script, "--hermes", h], { encoding: "utf8" });
    assert.match(ok, /Claude Code: 100% first-try \(1 of 1\)/);
    assert.match(ok, /Counted per pull request/);
  });
});
