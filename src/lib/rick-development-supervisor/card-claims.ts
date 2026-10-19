/**
 * L-025 (56 repeats): "Card claimed a change to the stop switch that was not there". A note did not stop it, so this is a CHECK in code:
 * a card that makes a claim about a safety feature must be backed by at least one line the change actually ADDS or REMOVES.
 * Unchanged context lines and file names are never evidence (PR 564's card claimed a stop-switch change because an unchanged import named it).
 * A claim with no changed line behind it makes the card invalid: the writer rewrites it once, and if it still claims it, no gate is published.
 */
import { changedLinesOnly } from "./plain-card-writer";

export type SafetyFamily = { id: string; label: string; claim: RegExp; backing: RegExp };

export const SAFETY_FAMILIES: SafetyFamily[] = [
  {
    id: "stop-switch",
    label: "the stop switch (kill switch, pause or resume)",
    claim: /\b(stop|kill|emergency|off)[ -]?switch\b|\bemergency stop\b|\bstop button\b|\bpaus(e|es|ed|ing)\b|\bresum(e|es|ed|ing)\b|\bhalts?\b|\bstops? (rick|all work|everything|every (worker|job|launch)|the (loop|workers?|jobs?|launches))\b|\b(shuts?|turns?) (rick|it|everything) (down|off)\b/i,
    // Names that exist in the code, not the plain words "paused" or "stopped" (those appear in unrelated lines).
    backing: /kill[-_ ]?switch|stop[-_ ]?switch|off[-_ ]?switch|emergency[-_ ]?stop|RICK_PAUSE|RICK_STOPPED|rick-stopped|rickStopped|isPaused|pauseRick|resumeRick|stopRows?|stop-rows/i,
  },
  {
    id: "spend-limit",
    label: "the spending cap or limit",
    claim: /\bspend(ing)?[ -](cap|limit)\b|\b(monthly|weekly|daily) (cap|budget|limit)\b|\bbudget (cap|limit)\b|\bspending (stop|guard)\b|\bcost (cap|limit)\b|\bstops? (spending|at 100)\b/i,
    backing: /spend[-_ ]?(cap|limit)|spendCap|budget[-_ ]?(cap|limit)|SPEND_|RICK_CURSOR_SPEND|BUCKET_AT_STOP|spend_cap_usd|capReached/i,
  },
  {
    id: "secret-scan",
    label: "the secret scan",
    claim: /\bsecret[ -](scan|check|scanner|scanning)\b|\bscans? (for|the code for|diffs? for) (secrets|keys|passwords|tokens)\b|\bkey (leak|scan)\b|\bleak(ed|ing)? (of )?(keys|secrets)\b/i,
    backing: /secret[-_ ]?scan|scan(UnifiedDiff)?ForSecrets|scrubText|SECRET_(PATTERN|RE)/i,
  },
  {
    id: "approval",
    label: "the approval step",
    claim: /\bapproval (check|gate|step|rule|requirement)\b|\b(requires?|needs?|waits? for) (michael'?s )?approval\b|\bbefore (rick|it|anything) (can|may) (spend|launch|merge|land|publish|send)\b|\bonly (an )?approved\b/i,
    backing: /\bAPPROVED\b|approved_by|approvedBy|isApproved|requireApproval|approvalGate|approval[-_ ]?(check|gate|required)/i,
  },
  {
    id: "safeguard",
    label: "a safety guard or safeguard",
    claim: /\b(safeguards?|guardrails?|safety (check|rule|guard|net))\b/i,
    backing: /safeguard|guardrail|safety[-_ ]?(check|rule|guard)|REFUSE_|refuse|forbid|deny|blocked?\b/i,
  },
];

/** The card as the writer returns it (snake_case, as stored on the gate) or as the model wrote it (camelCase). */
export type CardTextFields = Record<string, unknown>;

/** Negation that applies to the CLAIM itself: it must sit in the same clause, in front of the matched words (or right after them: "the stop switch is unchanged"). "never" alone is not negation: "now halts all work so Rick never keeps working" claims a change. */
const NEGATION = /\b(does not|doesn'?t|do not|don'?t|did not|didn'?t|no change to|no changes to|not (touch|change|alter|affect|modify)|never (touch|change|alter|affect|modify)|without (touching|changing)|leaves?\b[^,;]{0,30}\b(alone|untouched|as it is))\b|\b(is|are|stays?|remains?) (the same|unchanged|untouched)\b|\bunchanged\b/i;

/** An instruction about an EXISTING feature ("Use the kill switch to pause Rick"). Only in the undo and downside fields, and never when it says "new". */
const INSTRUCTION = /^(if [^,]{0,60}, )?(press|use|click|tap|flip|hit|ask|run|pause|stop|resume|switch)\b|\byou can (press|use|click|tap|flip|hit|pause|stop|resume)\b/i;
const INSTRUCTION_FIELDS = /undo|could_?go_?wrong|downside/i;

const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
/** Clauses split at commas, semicolons, dashes and joining words, so a disclaimer in one clause cannot cover a claim in another. */
const clauses = (sentence: string): string[] => sentence.split(/[,;:—–]| - |\b(?:so|and|but|while|because|which|then|except|apart from|other than|besides)\b/i).map((x) => x.trim()).filter(Boolean);

/** Every text value on the card with the name of its field (any field, camel or snake case, nested lists too): a claim in business_effect or the downside counts as much as one in what_it_does. */
function cardStrings(value: unknown, field = "", depth = 0): Array<{ field: string; text: string }> {
  if (typeof value === "string") return [{ field, text: value }];
  if (depth > 3 || !value || typeof value !== "object") return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => cardStrings(v, field || k, depth + 1));
}

function claimIn(sentence: string, family: SafetyFamily, instructionField = false): string | null {
  for (const c of clauses(sentence)) {
    const m = family.claim.exec(c);
    if (!m) continue;
    if (NEGATION.test(c)) continue;
    // An instruction about an existing feature is exempt only in the undo and downside fields, only for ITS OWN clause, and never when it says "new".
    if (instructionField && INSTRUCTION.test(c) && !/\bnew\b/i.test(c)) continue;
    return m[0];
  }
  return null;
}

/** The safety claims in a card that no added or removed line backs. Pure. Empty = every claim is true of the changes (or there are none). */
export function findUnbackedClaims(card: CardTextFields, diff: string): Array<{ family: string; label: string; said: string }> {
  const changed = changedLinesOnly(diff).split("\n").filter((l) => !l.startsWith("FILE ")).join("\n");
  const out: Array<{ family: string; label: string; said: string }> = [];
  const parts = cardStrings(card).flatMap((p) => sentences(p.text).map((text) => ({ field: p.field, text })));
  const claims = parts;
  for (const f of SAFETY_FAMILIES) {
    if (f.backing.test(changed)) continue;
    for (const p of claims) {
      const said = claimIn(p.text, f, INSTRUCTION_FIELDS.test(p.field));
      if (said) { out.push({ family: f.id, label: f.label, said }); break; }
    }
  }
  return out;
}

/** The sentence the card writer is told when it must rewrite the card. */
export function claimProblems(unbacked: ReadonlyArray<{ label: string; said: string }>): string[] {
  return unbacked.map((u) => `The card talks about ${u.label} ("${u.said}") but no line this change adds or removes touches it. Describe only what the + and - lines do, and remove that claim.`);
}
