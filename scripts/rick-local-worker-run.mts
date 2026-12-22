#!/usr/bin/env -S npx tsx
/**
 * Runs ONE local worker job (pilot step 3a). Ships OFF: RICK_LOCAL_WORKERS.json in the Hermes folder must say "enabled": true.
 *   npx tsx scripts/rick-local-worker-run.mts --task-id <id> --item <roadmap item> --title "<task text>" [--repo .] [--hermes <dir>] [--base origin/main] [--agent aider|mini-swe-agent] [--job-id <id>]
 * Exit 0 = landed on main (the self-edit guard passed; the Inspector grades it in the background), 1 = the job failed or the task was handed to Claude Code, 3 = refused or paused (nothing was tried).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { aiderAgentRunner } from "../src/lib/rick-local-worker/aider";
import { miniAgentRunner } from "../src/lib/rick-local-worker/agent";
import { readLocalWorkerConfig } from "../src/lib/rick-local-worker/config";
import { mainPublisher } from "../src/lib/rick-local-worker/publish";
import { runLocalJob } from "../src/lib/rick-local-worker/runner";

const argv = process.argv.slice(2);
const arg = (name: string): string | null => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1]! : null;
};
const hermesDir = arg("--hermes") || process.env.HERMES_HOME || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "hermes") : "");
if (!hermesDir) {
  console.log("LOCAL_WORKER=ERROR give --hermes <folder> or set HERMES_HOME (no guess is made about whose folder it is)");
  process.exit(2);
}
const hermes = path.resolve(hermesDir);
const repo = path.resolve(arg("--repo") ?? ".");
const taskId = arg("--task-id");
const item = arg("--item");
const title = arg("--title");
if (!taskId || !item || !title) {
  console.log("LOCAL_WORKER=ERROR give --task-id, --item and --title");
  process.exit(2);
}
const jobIdArg = arg("--job-id");
if (jobIdArg !== null && !/^[\w.-]{1,80}$/.test(jobIdArg)) {
  console.log("LOCAL_WORKER=ERROR --job-id may only hold letters, digits, dot, dash and underscore (80 at most)");
  process.exit(2);
}
const cfg = readLocalWorkerConfig(hermes);
const agentArg = arg("--agent");
if (agentArg !== null && agentArg !== "aider" && agentArg !== "mini-swe-agent") {
  console.log(`LOCAL_WORKER=ERROR --agent must be aider or mini-swe-agent, not "${agentArg.slice(0, 40)}"`);
  process.exit(2);
}
const cfgAgent: "aider" | "mini-swe-agent" = agentArg ?? cfg.agent;
const venvDir = path.join(os.homedir(), ".rick-toolkit", "venvs", cfgAgent === "aider" ? "code" : "code-mini");
const roBinds = fs.existsSync(path.join(repo, "node_modules")) ? [fs.realpathSync(path.join(repo, "node_modules"))] : [];
const result = await runLocalJob({ task_id: taskId, roadmap_item: item, title }, {
  repo, hermesHome: hermes, config: { ...cfg, agent: cfgAgent }, baseRef: arg("--base") ?? "origin/main", venvDir,
  agent: cfgAgent === "aider" ? aiderAgentRunner(cfg, { venvDir, roBinds }) : miniAgentRunner(cfg, { venvDir, roBinds }),
  publish: mainPublisher({ repo }),
  ...(jobIdArg ? { newId: () => jobIdArg } : {}),
});
console.log(`LOCAL_WORKER=${result.status} ${result.reason}${result.prNumber ? ` pr=${result.prNumber}` : ""}${result.escalated ? " (handed to Claude Code)" : ""}`);
console.log(JSON.stringify(result));
process.exit(result.status === "PR_OPENED" ? 0 : result.status === "REFUSED" || result.status === "PAUSED" ? 3 : 1);
