/** What the agent is told. The rules are repeated in code (the pre-check and the runner refuse what the text only asks). */
import { LOOP_FILE_PREFIXES } from "../rick-loop-doctor/decide";
import { LOCAL_LANE_EXTRA_FORBIDDEN, LOCAL_LANE_MAX_ADDED_LINES } from "../rick-precheck/checks";

export function forbiddenForAgent(): string[] {
  return [...LOOP_FILE_PREFIXES, ...LOCAL_LANE_EXTRA_FORBIDDEN];
}

export function buildAgentTask(o: { title: string; roadmapItem: string; maxAddedLines?: number }): string {
  return [
    `You are a careful engineer working on a copy of Rick's repository in the current folder. Task (${o.roadmapItem}):`,
    "",
    o.title,
    "",
    "Rules (the tooling checks them and refuses the whole job if you break one):",
    "- Work test-first. Write or change a test that fails without your change, run it (`npx tsx --test path/to/file.test.ts`) and see it fail, make the change, run it again and see it pass.",
    `- Change only the files the task needs, at most ${o.maxAddedLines ?? LOCAL_LANE_MAX_ADDED_LINES} added lines in total. Do NOT edit these files or folders: ${forbiddenForAgent().join(", ")}.`,
    "- Do not use git push, git commit or the network. You have no keys and need none.",
    "- One small command per step. Write a file in a step of its own (`cat > path <<'EOF' ... EOF`), edit a file in a step of its own (for example with sed or python3), run the tests in a step of their own, and never chain a long list of commands. Do not write helper scripts.",
    "- Look at the result of every step before the next one. Do not say something works unless you ran it and saw it work.",
    "- Your own notes are not used. The pull request text is built from the real difference, and the tests decide.",
    "- When the tests pass, finish with exactly one command: echo COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT",
  ].join("\n");
}

/** The next round: only the pre-check's failures, said plainly. */
export function buildFixTask(o: { title: string; failures: string[] }): string {
  return [
    `Your earlier work on this task needs fixing: ${o.title}`,
    "",
    "The pre-check found these problems. Fix exactly these, keep everything else, and run the tests again:",
    ...o.failures.map((f) => `- ${f}`),
    "",
    "One small command per step. When the tests pass, finish with exactly one command: echo COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT",
  ].join("\n");
}
