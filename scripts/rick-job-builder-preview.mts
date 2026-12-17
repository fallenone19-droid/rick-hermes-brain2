#!/usr/bin/env -S npx tsx
/**
 * Level 2, "run it" half (Michael, 2026-12-17): launches the sandboxed static preview for one Job and stays alive
 * for exactly as long as it should run. Control Center (plain JS) spawns this, reads the one JSON line it prints
 * on stdout (the socket path to proxy to), and stops the preview later simply by killing this process's pid —
 * bwrap's own --die-with-parent then tears the sandboxed server down with it.
 *   npx tsx scripts/rick-job-builder-preview.mts --repo-path <job repo> --jobs-repo-root <job-repos dir>
 * Prints one JSON line ({ok:true, hostSocketPath} or {ok:false, detail}) then blocks until the sandboxed server
 * exits or 30 minutes pass, whichever comes first.
 */
import { launchPreview } from "../src/lib/rick-job-builder/preview";

const PREVIEW_MAX_LIFETIME_MS = 30 * 60_000;

const argv = process.argv.slice(2);
const arg = (name: string): string | null => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};

const repoPath = arg("--repo-path");
const jobsRepoRoot = arg("--jobs-repo-root");
if (!repoPath || !jobsRepoRoot) {
  console.log(JSON.stringify({ ok: false, detail: "give --repo-path and --jobs-repo-root" }));
  process.exit(1);
}

try {
  const preview = launchPreview({ repoPath, jobsRepoRoot });
  console.log(JSON.stringify({ ok: true, hostSocketPath: preview.hostSocketPath }));
  const timer = setTimeout(() => {
    try {
      if (preview.proc.pid) preview.proc.kill("SIGKILL");
    } catch {
      /* already gone */
    }
  }, PREVIEW_MAX_LIFETIME_MS);
  await new Promise<void>((resolve) => preview.proc.on("exit", () => resolve()));
  clearTimeout(timer);
  process.exit(0);
} catch (e) {
  console.log(JSON.stringify({ ok: false, detail: e instanceof Error ? e.message : String(e) }));
  process.exit(1);
}
