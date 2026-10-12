/**
 * The loop's own git commits (rebases, handoff repairs) always carry this identity.
 * The PC has no global git identity, so relying on git config fails with "empty ident name".
 */
export const LOOP_GIT_IDENTITY = {
  GIT_AUTHOR_NAME: "Rick Loop",
  GIT_AUTHOR_EMAIL: "rick-loop@local",
  GIT_COMMITTER_NAME: "Rick Loop",
  GIT_COMMITTER_EMAIL: "rick-loop@local",
} as const;

export function loopGitEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...base, ...LOOP_GIT_IDENTITY };
}

/**
 * Why a `git rebase` failed. Only unmerged paths are a real conflict; anything else
 * (missing identity, lock file, permissions) is a git error and is reported as such.
 */
export function classifyRebaseFailure(opts: { unmergedPaths: string[]; output: string }): string {
  if (opts.unmergedPaths.length > 0) return "REBASE_CONFLICT";
  const lines = opts.output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const detail = lines.find((line) => /^(fatal|error):/i.test(line)) || lines[0] || "unknown";
  return `GIT_ERROR ${detail.slice(0, 200)}`;
}
