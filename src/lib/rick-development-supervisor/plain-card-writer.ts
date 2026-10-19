/**
 * The Supervisor already reviews every pull request. After it approves one, it also writes the card
 * Michael reads: plain words, a risk colour, what changes, what could go wrong, how to undo it.
 * A card with developer jargon is rejected; the writer gets one chance to rewrite it. After that the
 * gate is not published (Michael is never asked to approve something he cannot understand).
 */
import { openaiChatCompletion, openaiSecretStatus, resolveOpenAIReviewModel } from "../rick-dev-review/openai-client";
import { findChangedFilesNotNamedInDescription, inScopeByFilesTable, withoutFilesTable } from "./files-in-pr";
import { parseChangedFilesFromDiff } from "../rick-discord-human-gate/plain-card";
import { claimProblems, findUnbackedClaims } from "./card-claims";
import {
  classifyRiskFloor,
  detectShipsSwitchedOff,
  fixturePlainCard,
  JARGON_REPLACEMENTS,
  JARGON_WORDS,
  validatePlainCard,
  type PlainCard,
  type RiskColor,
} from "../rick-discord-human-gate/plain-card";

/**
 * Only the lines this change ADDS or REMOVES, grouped by file. Unchanged context lines are left out on purpose:
 * they mention things the change does not touch (PR 564's card claimed a stop-switch change because an unchanged
 * import line named it). A line not shown here is unchanged.
 */
export function changedLinesOnly(diff: string): string {
  const out: string[] = [];
  for (const line of diff.split("\n")) {
    const header = /^diff --git a\/.+? b\/(.+)$/.exec(line);
    if (header) out.push(`FILE ${header[1]!.trim()}`);
    else if (/^(\+\+\+|---) /.test(line)) continue;
    else if (line.startsWith("+") || line.startsWith("-")) out.push(line);
  }
  return out.join("\n");
}

const NAME_STOP = new Set(["index", "test", "tests", "spec", "main", "util", "utils", "lib", "src", "scripts", "script", "control", "center", "rick", "type", "types", "page", "data", "core"]);
const nameTokens = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 4 && !NAME_STOP.has(t));

/**
 * A deterministic backstop for the model's scope check: NEW files that share no word with the task (roadmap item,
 * goal, description) or with any other file in the change. PR 566 carried a parked 309-line "local agent adapter"
 * in a change about the worker ramp; nothing in the task or the other files named it.
 */
export function findUnrelatedNewFiles(diff: string, scope: { roadmapItem: string; goal: string; description: string }): string[] {
  const added: string[] = [];
  const all: string[] = [];
  const blocks = diff.split(/^diff --git /m).slice(1);
  for (const block of blocks) {
    const file = (/ b\/(.+)$/.exec(block.split("\n")[0] || "") || [])[1]?.trim() || "";
    if (!file) continue;
    all.push(file);
    if (/^new file mode/m.test(block)) added.push(file);
  }
  if (!added.length) return [];
  // The files table is evidence for the folder rule below, not task words: its file names must not vouch for themselves.
  const taskWords = new Set(nameTokens(`${scope.roadmapItem} ${scope.goal} ${withoutFilesTable(scope.description)}`));
  const flagged: string[] = [];
  for (const file of added) {
    // Only the file's own name counts: the folder it sits in is shared with its neighbours and proves nothing.
    const base = (f: string) => f.split("/").pop()!.replace(/\.[a-z]+$/i, "");
    const mine = nameTokens(base(file));
    const siblings = new Set(nameTokens(all.filter((f) => f !== file).map(base).join(" ")));
    const related =
      mine.length === 0 ||
      mine.some((t) => taskWords.has(t) || siblings.has(t)) ||
      // Listed in the description's "Files in this PR" table and under a folder named after the task (PRs 584, 591, 592).
      inScopeByFilesTable(file, scope.description, `${scope.roadmapItem} ${scope.goal}`);
    if (!related) flagged.push(file);
  }
  return flagged;
}

/** The card writer's answer to "is anything in these changes unrelated to the task?" -> plain text, or null for none. */
export function unrelatedFromAnswer(value: unknown): string | null {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (!text || /^(none|null|no|n\/a|nothing|-)\.?$/i.test(text)) return null;
  return text.slice(0, 300);
}

