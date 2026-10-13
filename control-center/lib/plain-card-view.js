/**
 * Shows the plain-English card the Supervisor wrote for a gate (same wording rules as
 * src/lib/rick-discord-human-gate/plain-card.ts; a test keeps the two renderers identical).
 * Gates made before the card existed have none and keep their old wording.
 */

const COLORS = new Set(["GREEN", "AMBER", "RED"]);

export function cardFromGate(gate) {
  const card = gate && gate.plain_summary;
  if (!card || typeof card !== "object") return null;
  if (!COLORS.has(String(card.risk))) return null;
  if (!card.what_it_does || !card.why_it_matters) return null;
  return card;
}

export function riskWord(risk) {
  if (risk === "GREEN") return "GREEN (safe, internal)";
  if (risk === "AMBER") return "AMBER (changes how Rick runs)";
  return "RED (money, public or accounts)";
}

export function riskClass(risk) {
  return risk === "GREEN" ? "risk-green" : risk === "AMBER" ? "risk-amber" : "risk-red";
}

export function plainCardText(card) {
  const lines = [
    `What it does: ${card.what_it_does}`,
    `Why it matters: ${card.why_it_matters}`,
    `Risk: ${riskWord(card.risk)}. ${card.risk_reason}`,
  ];
  if (card.business_effect) lines.push(`Business effect: ${card.business_effect}`);
  lines.push(`After you approve: ${card.what_changes}`);
  lines.push(`What could go wrong: ${card.what_could_go_wrong}`);
  lines.push(`How to undo it: ${card.how_to_undo}`);
  return lines.join("\n");
}

/** The card as HTML (Approvals page and the Night shift page). `esc` is the page's HTML escaper. */
export function plainCardHtml(pc, esc) {
  const badge = pc.risk === "GREEN" ? "ok" : pc.risk === "AMBER" ? "warn" : "bad";
  return `<div class="plain-card ${riskClass(pc.risk)}" data-risk="${esc(pc.risk)}">
          <p class="plain-risk"><span class="badge ${badge}">${esc(pc.risk)}</span> ${esc(riskWord(pc.risk))}. ${esc(pc.risk_reason)}</p>
          <h3>What it does</h3><p>${esc(pc.what_it_does)}</p>
          <h3>Why it matters to you</h3><p>${esc(pc.why_it_matters)}</p>
          ${pc.business_effect ? `<h3>Business effect</h3><p><strong>${esc(pc.business_effect)}</strong></p>` : ""}
          <h3>After you approve</h3><p>${esc(pc.what_changes)}</p>
          <h3>What could go wrong</h3><p>${esc(pc.what_could_go_wrong)}</p>
          <h3>How to undo it</h3><p>${esc(pc.how_to_undo)}</p>
        </div>`;
}
