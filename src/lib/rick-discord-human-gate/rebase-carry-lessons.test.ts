/**
 * The approved-gate rebase (rebasePrBranchAndCarry, which falls back to merging main) when the pull request and main each added a lesson: the lessons files conflict, the resolver merges them, and the outcome is
 * the normal "the patch changed, a new gate is needed" (PATCH_ID_CHANGED), NOT the dead end REBASE_CONFLICT. Real git, temporary origin and gate folder.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { renderLessonsMarkdown, type Lesson } from "../rick-lessons/lessons";
import { stringifyLessons } from "../rick-loop-doctor/lessons-merge";
import { applyDiscordDecision, attachDiscordMessageId, createDurableHumanGate, loadHumanGate, recomputeCompleteDiffSha256 } from "./index";
import { stablePatchId } from "./patch-id";
import { rebasePrBranchAndCarry } from "./rebase-carry";

const ENV = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null" } as NodeJS.ProcessEnv;
const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const channelBinding = { human_gate_channel_name: "#ricks-approvals" as const, human_gate_channel_id: "1555002829209600060", human_gate_channel_verified: true as const, live_gate_dispatch: "READY" as const, blocker: null };
const lesson = (id: string): Lesson => ({ id, title: `title ${id}`, area: "loop", signature: `SIG_${id}`, root_cause: "why", fix: "how", fixed_in: "PR 1", fixed_at: "2026-10-01T00:00:00Z", rule: "rule", worker_prompt: false, source: "test" }) as Lesson;
const doc = (ls: Lesson[]) => stringifyLessons({ schemaVersion: 1, kind: "rick_lessons_v1", note: "n", lessons: ls });

test("the pull request and main each add a lesson: the approved-gate rebase (through the merge-main fallback) merges the lessons files and ends in PATCH_ID_CHANGED (a new gate), never REBASE_CONFLICT", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "carry-lessons-"));
  const keys = ["RICK_DISCORD_HUMAN_GATE_DIR", "RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE", "RICK_WAITING_TASKS_PATH"];
  const before = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { RICK_DISCORD_HUMAN_GATE_DIR: path.join(root, "gates"), RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE: "1", RICK_WAITING_TASKS_PATH: path.join(root, "WAITING.json") });
  try {
    const origin = path.join(root, "origin.git");
    const repo = path.join(root, "repo");
    git(root, "init", "-q", "--bare", "-b", "main", origin);
    git(root, "clone", "-q", origin, repo);
    const write = (rel: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
      fs.writeFileSync(path.join(repo, rel), text);
    };
    const base = [lesson("L-001"), lesson("L-002")];
    write("lessons/LESSONS.json", doc(base));
    write("lessons/LESSONS.md", renderLessonsMarkdown(base));
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "base");
    git(repo, "push", "-q", "origin", "HEAD:main");
    const oldBase = git(repo, "rev-parse", "HEAD");
    git(repo, "checkout", "-q", "-b", "pr-branch");
    write("lessons/LESSONS.json", doc([...base, lesson("L-051")]));
    write("lessons/LESSONS.md", renderLessonsMarkdown([...base, lesson("L-051")]));
    write("pr-work.txt", "the pull request's own work\n");
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "pr adds L-051");
    git(repo, "push", "-q", "origin", "pr-branch");
    const oldHead = git(repo, "rev-parse", "HEAD");
    git(repo, "checkout", "-q", "main");
    write("lessons/LESSONS.json", doc([...base, lesson("L-050")]));
    write("lessons/LESSONS.md", renderLessonsMarkdown([...base, lesson("L-050")]));
    git(repo, "add", ".");
    git(repo, "commit", "-q", "-m", "main adds L-050");
    git(repo, "push", "-q", "origin", "main");
    git(repo, "fetch", "-q", "origin");
    const main = git(repo, "rev-parse", "origin/main");
    let rebaseStops = false;
    try {
      git(repo, "checkout", "-q", "--detach", oldHead);
      git(repo, "rebase", main);
    } catch {
      rebaseStops = true;
      git(repo, "rebase", "--abort");
    }
    assert.equal(rebaseStops, true, "the plain rebase really stops on the lessons conflict");
    const gate = await createDurableHumanGate({
      roadmap_item: "carry-lessons", stage_id: "stage_l", task_id: "rt_l", run_id: "run_l", scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD", pr_number: 9031, branch: "pr-branch",
      bound_head: oldHead, bound_diff_sha256: recomputeCompleteDiffSha256({ repoDir: repo, baseCommit: oldBase, remoteHead: oldHead }), bound_base_ref: "main", bound_base_sha: oldBase,
      bound_patch_id: stablePatchId(repo, oldBase, oldHead), supervisor_review_id: "sup_l", supervisor_verdict: "APPROVE", channelBinding,
    });
    await attachDiscordMessageId(gate.gate_id, "1557000000000009031");
    await applyDiscordDecision(gate.gate_id, "APPROVE", "michael");
    const approved = (await loadHumanGate(gate.gate_id))!;
    const result = await rebasePrBranchAndCarry({ repoDir: repo, gate: approved, originMainSha: main });
    assert.notDeepEqual(result, { kind: "REGATE", reason: "REBASE_CONFLICT", old_gate_id: gate.gate_id }, "not the dead end");
    assert.equal(result.kind === "REGATE" ? result.reason : result.kind, result.kind === "CARRIED" ? "CARRIED" : "PATCH_ID_CHANGED", JSON.stringify(result));
  } finally {
    for (const k of keys) before[k] === undefined ? delete process.env[k] : (process.env[k] = before[k]);
    fs.rmSync(root, { recursive: true, force: true });
  }
});
