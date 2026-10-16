#!/usr/bin/env node
/**
 * Scan a git diff for secrets (added lines + secret-like paths).
 * Exit 0 = clean; exit 1 = SECRET_IN_DIFF:<names> (no matched secret text).
 *
 * Usage:
 *   npx tsx scripts/rick-pr-secret-scan.mts [--base origin/main] [--head HEAD]
 */
import { spawnSync } from "node:child_process";
import {
  formatSecretGateError,
  scanUnifiedDiffForSecrets,
} from "../src/lib/rick-security/pr-diff-secret-scan";

const GIT_TIMEOUT_MS = 120_000;

function parseArgs(argv: string[]): { base: string; head: string } {
  let base = "origin/main";
  let head = "HEAD";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--base" && argv[i + 1]) {
      base = argv[++i];
    } else if (a === "--head" && argv[i + 1]) {
      head = argv[++i];
    }
  }
  return { base, head };
}

function gitDiff(base: string, head: string): string {
  const r = spawnSync("git", ["diff", `${base}...${head}`], {
    encoding: "utf8",
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (r.error) {
    console.error(`RICK_PR_SECRET_SCAN=FAIL git error: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) {
    console.error(`RICK_PR_SECRET_SCAN=FAIL git exit ${r.status}`);
    if (r.stderr) console.error(r.stderr.trim());
    process.exit(1);
  }
  return r.stdout || "";
}

function main() {
  const { base, head } = parseArgs(process.argv.slice(2));
  const diff = gitDiff(base, head);
  const scan = scanUnifiedDiffForSecrets(diff);
  if (scan.ok) {
    console.log("RICK_PR_SECRET_SCAN=PASS");
    process.exit(0);
  }
  console.error(formatSecretGateError(scan));
  process.exit(1);
}

main();
