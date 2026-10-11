/**
 * After a land, rebase later pending gates onto the new main.
 * Prints a plan. --apply rebases cursor/* branches in a scratch clone.
 * It does not merge. A conflict stays an alert for a new approval.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gatesNeedingRebase } from "../src/lib/rick-worker-orchestrator/overnight.ts";

function hermesHome(): string {
  if (process.env.HERMES_HOME) return process.env.HERMES_HOME;
  if (process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, "hermes");
  return "/mnt/c/Users/falle/AppData/Local/hermes";
}

function readGates(): Array<Record<string, unknown>> {
  const dir = process.env.RICK_DISCORD_HUMAN_GATE_DIR || path.join(hermesHome(), "rick-discord-human-gates");
  const gates = [];
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return gates;
  }
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    try {
      gates.push(JSON.parse(readFileSync(path.join(dir, name), "utf8").replace(/^\uFEFF/, "")));
    } catch {
      /* skip */
    }
  }
  return gates;
}

const repo = process.cwd();
const main = execFileSync("git", ["rev-parse", "origin/main"], { cwd: repo, encoding: "utf8" }).trim();
const drifted = gatesNeedingRebase(readGates(), main);
if (!drifted.length) {
  console.log("OVERNIGHT_REGATE=NONE");
  process.exit(0);
}
const apply = process.argv.includes("--apply");
for (const gate of drifted) {
  const branch = String(gate.branch || "");
  const pr = gate.pr_number || "";
  if (!apply) {
    console.log(`OVERNIGHT_REGATE=NEEDED pr=${pr} branch=${branch}`);
    continue;
  }
  const scratch = mkdtempSync(path.join(tmpdir(), "rick-regate-"));
  try {
    execFileSync("git", ["clone", "--local", repo, scratch], { stdio: "ignore" });
    execFileSync("git", ["fetch", "origin", branch, "main"], { cwd: scratch, stdio: "ignore" });
    execFileSync("git", ["checkout", "-B", branch, `origin/${branch}`], { cwd: scratch, stdio: "ignore" });
    execFileSync("git", ["rebase", "origin/main"], { cwd: scratch, stdio: "pipe" });
    const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: scratch, encoding: "utf8" }).trim();
    execFileSync("git", ["push", "origin", `HEAD:${branch}`, `--force-with-lease=refs/heads/${branch}:${gate.bound_head}`], {
      cwd: scratch,
      stdio: "ignore",
    });
    console.log(`OVERNIGHT_REGATE=REBASED pr=${pr} head=${head}`);
  } catch (error) {
    try {
      execFileSync("git", ["rebase", "--abort"], { cwd: scratch, stdio: "ignore" });
    } catch {
      /* no rebase */
    }
    const detail = error instanceof Error ? error.message : String(error);
    const reason = /conflict|could not apply/i.test(detail) ? "CONFLICT" : "GIT";
    console.log(`OVERNIGHT_REGATE=${reason} pr=${pr}`);
  }
}
