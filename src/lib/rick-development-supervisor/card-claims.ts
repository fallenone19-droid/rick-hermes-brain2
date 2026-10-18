/**
 * L-025 (56 repeats): "Card claimed a change to the stop switch that was not there". A note did not stop it, so this is a CHECK in code:
 * a card that makes a claim about a safety feature must be backed by at least one line the change actually ADDS or REMOVES.
 * Unchanged context lines and file names are never evidence (PR 564's card claimed a stop-switch change because an unchanged import named it).
 * A claim with no changed line behind it makes the card invalid: the writer rewrites it once, and if it still claims it, no gate is published.
 */
import { changedLinesOnly } from "./plain-card-writer";

export type SafetyFamily = { id: string; label: string; claim: RegExp; backing: RegExp };

export const SAFETY_FAMILIES: SafetyFamily[] = [
  { id: "stop-switch", label: "the stop switch (kill switch, pause or resume)", claim: /\b(stop|kill|emergency)[ -]?switch\b|\bpaus(e|es|ed|ing)\b|\bresum(e|es|ed|ing)\b|\bemergency stop\b/i, backing: /kill.?switch|stop.?switch|emergency.?stop|RICK_PAUSE|\bpaus(e|ed|ing)\b|\bresum(e|ed|ing)\b|\bstopped\b/i },
  { id: "spend-limit", label: "the spending cap or limit", claim: /\bspend(ing)? (cap|limit)\b|\b(monthly|weekly|daily) (cap|budget)\b|\bbudget (cap|limit)\b|\bspending (stop|guard)\b/i, backing: /spend|budget|\bcap\b|usd|dollar|\blimit\b/i },
  { id: "secret-scan", label: "the secret scan", claim: /\bsecret (scan|check|scanner)\b|\bscans? (for|the code for) (secrets|keys|passwords)\b|\bkey (leak|scan)\b/i, backing: /secret|scanForSecrets|token|api.?key|password/i },
];

/** The card as the writer returns it (snake_case, as stored on the gate) or as the model wrote it (camelCase). */
export type CardTextFields = Record<string, unknown>;

/** Only what the card says the change DOES: the downside and undo sections may talk about safety features without claiming to change them. */
const CLAIM_FIELDS: Array<[string, string]> = [["whatItDoes", "what_it_does"], ["whyItMatters", "why_it_matters"], ["whatChanges", "what_changes"], ["riskReason", "risk_reason"]];

/** The safety claims in a card that no added or removed line backs. Pure. Empty = every claim is true of the changes (or there are none). */
export function findUnbackedClaims(card: CardTextFields, diff: string): Array<{ family: string; label: string; said: string }> {
  const changed = changedLinesOnly(diff).split("\n").filter((l) => !l.startsWith("FILE ")).join("\n");
  const out: Array<{ family: string; label: string; said: string }> = [];
  for (const f of SAFETY_FAMILIES) {
    for (const field of CLAIM_FIELDS) {
      const text = String(card[field[0]] ?? card[field[1]] ?? "");
      const m = f.claim.exec(text);
      if (!m) continue;
      if (!f.backing.test(changed)) out.push({ family: f.id, label: f.label, said: m[0] });
      break;
    }
  }
  return out;
}

/** The sentence the card writer is told when it must rewrite the card. */
export function claimProblems(unbacked: ReadonlyArray<{ label: string; said: string }>): string[] {
  return unbacked.map((u) => `The card talks about ${u.label} ("${u.said}") but no line this change adds or removes touches it. Describe only what the + and - lines do, and remove that claim.`);
}
