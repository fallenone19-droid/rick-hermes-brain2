/**
 * Rules for scripts a scheduled task runs. No network. No prompts.
 */

export const SCHEDULED_SCRIPT_NAMES = [
  "scripts/rick-permanent-watchdog.ps1",
  "scripts/rick-watchdog-pass.sh",
  "scripts/rick-loop-doctor.ps1",
  "scripts/rick-sentinel.ps1",
  "scripts/rick-gates-ref-poll.ps1",
  "scripts/rick-post-approve-auto-sync.ps1",
  "scripts/rick-nightly-backup.ps1",
  "scripts/rick-discord-human-gate-live-dispatch.ps1",
  "scripts/sync-hermes.ps1",
] as const;

export const REQUIRED_LOOP_BINARIES = ["node_modules/.bin/tsx"] as const;

const BANNED: Array<{ code: string; pattern: RegExp }> = [
  { code: "BARE_NPX", pattern: /(^|[^A-Za-z0-9_-])npx(?!\s+--no-install)\b/ },
  { code: "NPM_INSTALL", pattern: /(^|[^A-Za-z0-9_-])npm\s+install\b/ },
  { code: "READ_P", pattern: /(^|[^A-Za-z0-9_-])read\s+-p\b/ },
  { code: "READ_HOST", pattern: /\bRead-Host\b/ },
  { code: "PAUSE", pattern: /(^|[^A-Za-z0-9_-])pause\b/ },
];

function executableLines(text: string): string[] {
  return text.split(/\n/).filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith("#") || trimmed.startsWith("//")) return false;
    return true;
  });
}

/** Names of banned prompt or install calls. Empty means the script is safe to schedule. */
export function bannedScheduledCalls(text: string): string[] {
  const found = new Set<string>();
  for (const line of executableLines(text)) {
    for (const rule of BANNED) {
      if (rule.pattern.test(line)) found.add(rule.code);
    }
  }
  return [...found];
}

export function missingRequiredBinaries(existing: ReadonlySet<string>): string[] {
  return REQUIRED_LOOP_BINARIES.filter((bin) => !existing.has(bin));
}

/** A timed-out step is recorded and the pass moves on. It never waits for stdin. */
export function stepFinished(opts: { name: string; exitCode: number }): { name: string; result: "PASS" | "TIMEOUT" | "FAIL"; continue: true } {
  if (opts.exitCode === 0) return { name: opts.name, result: "PASS", continue: true };
  if (opts.exitCode === 124 || opts.exitCode === 137) return { name: opts.name, result: "TIMEOUT", continue: true };
  return { name: opts.name, result: "FAIL", continue: true };
}
