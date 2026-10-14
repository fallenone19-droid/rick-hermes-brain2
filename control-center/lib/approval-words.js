/**
 * Plain English for the raw codes the approval sources use. Used by the Approvals page so Michael never reads
 * GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION or CREDENTIAL_PERMISSION. Unknown codes are made readable
 * (lower case, spaces) instead of being shown raw.
 */
const CODE_WORDS = {
  CREDENTIAL_PERMISSION: "Access to a login or key",
  ORIGIN_TOKEN_SCOPE: "the code host's login permission",
  DISCORD_HUMAN_GATE: "Approval of one change",
  HUMAN_GATE: "Needs your decision",
  PARKED_HUMAN: "Paused until you decide",
  BUSINESS_OPERATIONS_GATE: "Business actions (money, publishing)",
  GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION: "an approval can run anything",
  STALE: "Out of date",
  EXPIRED: "Expired",
  CONSUMED: "Used (the change landed)",
  APPROVED: "Approved",
  DENIED: "Denied",
  REJECTED: "Denied",
  PENDING: "Waiting for you",
  WAITING_HUMAN: "Waiting for you",
  REAPPROVAL_REQUIRED: "Needs a fresh approval",
  MALFORMED: "Broken record",
  NOT_AUTHORIZED: "Not allowed",
  HIGH: "Urgent",
  MEDIUM: "Soon",
  LOW: "Whenever",
};

export function plainCode(code) {
  const raw = String(code ?? "").trim();
  if (!raw) return "—";
  const hit = CODE_WORDS[raw.toUpperCase()];
  if (hit) return hit;
  if (/^[A-Z0-9_]+$/.test(raw)) {
    const words = raw.toLowerCase().replace(/_/g, " ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  return raw;
}

const PHRASES = [
  [/GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION\s*=\s*NO\.?/g, "An approval covers only the one change it names; it never runs anything else."],
  [/ORIGIN_TOKEN_SCOPE/g, "the code host's login permission"],
  [/CREDENTIAL_PERMISSION/g, "access to a login or key"],
  [/BUSINESS_OPERATIONS_GATE/g, "the business-actions lock"],
  [/PARKED_HUMAN/g, "paused-for-you"],
  [/\bBOG\b/g, "the business-actions lock"],
  [/\bDecision D\b/g, "the live-money decision"],
  [/\bMulti-Agent\b/g, "the agent team"],
];

/** Replace known codes inside a sentence. */
export function plainText(text) {
  let out = String(text ?? "");
  for (const [re, word] of PHRASES) out = out.replace(re, word);
  return out;
}
