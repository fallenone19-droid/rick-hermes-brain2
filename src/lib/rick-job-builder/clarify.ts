/**
 * Ask first (Michael, 2026-12-19: "Rick should always ask questions first so that we know exactly what we are trying to build").
 * A NEW project request from chat does not start a build. The model reads the request and writes 3 to 5 short questions about
 * what the request leaves open (who uses it, the must-have features, the look, where it runs, what data it keeps); Rick posts them
 * in the chat, and the user's next message is the answer. Then the build starts with the request, the questions and the answers
 * together. "just build it" (or "no questions") builds with sensible choices, which the build lists as assumptions.
 *
 * Fails open on purpose: if the model cannot be reached, Rick builds as before rather than leaving a request stuck.
 */
import type { Ask } from "./pipeline";

export const CLARIFY_MAX_QUESTIONS = 7;
export const CLARIFY_MIN_QUESTIONS = 3;

const CLARIFY_SYSTEM =
  "You are Rick's intake step. A person asked a coding agent to build something. Before anything is built, write the questions that need answering so the result is exactly what they want. " +
  'Answer with ONE JSON object and nothing else: {"questions":["...","..."]}\n' +
  `Write ${CLARIFY_MIN_QUESTIONS} to ${CLARIFY_MAX_QUESTIONS} questions. Rules: ` +
  "plain words a non-programmer can answer in one line; never ask what the request already says; never ask about code, frameworks or libraries; each question stands alone and ends with a question mark; " +
  "where a sensible default exists, offer it in the question (for example: \"Should it save the list on the phone so it is still there tomorrow? I would say yes.\"); put the most important question first.\n" +
  "If the thing has screens (an app, a website, a game, a tool a person looks at), ask 6 or 7 questions and ALWAYS cover these three first, each with concrete choices the person can pick from:\n" +
  "  FEATURES: name the 4 to 6 features you would include for this request and ask what to add or take out (for example: \"I would include habits, daily check-offs, streaks, reminders and a history chart. Anything to add or remove?\").\n" +
  "  LOOK: ask the style and colors with 3 options (for example: \"What look: clean and light, dark and sleek, or colorful and playful? Any favorite color?\").\n" +
  "  LAYOUT: ask how it is organized with 2 or 3 options (for example: \"Bottom tabs for Today, History and Settings, or one main list with an add button, or a dashboard first?\").\n" +
  "Then use the remaining questions for who uses it, what it must remember, and anything it must not do. A small tool with no screens (a script, a calculation) needs only 3 to 5 questions about what it does.";

/** What the person can say instead of answering. Matched loosely: this is a courtesy, not a command parser. */
const JUST_BUILD = /\b(just\s+build(\s+it)?|no\s+questions|don'?t\s+ask|do\s+not\s+ask|skip\s+(the\s+)?questions|you\s+decide|your\s+call|surprise\s+me|whatever\s+you\s+think|up\s+to\s+you)\b/i;

/** True when the request itself already says not to ask ("rick build me an app, no questions"). */
export function skipsClarify(request: string): boolean {
  return JUST_BUILD.test(request);
}

/** True when the reply to the questions is "just build it" in some form, with no real answers in it. */
export function isJustBuild(answer: string): boolean {
  const t = answer.trim();
  return t.length <= 60 && JUST_BUILD.test(t);
}

export type ClarifyResult = { questions: string[] };

/** Pull 3 to 5 clean questions out of the model's text; anything else (prose, bad JSON, no questions) gives []. */
export function parseQuestions(text: string): string[] {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return [];
  let j: unknown;
  try {
    j = JSON.parse(m[0]);
  } catch {
    return [];
  }
  const raw = (j as { questions?: unknown })?.questions;
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const q of raw) {
    if (typeof q !== "string") continue;
    const t = q.replace(/\s+/g, " ").trim().replace(/^\d+[.)]\s*/, "").slice(0, 300);
    if (t.length < 8) continue;
    // A question mark is added only when the text has none: "Dark mode? I would say yes." must not become "...yes.?".
    const withMark = t.includes("?") ? t : `${t}?`;
    if (seen.has(withMark.toLowerCase())) continue;
    seen.add(withMark.toLowerCase());
    out.push(withMark);
    if (out.length === CLARIFY_MAX_QUESTIONS) break;
  }
  // One question is not an intake; fewer than the minimum means the model did not follow the brief, so build instead of asking badly.
  return out.length >= 2 ? out : [];
}

export async function askClarifyingQuestions(request: string, ask: Ask): Promise<ClarifyResult> {
  try {
    const text = await ask(CLARIFY_SYSTEM, `The request:\n${request.trim().slice(0, 4000)}`, "clarify");
    return { questions: parseQuestions(text) };
  } catch {
    return { questions: [] };
  }
}

/**
 * Only what the PERSON said: the original request plus their answer, never Rick's own questions (which name features such as
 * charts or reminders whether or not the person wants them). Used to decide which ready-made parts a build gets.
 * Text that is not a combined request is returned unchanged.
 */
export function personsWords(combined: string): string {
  const q = combined.indexOf("\n\nQuestions Rick asked");
  if (q < 0) return combined;
  const a = combined.indexOf("\n\nAnswer:\n", q);
  const request = combined.slice(0, q);
  if (a >= 0) return `${request}\n${combined.slice(a + "\n\nAnswer:\n".length)}`;
  // "just build it": nothing the person wanted or refused beyond the request
  return request;
}

/** The message Rick posts in the chat. Numbered so the answer can be "1 yes, 2 no, 3 blue". */
export function renderQuestions(questions: string[]): string {
  const list = questions.map((q, i) => `${i + 1}. ${q}`).join("\n");
  return `Before I build it, a few questions so I get it right:\n\n${list}\n\nAnswer in one message (short is fine, like "1 yes, 2 no"). Or say "just build it" and I will pick sensible choices and list them for you.`;
}

/** The note body stored on the job: the questions only, no chat wording, so they can be read back exactly. */
export function questionsToNote(questions: string[]): string {
  return questions.map((q, i) => `${i + 1}. ${q}`).join("\n");
}

export function questionsFromNote(note: string): string[] {
  return note
    .split("\n")
    .map((l) => l.replace(/^\d+\.\s*/, "").trim())
    .filter(Boolean);
}

/** The instruction the build gets once the person has answered: the request, the questions and the answers, all kept. */
export function combineRequestAndAnswers(request: string, questions: string[], answer: string): string {
  if (isJustBuild(answer)) {
    return `${request.trim()}\n\nThe person said to build it without further questions. Choose sensible defaults for anything left open and state each as an assumption.`;
  }
  const qa = questions.map((q, i) => `${i + 1}. ${q}`).join("\n");
  return `${request.trim()}\n\nQuestions Rick asked, and the person's answer (answers may refer to questions by number; follow the answers exactly, and for any question they did not answer choose a sensible default and state it as an assumption):\n${qa}\n\nAnswer:\n${answer.trim()}`;
}
