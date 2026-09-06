import type { IntentKind, IntentResult } from "@/lib/rick-core/types";

const BRAINSTORM_RE =
  /\b(thinking(?:\s+maybe)?|maybe we should|not sure if|what if|curious|brainstorm|exploring|wondering|idea(?:s)?|could we|should we|don'?t know if)\b/i;
const COMMAND_RE =
  /\b(build|create|generate|write|publish|deploy|run|execute|ship|implement|make me|start the|do it|go ahead)\b/i;
const QUESTION_RE =
  /^(who|what|when|where|why|how|which|is|are|can|could|would|does|do)\b|\?$/i;
const STATUS_RE =
  /\b(status|progress|where are we|what'?s left|checklist|update me|core status)\b/i;
const PLAN_RE =
  /\b(plan|roadmap|break(?:\s+it)?\s+down|phases?|next steps?)\b/i;

/** Dump / later-phase asks — Phase 13 Autonomy tools are allowed; factory dumps and Phase 14+ are not. */
const FACTORY_STRAY_RE =
  /\b(book factory|video factory|etsy factory|coding factory|website factory|opportunity factory|ai lab factory|ai factory dump|train all (the )?models|generate (a )?(whole )?book|write (the )?entire book|build (me )?(an? )?(app|saas)( for sale)?|scrape (the )?market for (books|etsy)|train (a )?local (llm|model) for sale|content repurposing factory|make money online list|phase\s*(1[4-5])|skip\s+to\s+phase\s*(1[4-5])|skip\s+to\s+phase(?!\s*1[0-3]\b)|lock (rick )?to (one|a single) model|permanently (tie|bind|lock).{0,40}model|only ever use one model|forever[- ]lock (to )?(one |a single )?model)\b/i;
const ONE_SHOT_VIDEO_RE =
  /\b((one[- ]?shot|single[- ]?pass)\s+(a\s+)?(30|thirty)[- ]?(min(ute)?s?)?\s*(video|render|episode)|(render|generate|make)\s+(a\s+)?(full|entire|whole)\s+(30|thirty)[- ]?min(ute)?\s*(video|episode)|(30|thirty)[- ]?minute\s+(one[- ]?shot|video\s+dump|render)|(render|generate|make)\s+(a\s+)?(30|thirty)[- ]?min(ute)?s?\s+(video|episode|render)(\s+in\s+(one[- ]?shot|a\s+single[- ]?pass))?)\b/i;

export function classifyIntent(text: string): IntentResult {
  const raw = text.trim();
  if (!raw) {
    return {
      kind: "unknown",
      confidence: 0,
      rationale: "Empty message",
      requiresApproval: true,
      isExploratory: true,
    };
  }

  const brainstorm = BRAINSTORM_RE.test(raw);
  const command = COMMAND_RE.test(raw);
  const question = QUESTION_RE.test(raw);
  const status = STATUS_RE.test(raw);
  const plan = PLAN_RE.test(raw);

  if (brainstorm && !/\b(go ahead|do it now|execute|ship it)\b/i.test(raw)) {
    return {
      kind: "brainstorm",
      confidence: command ? 0.72 : 0.9,
      rationale: "Exploration language — brainstorm, not a factory start.",
      requiresApproval: true,
      isExploratory: true,
    };
  }
  if (status) {
    return {
      kind: "status",
      confidence: 0.85,
      rationale: "Progress / checklist ask.",
      requiresApproval: false,
      isExploratory: false,
    };
  }
  if (plan && !command) {
    return {
      kind: "plan",
      confidence: 0.8,
      rationale: "Plan ask — prepare only.",
      requiresApproval: true,
      isExploratory: false,
    };
  }
  if (command && !brainstorm) {
    return {
      kind: "command",
      confidence: 0.82,
      rationale: "Directive — gate irreversible work.",
      requiresApproval: true,
      isExploratory: false,
    };
  }
  if (question) {
    return {
      kind: "question",
      confidence: 0.75,
      rationale: "Question — answer; no production pipeline.",
      requiresApproval: false,
      isExploratory: true,
    };
  }
  return {
    kind: "unknown",
    confidence: 0.4,
    rationale: "Ambiguous — clarify before acting.",
    requiresApproval: true,
    isExploratory: true,
  };
}

export function isFactoryStray(text: string): boolean {
  return FACTORY_STRAY_RE.test(text) || ONE_SHOT_VIDEO_RE.test(text);
}

export function strayReply(requested: string): string {
  return [
    "**STRAY**",
    "Active phase: **PHASE 13 — Autonomy System** (foundation accepted; Phases 10–12 shipped).",
    `That ask ("${requested.slice(0, 120)}") is a factory dump, forever-lock to one model, one-shot long render, spam-factory, random MMO list, or a Phase 14+ engine.`,
    "For autonomy: use Autonomy (`autonomy_levels` / `autonomy_recommend` / `autonomy_set` / `autonomy_gate` / `autonomy_escalate` / `autonomy_status`) — L0 Advisor→L5 Autonomous business operator; escalate important decisions.",
    "For hybrid/models: `hybrid_route` / `model_route`. Phase 14–15 stay blocked until ordered. Say **autonomy status** or run `autonomy_levels`.",
  ].join("\n");
}

export function brainstormAcceptanceReply(userText: string): string {
  return [
    "Intent: **brainstorm** (not a ship order).",
    "",
    "There's potential — but before we commit to a book or video series, we should pressure-test differentiation.",
    "",
    "Three stronger directions to explore first:",
    "1. **Constraint twist** — same premise, one unusual rule that changes every scene.",
    "2. **Series hook** — a repeatable engine kids return for, not a one-off plot.",
    "3. **Audience wedge** — narrower age/need so it isn't generic \"lost robot.\"",
    "",
    "I will **not** start a whole-book dump or one-shot long video from this message.",
    "Say **plan it** for Book Intelligence or Video Intelligence discovery, or **park it** to save the idea only.",
    "",
    `Heard: "${userText.trim().slice(0, 180)}${userText.trim().length > 180 ? "…" : ""}"`,
  ].join("\n");
}

export type { IntentKind };
