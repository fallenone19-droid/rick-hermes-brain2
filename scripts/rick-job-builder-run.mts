#!/usr/bin/env -S npx tsx
/**
 * Level 2: runs ONE build turn for one Job (Michael, 2026-12-17). Control Center (plain JS) cannot import the
 * rick-job-builder TypeScript modules directly, so it spawns this instead and reads the one JSON line it prints.
 *   npx tsx scripts/rick-job-builder-run.mts --repo-path <job repo> --jobs-repo-root <job-repos dir> --instruction "<text>"
 * Always prints exactly one JSON line to stdout (BuildTurnResult, or {ok:false, refusalReason:"error", detail}) and
 * exits 0 on ok:true, 1 otherwise. Never throws past this wrapper: a crash would otherwise look like silence to Michael.
 */
import path from "node:path";
import { runBuildTurnWithRepair } from "../src/lib/rick-job-builder/builder";
import { describeLook, lookAtProject } from "../src/lib/rick-job-builder/look";
import { appendBuildScore, scoreOf } from "../src/lib/rick-job-builder/scores";

const argv = process.argv.slice(2);
const arg = (name: string): string | null => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};

const repoPath = arg("--repo-path");
const jobsRepoRoot = arg("--jobs-repo-root");
const instruction = arg("--instruction");
if (!repoPath || !jobsRepoRoot || !instruction) {
  console.log(JSON.stringify({ ok: false, refusalReason: "error", detail: "give --repo-path, --jobs-repo-root and --instruction" }));
  process.exit(1);
}

try {
  const result = await runBuildTurnWithRepair({ repoPath, jobsRepoRoot, instruction });
  // Eyes: open what was built in a real browser. Never allowed to break the build's own result.
  let out: Record<string, unknown> = { ...result };
  if (result.ok) {
    const look = lookAtProject(repoPath, path.join(path.dirname(jobsRepoRoot), "build-looks"));
    out = { ...out, look, lookNote: describeLook(look) };
    appendBuildScore(path.join(path.dirname(jobsRepoRoot), "build-scores.jsonl"), scoreOf(path.basename(repoPath), result, look));
  } else {
    appendBuildScore(path.join(path.dirname(jobsRepoRoot), "build-scores.jsonl"), scoreOf(path.basename(repoPath), result, undefined));
  }
  console.log(JSON.stringify(out));
  process.exit(result.ok ? 0 : 1);
} catch (e) {
  console.log(JSON.stringify({ ok: false, refusalReason: "error", detail: e instanceof Error ? e.message : String(e) }));
  process.exit(1);
}
