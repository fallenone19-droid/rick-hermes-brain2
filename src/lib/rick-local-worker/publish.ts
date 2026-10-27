/** The only code that pushes and opens a pull request for a local job. The agent never gets here. */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Publisher } from "./runner";

export function originPublisher(opts: { originCli?: string } = {}): Publisher {
  const cli = opts.originCli ?? process.env.RICK_ORIGIN_CLI ?? "origin";
  return async ({ worktree, branch, title, body }) => {
    const push = spawnSync("git", ["-c", "core.hooksPath=/dev/null", "push", "-u", "origin", branch], { cwd: worktree, encoding: "utf8" });
    if (push.status !== 0) throw new Error(`git push failed: ${(push.stderr || "").slice(0, 200)}`);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-pr-"));
    const bodyFile = path.join(dir, "body.md");
    fs.writeFileSync(bodyFile, body, "utf8");
    try {
      const pr = spawnSync(cli, ["pr", "create", "-t", title, "-F", bodyFile, "--head", branch], { cwd: worktree, encoding: "utf8" });
      const out = `${pr.error ? `${pr.error.message} ` : ""}${pr.stdout ?? ""}\n${pr.stderr ?? ""}`;
      const m = /\/pull\/(\d+)/.exec(out);
      if (pr.status !== 0 || !m) {
        // the branch was pushed but has no pull request: take it back off the remote so nothing is left lying there
        spawnSync("git", ["-c", "core.hooksPath=/dev/null", "push", "origin", "--delete", branch], { cwd: worktree, encoding: "utf8" });
        throw new Error(`pull request was not opened: ${out.replace(/\s+/g, " ").slice(0, 200)}`);
      }
      return { prNumber: Number(m[1]), url: (/https?:\/\/\S+\/pull\/\d+/.exec(out) ?? [""])[0] };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}