export const PLAIN_CARD_SYSTEM = [
  "You write the approval card for Michael, the owner of a small online business. He has NO programming background and decides whether to approve a change that Rick (his automation) built.",
  "Write in everyday words, as if explaining to a smart friend who has never seen code. Short sentences.",
  "NEVER use: file names, folder paths, function or variable names, or words like API, endpoint, JSON, script, commit, branch, merge, pull request, PR, diff, test suite, refactor, config, dependency, module, function, hash, regex, git. Talk about what Rick or the phone app DOES and what Michael SEES.",
  "Fields (all plain text):",
  "- whatItDoes: 1-2 sentences. What this change does, e.g. \"Fixes Rick's phone alerts so you actually get notified.\"",
  "- whyItMatters: why this matters to Michael.",
  "- risk: GREEN, AMBER or RED. GREEN = internal or cosmetic; cannot touch money, anything public, or accounts. AMBER = changes how Rick himself runs (his loop or core). RED = money, publishing or listing something, accounts or keys, or anything the public sees.",
  "- riskReason: one sentence on why you chose that colour.",
  "- whatChanges: what is different for Michael after he taps Approve.",
  "- whatCouldGoWrong: the realistic downside, and how he would notice.",
  "- howToUndo: how to undo it.",
  "- businessEffect: REQUIRED when risk is RED: the exact business effect, e.g. \"Lists 3 coloring books on Amazon under your account at $6.99 each.\" Otherwise null.",
  `These words are REJECTED automatically, anywhere in the card: ${JARGON_WORDS.join(", ")}. Also rejected: file names, folder paths, and code names with underscores or capital letters inside.`,
  `Use everyday replacements instead, for example: ${JARGON_REPLACEMENTS.map(([a, b]) => `${a} -> ${b}`).join("; ")}.`,
  "If shipsSwitchedOff is true, the change ships switched OFF: whatChanges or whatItDoes MUST say plainly that it ships switched off and nothing changes until Michael turns it on. Never promise something Michael will \"see\" or \"get\" unless the change is on right away. Use changeDescription (the author's own description) to judge what is on or off.",
  "Before you choose RED, check what the + and - lines actually DO. Changing the wording, labels, layout or colours of pages, or internal behaviour, is GREEN (AMBER if it changes how Rick himself runs), even when those pages display accounts, settings or money: a page merely SHOWING something is not a change to it. Choose RED only when the change itself can spend money, publish or list something, send something to customers, change an account, login or key, or alter what the public sees; then businessEffect must say exactly which.",
  "Never state whether something is on or off unless the + lines prove it. A line like `!== \"0\"` or \"enabled by default\" means the feature is ON; a starting value such as `let enabled = false` is not a switch.",
  "Never lower the risk below floorRisk. If unsure between two colours, pick the higher one. Be honest: do not reassure when there is real risk.",
  "You are shown ONLY the lines the change adds (+) or removes (-), under a FILE heading. Lines that are not shown are unchanged and must NOT be described. Describe only what the + and - lines do. A file name or a topic that appears only in unchanged code is not part of this change.",
  "- unrelatedToTask: compare the + and - lines with taskScope (the roadmap item and the author's description). If ANY changed line does something unrelated to that task (for example a new helper, a new kind of worker, or key handling in a change about something else), say what it is in one plain sentence. Otherwise null. Be strict: the author's description is not proof that an extra file belongs. But a feature's own new files (its README, its code and tests) listed in the description's \"Files in this PR\" table and sitting in a folder named after the task ARE the task; only flag something that does a different job.",
  "Return JSON only with exactly these keys (the fields above, plus unrelatedToTask).",
].join(" ");

export type PlainCardInput = {
  stageId: string;
  /** The roadmap item this change is supposed to be about. Falls back to stageId. */
  roadmapItem?: string;
  goal: string;
  supervisorSummary: string;
  changedFiles: string[];
  exactDiff: string;
  /** The change's own description (title and body). Says what ships on or off, which the diff alone can hide. */
  prDescription?: string;
  floor: { risk: RiskColor; reasons: string[] };
};

export type PlainCardChat = (args: {
  messages: Array<{ role: "system" | "user"; content: string }>;
  model: string;
  temperature: number;
  timeoutMs: number;
}) => Promise<{ ok: boolean; status: string; content?: string | null; model?: string; error?: string }>;

export type WrittenCard =
  | { ok: true; card: PlainCard; attempts: number }
  | { ok: false; problems: string[]; attempts: number; /** Set when the changes contain something unrelated to the task. */ outOfScope?: string };

export const OUT_OF_SCOPE_SENTENCE = "This PR contains something unrelated to its task";

export const UNLISTED_FILES_SENTENCE = "This PR changes files its description does not name";

