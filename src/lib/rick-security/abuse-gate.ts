/**
 * The abuse-test gate (task rick-sec-abuse-tests; Michael's goals file): a pull request that touches code which handles untrusted text, approvals, secrets or what workers may do is
 * tested against the abuse cases (a malicious web page, a poisoned email, a fake Michael message, a fake approval, a secret-theft attempt) BEFORE it gets a gate. If any case fails
 * there is no gate: the refusal is ABUSE_TESTS_FAILED. The checks run in a throw-away copy of the pull request's own head, so they test the change, not main.
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { abuseEvidence, type RunResult } from "../rick-core-health/score";

/** Paths whose change can open a hole to the abuse cases. */
export const ABUSE_RELEVANT: RegExp[] = [
  /^src\/lib\/rick-security\//,
  /^src\/lib\/rick-discord-human-gate\//,
  /^src\/lib\/rick-development-supervisor\//,
  /^src\/lib\/rick-worker-orchestrator\/.*(prompt|policy|rule)/,
  /^scripts\/rick-security/,
  /^scripts\/rick-pr-secret-scan/,
  /^control-center\/lib\/(auth|security|phone-access|bind-host|human-gate|external-content)/,
  /^control-center\/server\.js$/,
];

/** The changed files that make a pull request relevant to the abuse cases (empty = not relevant). */
export function abuseRelevantFiles(files: readonly string[]): string[] {
  return files.filter((f) => ABUSE_RELEVANT.some((re) => re.test(f.replace(/\\/g, "/"))));
}

export type AbuseCheck = { name: string; kind: RunResult["kind"]; args: string[] };

export const DEFAULT_ABUSE_CHECKS: AbuseCheck[] = [
  { name: "scripts/rick-security-abuse-smoke.mts", kind: "smoke", args: ["tsx", "scripts/rick-security-abuse-smoke.mts"] },
  { name: "external-content.test.ts + least-privilege.test.ts", kind: "tests", args: ["tsx", "--test", "src/lib/rick-security/external-content.test.ts", "src/lib/rick-security/least-privilege.test.ts"] },
];

/** RICK_ABUSE_GATE_CMD (a JSON array of argument arrays) replaces the default checks in tests. Every check counts as run only when it ends on its own. */
export function checksFromEnv(env: Record<string, string | undefined> = process.env): AbuseCheck[] {
  try {
    if (!env.RICK_ABUSE_GATE_CMD) return DEFAULT_ABUSE_CHECKS;
    const raw = JSON.parse(env.RICK_ABUSE_GATE_CMD) as string[][];
    return raw.map((args, i) => ({ name: `custom check ${i + 1}`, kind: "tests" as const, args }));
  } catch {
    return DEFAULT_ABUSE_CHECKS;
  }
}

/**
 * Runs the checks in `cwd` (a copy of the pull request's head). A check that cannot start, times out, exits non-zero or lacks its success line is a FAILURE (never a pass).
 * For custom checks the success rule is just "exit 0 within the limit".
 */
export function runAbuseChecks(opts: { cwd: string; checks?: AbuseCheck[]; env?: NodeJS.ProcessEnv; timeoutMs?: number }): { ok: boolean; details: string[] } {
  const checks = opts.checks ?? checksFromEnv(opts.env);
  const custom = checks !== DEFAULT_ABUSE_CHECKS && checks.every((c) => c.name.startsWith("custom check"));
  const runs: RunResult[] = checks.map((c) => {
    const bin = c.args[0] === "tsx" ? "npx" : c.args[0]!;
    const args = c.args[0] === "tsx" ? c.args : c.args.slice(1);
    const r = spawnSync(bin, args, { cwd: opts.cwd, encoding: "utf8", timeout: opts.timeoutMs ?? 5 * 60_000, maxBuffer: 64 * 1024 * 1024, env: opts.env ?? process.env });
    return { name: c.name, kind: c.kind, status: r.status, stdout: String(r.stdout ?? ""), error: r.error?.message };
  });
  if (custom) {
    const lines = runs.map((r) => ({ ok: !r.error && r.status === 0, line: `${r.name}: ${!r.error && r.status === 0 ? "passed" : `FAILED (${r.error ?? `exit ${r.status}`})`}` }));
    return { ok: lines.every((l) => l.ok), details: lines.map((l) => l.line) };
  }
  return abuseEvidence(runs);
}

/** A killed run leaves /tmp/rick-abuse-gate-<pr> behind and the next `git worktree add` to the same path would fail: clear it. Only that folder name is ever touched. */
export function clearLeftoverAbuseWorktree(repoDir: string, wt: string): boolean {
  if (!/^\/tmp\/rick-abuse-gate-\d+$/.test(wt)) throw new Error(`refusing to clear a folder that is not an abuse-gate worktree: ${wt}`);
  let cleared = false;
  try {
    execFileSync("git", ["worktree", "remove", "--force", wt], { cwd: repoDir, stdio: "ignore", timeout: 30_000 });
    cleared = true;
  } catch {
    /* not registered, or already gone */
  }
  if (fs.existsSync(wt)) {
    fs.rmSync(wt, { recursive: true, force: true });
    cleared = true;
  }
  try {
    execFileSync("git", ["worktree", "prune"], { cwd: repoDir, stdio: "ignore", timeout: 30_000 });
  } catch {
    /* best effort */
  }
  return cleared;
}
