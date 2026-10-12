/**
 * After a sync, resolve every loop entry with the repo tsconfig.
 * A broken import fails the sync, restores the last good copy, and alerts once.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const ENTRY_SCRIPTS = [
  "src/lib/rick-worker-orchestrator/worker-job-store.ts",
  "src/lib/rick-dev-orchestrator/atomic.ts",
];

export function snapshotInstall(sourceDir, snapshotDir) {
  rmSync(snapshotDir, { recursive: true, force: true });
  mkdirSync(path.dirname(snapshotDir), { recursive: true });
  cpSync(sourceDir, snapshotDir, { recursive: true });
}

export function rollbackInstall(snapshotDir, sourceDir) {
  if (!existsSync(snapshotDir)) return false;
  rmSync(sourceDir, { recursive: true, force: true });
  mkdirSync(path.dirname(sourceDir), { recursive: true });
  cpSync(snapshotDir, sourceDir, { recursive: true });
  return true;
}

export function checkEntries(opts) {
  const repo = opts.repo;
  const tsx = opts.tsx || path.join(repo, "node_modules/.bin/tsx");
  const tsconfig = path.join(repo, "tsconfig.json");
  const failures = [];
  for (const file of opts.entries || ENTRY_SCRIPTS) {
    const target = path.join(repo, file);
    const run = spawnSync(
      tsx,
      ["--tsconfig", tsconfig, "-e", `await import(${JSON.stringify(target)})`],
      { cwd: repo, encoding: "utf8" },
    );
    if (run.status !== 0) {
      const line = `${run.stderr || ""}\n${run.stdout || ""}`
        .split("\n")
        .find((row) => row.includes("Error:") || row.includes("Cannot find module")) || `exit ${run.status}`;
      failures.push({ file, line: line.trim() });
    }
  }
  return failures;
}

export function runInstallSmoke(opts) {
  const failures = opts.check ? opts.check(opts) : checkEntries(opts);
  if (!failures.length) {
    if (opts.installDir && opts.snapshotDir) snapshotInstall(opts.installDir, opts.snapshotDir);
    return { ok: true, failures: [] };
  }
  const rolled = opts.installDir && opts.snapshotDir ? rollbackInstall(opts.snapshotDir, opts.installDir) : false;
  const line = failures[0].line;
  if (opts.alert) opts.alert(`Rick alert: sync smoke failed and the install was rolled back. ${line}`);
  return { ok: false, failures, rolledBack: rolled, line };
}

function main() {
  const repo = process.argv[2] || "/home/omni/rick-dev";
  const failures = checkEntries({ repo });
  if (failures.length) {
    console.log(`INSTALL_SMOKE=FAIL ${failures[0].file} ${failures[0].line}`);
    process.exit(1);
  }
  console.log("INSTALL_SMOKE=PASS");
}

if (process.argv[1] && process.argv[1].endsWith("rick-install-smoke.mjs")) main();
