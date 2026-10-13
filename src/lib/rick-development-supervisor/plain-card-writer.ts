/**
 * The Supervisor already reviews every pull request. After it approves one, it also writes the card
 * Michael reads: plain words, a risk colour, what changes, what could go wrong, how to undo it.
 * A card with developer jargon is rejected; the writer gets one chance to rewrite it. After that the
 * gate is not published (Michael is never asked to approve something he cannot understand).
 */
import { openaiChatCompletion, openaiSecretStatus, resolveOpenAIReviewModel } from "../rick-dev-review/openai-client";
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
  "Never lower the risk below floorRisk. If unsure between two colours, pick the higher one. Be honest: do not reassure when there is real risk.",
  "Return JSON only with exactly these keys.",
].join(" ");

export type PlainCardInput = {
  stageId: string;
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
  | { ok: false; problems: string[]; attempts: number };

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
      // For your understanding only. Do NOT repeat names or paths from here.
      touchedAreas: input.changedFiles.slice(0, 40),
      diffExcerpt: input.exactDiff.slice(0, 10_000),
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
    const checked = validatePlainCard(parsed, { floor: input.floor.risk, floorReasons: input.floor.reasons, writtenBy: "supervisor", model: res.model || model, shipsSwitchedOff });
    if (checked.ok) return { ok: true, card: checked.card, attempts: attempt };
    previous = { json: res.content.slice(0, 3000), problems: checked.problems };
    if (attempt === 2) return { ok: false, problems: checked.problems, attempts: attempt };
  }
  return { ok: false, problems: ["no card was written"], attempts: 2 };
}

/** Convenience: floor from the files a diff touches. */
export function floorForDiff(files: string[], diff?: string): { risk: RiskColor; reasons: string[] } {
  return classifyRiskFloor(files, diff);
}
