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
    claim: /\b(stop|kill|emergency|off)[ -]?switch\b|\bemergency stop\b|\bstop button\b|\bpaus(e|es|ed|ing)\b|\bresum(e|es|ed|ing)\b|\bhalts?\b|\bstops? (rick|all work|everything|the (loop|workers?|jobs?|launches))\b|\b(shuts?|turns?) (rick|it|everything) (down|off)\b/i,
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
];

/** The card as the writer returns it (snake_case, as stored on the gate) or as the model wrote it (camelCase). */
export type CardTextFields = Record<string, unknown>;

/** A sentence that says the change does NOT touch a feature is not a claim that it does. Only that sentence is exempt, never the whole field. */
const INSTRUCTION = /^(if [^,]{0,60}, )?(press|use|click|tap|flip|hit|ask|run|pause|stop|resume|switch)\b|\byou can (press|use|click|tap|flip|hit|pause|stop|resume)\b/i;
const DISCLAIMER = /\b(does not|doesn'?t|do not|don'?t|did not|didn'?t|never|no change to|not (touch|change|alter|affect)|unchanged|leaves? [^.]{0,40} (alone|as it is|untouched)|without (touching|changing))\b/i;

const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);

/** Every text value on the card (any field, camel or snake case, nested lists too): a claim made in business_effect or the downside counts as much as one in what_it_does. */
function cardStrings(value: unknown, depth = 0): string[] {
  if (typeof value === "string") return [value];
  if (depth > 3 || !value || typeof value !== "object") return [];
  return Object.values(value as Record<string, unknown>).flatMap((v) => cardStrings(v, depth + 1));
}

/** The safety claims in a card that no added or removed line backs. Pure. Empty = every claim is true of the changes (or there are none). */
export function findUnbackedClaims(card: CardTextFields, diff: string): Array<{ family: string; label: string; said: string }> {
  const changed = changedLinesOnly(diff).split("\n").filter((l) => !l.startsWith("FILE ")).join("\n");
  const claims = cardStrings(card).flatMap(sentences).filter((x) => !DISCLAIMER.test(x) && !INSTRUCTION.test(x));
  const out: Array<{ family: string; label: string; said: string }> = [];
  for (const f of SAFETY_FAMILIES) {
    if (f.backing.test(changed)) continue;
    for (const sentence of claims) {
      const m = f.claim.exec(sentence);
      if (m) { out.push({ family: f.id, label: f.label, said: m[0] }); break; }
    }
  }
  return out;
}

/** The sentence the card writer is told when it must rewrite the card. */
export function claimProblems(unbacked: ReadonlyArray<{ label: string; said: string }>): string[] {
  return unbacked.map((u) => `The card talks about ${u.label} ("${u.said}") but no line this change adds or removes touches it. Describe only what the + and - lines do, and remove that claim.`);
}