function userPayload(input: PlainCardInput, shipsSwitchedOff: boolean, previous?: { json: string; problems: string[] }) {
  return JSON.stringify(
    {
      task: previous
        ? "Your previous card was rejected. Rewrite it fixing every problem listed. Keep the facts."
        : "Write the approval card for this change.",
      floorRisk: input.floor.risk,
      floorReasons: input.floor.reasons,
      changeGoal: input.goal.slice(0, 600),
      reviewerSummary: input.supervisorSummary.slice(0, 600),
      changeDescription: (input.prDescription || "").slice(0, 3000),
      shipsSwitchedOff,
      taskScope: { roadmapItem: input.roadmapItem || input.stageId, goal: input.goal.slice(0, 300), description: (input.prDescription || "").slice(0, 1500) },
      // For your understanding only. Do NOT repeat names or paths from here.
      touchedAreas: input.changedFiles.slice(0, 40),
      // Added (+) and removed (-) lines only. Unchanged lines are never shown.
      changedLines: changedLinesOnly(input.exactDiff).slice(0, 10_000),
      ...(previous ? { previousCard: previous.json, problems: previous.problems } : {}),
    },
    null,
    2,
  );
}

export async function writePlainCard(
  input: PlainCardInput,
  opts?: { fixture?: boolean; chat?: PlainCardChat },
): Promise<WrittenCard> {
  if (opts?.fixture) {
    return { ok: true, card: fixturePlainCard(input.floor), attempts: 0 };
  }
  const chat: PlainCardChat =
    opts?.chat ??
    (async (args) => {
      const res = await openaiChatCompletion(args as never);
      return res as never;
    });
  if (!opts?.chat && openaiSecretStatus() === "ABSENT") {
    return { ok: false, problems: ["the Supervisor is unavailable (no key), so no card could be written"], attempts: 0 };
  }
  const scope = { roadmapItem: input.roadmapItem || input.stageId, goal: input.goal, description: input.prDescription || "" };
  const changed =
    input.changedFiles.length > 0 ? input.changedFiles : parseChangedFilesFromDiff(input.exactDiff);
  const unlisted = findChangedFilesNotNamedInDescription(changed, input.prDescription || "");
  if (unlisted.length) {
    const what = `file${unlisted.length > 1 ? "s" : ""} not named in the description's Files table (${unlisted.slice(0, 3).join(", ")}${unlisted.length > 3 ? ", ..." : ""})`;
    return { ok: false, problems: [`${UNLISTED_FILES_SENTENCE}: ${what}`], attempts: 0, outOfScope: what };
  }
  const strays = findUnrelatedNewFiles(input.exactDiff, scope);
  if (strays.length) {
    const what = `new file${strays.length > 1 ? "s" : ""} that nothing in the task or the other changes mentions (${strays.slice(0, 3).join(", ")})`;
    return { ok: false, problems: [`${OUT_OF_SCOPE_SENTENCE}: ${what}`], attempts: 0, outOfScope: what };
  }
  const model = resolveOpenAIReviewModel();
  const shipsSwitchedOff = detectShipsSwitchedOff(input.exactDiff, input.prDescription);
  let previous: { json: string; problems: string[] } | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await chat({
      messages: [
        { role: "system", content: PLAIN_CARD_SYSTEM },
        { role: "user", content: userPayload(input, shipsSwitchedOff, previous) },
      ],
      model,
      temperature: attempt === 1 ? 0.2 : 0.4,
      timeoutMs: 45_000,
    });
    if (!res.ok || !res.content) {
      return { ok: false, problems: [`the Supervisor could not write the card (${res.status}${res.error ? `: ${String(res.error).slice(0, 80)}` : ""})`], attempts: attempt };
    }
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(res.content);
    } catch {
      parsed = null;
    }
    const unrelated = unrelatedFromAnswer((parsed as Record<string, unknown> | null)?.unrelatedToTask ?? (parsed as Record<string, unknown> | null)?.unrelated_to_task);
    if (unrelated) {
      return { ok: false, problems: [`${OUT_OF_SCOPE_SENTENCE}: ${unrelated}`], attempts: attempt, outOfScope: unrelated };
    }
    const checked = validatePlainCard(parsed, { floor: input.floor.risk, floorReasons: input.floor.reasons, writtenBy: "supervisor", model: res.model || model, shipsSwitchedOff });
    // L-025: a claim about the stop switch, the spending cap or the secret scan must be backed by a line the change adds or removes.
    const unbacked = checked.ok ? findUnbackedClaims(checked.card as never, input.exactDiff, { ignoreText: input.floor.reasons }) : [];
    if (checked.ok && !unbacked.length) return { ok: true, card: checked.card, attempts: attempt };
    const problems = checked.ok ? claimProblems(unbacked) : checked.problems;
    previous = { json: res.content.slice(0, 3000), problems };
    if (attempt === 2) return { ok: false, problems, attempts: attempt };
  }
  return { ok: false, problems: ["no card was written"], attempts: 2 };
}

/** Convenience: floor from the files a diff touches. */
export function floorForDiff(files: string[], diff?: string): { risk: RiskColor; reasons: string[] } {
  return classifyRiskFloor(files, diff);
}
