/**
 * Exact chat commands that act. Talk stays talk.
 * Health fix reuses the Health page probe. No merge. No secrets.
 */

const HEALTH_FIX = /^(?:please\s+)?(?:fix(?:\s+the)?\s+listener|health\s+fix)$/i;

export function classifyChatAct(text) {
  const t = String(text || "").trim();
  if (!t || /\bdo not\b/i.test(t)) return null;
  if (HEALTH_FIX.test(t)) return "health_fix";
  return null;
}

export function formatHealthFixReply(result) {
  const note = String((result && result.note) || "NO_NOTE").replace(/[\r\n]+/g, " ");
  const action = String((result && result.action) || "NONE");
  return [
    result && result.ok ? "HEALTH_FIX=PASS" : "HEALTH_FIX=FAIL",
    `ACTION=${action}`,
    `NOTE=${note}`,
    "MERGE=NO",
  ].join("\n");
}
