/**
 * Test helper: a real bare origin and a clone of it, so the watchdog can build its scheduled tree (it never runs the doctor from the repo checkout).
 * Every git call THROWS when it fails (a fixture that cannot be built must fail the test in setup, not let it pass for the wrong reason), and nothing here
 * uses `git push`: a sandbox that blocks pushes (the Inspector's) can still build the fixture. The origin gets a commit by a fetch into the bare repository.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** Puts the clone's HEAD on the origin's main (what `git push origin HEAD:main` does), without a push, then refreshes the clone's view of it. */
export function publishMain(origin: string, repo: string): void {
  git(origin, "fetch", "-q", repo, "+HEAD:refs/heads/main");
  git(repo, "fetch", "-q", "origin");
}

export function makeRepoWithOrigin(root: string, files: Record<string, string> = { "scripts/keep.txt": "tracked\n" }): { origin: string; repo: string } {
  const origin = path.join(root, "origin.git");
  const repo = path.join(root, "repo");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "clone", "-q", origin, repo);
  const all: Record<string, string> = { "tsconfig.json": "{}\n", ".gitignore": "node_modules\n", ...files };
  for (const [rel, text] of Object.entries(all)) {
    mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    writeFileSync(path.join(repo, rel), text);
  }
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "init");
  publishMain(origin, repo);
  return { origin, repo };
}
