/**
 * A growing record of how Rick's chat builds actually turn out (Michael, 2026-12-18): one JSON line per build, so
 * "how good is Rick at building" is a number from real runs, not a feeling. Nothing here changes a build; a failure
 * to write is swallowed. Lines hold counts and yes/no facts only: no instruction text, no code, no secrets.
 */
import fs from "node:fs";
import path from "node:path";
import type { BuildTurnResult } from "./builder";
import type { LookResult } from "./look";

export type BuildScore = {
  at: string;
  jobFolder: string;
  built: boolean;
  /** The agent's process ended cleanly and real files changed. */
  wroteCode: boolean;
  testsPassed: boolean | null;
  repairTurns: number;
  /** The page loaded, was not blank, and had no script errors. null = the browser check could not run. */
  viewable: boolean | null;
  controls: number | null;
  responded: number | null;
  scriptErrors: number | null;
  /** Replay of acceptance.json: passed / failed / none (no file) / could_not_run / null (not wired in). */
  acceptance: string | null;
  acceptanceCases: number | null;
  acceptancePassed: number | null;
};

export function scoreOf(jobFolder: string, result: BuildTurnResult, look: LookResult | undefined, now = new Date()): BuildScore {
  const wroteCode = result.ok && result.exitCode === 0 && !result.timedOut && result.filesChanged.some((f) => !/^\.aider\./.test(f.path));
  const ran = look && look.ran ? look : null;
  return {
    at: now.toISOString(),
    jobFolder,
    built: result.ok,
    wroteCode,
    testsPassed: result.ok ? result.testsPassed : null,
    repairTurns: result.ok ? result.repairTurns ?? 0 : 0,
    viewable: ran ? ran.loaded && ran.errors.length === 0 : null,
    controls: ran ? ran.controls : null,
    responded: ran ? ran.responded : null,
    scriptErrors: ran ? ran.errors.length : null,
    acceptance: result.ok && result.acceptance ? result.acceptance.status : null,
    acceptanceCases: result.ok && result.acceptance && "cases" in result.acceptance ? result.acceptance.cases.length : null,
    acceptancePassed: result.ok && result.acceptance && "cases" in result.acceptance ? result.acceptance.cases.filter((c) => c.passed).length : null,
  };
}

export function appendBuildScore(file: string, score: BuildScore): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${JSON.stringify(score)}\n`);
  } catch {
    /* the record is a convenience; it must never break a build */
  }
}

/** Plain totals over the record, for the report: what share of builds wrote code, passed their tests, and opened clean. */
export function summarizeScores(file: string): { builds: number; wroteCode: number; testsPassed: number; viewable: number; checkedInBrowser: number; answersChecked: number; answersRight: number } {
  const out = { builds: 0, wroteCode: 0, testsPassed: 0, viewable: 0, checkedInBrowser: 0, answersChecked: 0, answersRight: 0 };
  let text = "";
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return out;
  }
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const s = JSON.parse(line) as BuildScore;
      out.builds += 1;
      if (s.wroteCode) out.wroteCode += 1;
      if (s.testsPassed === true) out.testsPassed += 1;
      if (s.viewable !== null) out.checkedInBrowser += 1;
      if (s.viewable === true) out.viewable += 1;
      if (s.acceptance === "passed" || s.acceptance === "failed") out.answersChecked += 1;
      if (s.acceptance === "passed") out.answersRight += 1;
    } catch {
      /* skip a damaged line */
    }
  }
  return out;
}
