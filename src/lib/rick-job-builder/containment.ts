/**
 * Level 2 (Rick writes code for one Job from chat, Michael approved 2026-12-17): the one check every other module
 * here depends on. A build or preview turn may touch ONE job's own repo folder and nothing else — not another
 * job's folder, not the brain repo, not any path reached by a symlink out of job-repos/. Proven by resolving real
 * paths on disk, not by string prefix matching (a symlink would defeat that).
 */
import fs from "node:fs";
import path from "node:path";

export class JobBuilderContainmentError extends Error {}

/**
 * Resolves `repoPath` and `jobsRepoRoot` to their real (symlink-free) paths and proves the former sits strictly
 * inside the latter. Throws JobBuilderContainmentError otherwise. Returns the resolved repo path to bind into the
 * sandbox (never the caller-supplied one, which could still contain an unresolved symlink segment).
 */
export function assertContainedJobRepo(repoPath: string, jobsRepoRoot: string): string {
  let root: string;
  try {
    root = fs.realpathSync(jobsRepoRoot);
  } catch (e) {
    throw new JobBuilderContainmentError(`job-repos root does not exist: ${(e as Error).message}`);
  }
  let real: string;
  try {
    real = fs.realpathSync(repoPath);
  } catch (e) {
    throw new JobBuilderContainmentError(`job repo path does not exist: ${(e as Error).message}`);
  }
  const rel = path.relative(root, real);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new JobBuilderContainmentError(`job repo path escapes job-repos root: ${repoPath}`);
  }
  // Exactly one path segment under the root (<root>/<slug>), never a deeper escape via a crafted slug.
  if (rel.includes(path.sep)) {
    throw new JobBuilderContainmentError(`job repo path is not a direct child of job-repos root: ${repoPath}`);
  }
  return real;
}
