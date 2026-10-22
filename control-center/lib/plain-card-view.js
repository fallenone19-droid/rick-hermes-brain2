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

/** What the risk colour means, without repeating the colour (the colour is shown once, as a badge or tag). */
export function riskMeaning(risk) {
  if (risk === "GREEN") return "safe, internal";
  if (risk === "AMBER") return "changes how Rick runs";
  return "money, public or accounts";
}

const CARD_TZ = "America/New_York";

// Date formatters are costly to make (about a millisecond each) and every gate card needs three: they are made once per
// time zone and reused. Before this, a page listing 300 gates spent seconds here.
const formatters = new Map();
function formatter(tz, kind) {
  const key = `${tz}|${kind}`;
  let f = formatters.get(key);
  if (!f) {
    const opts = kind === "day" ? { year: "numeric", month: "2-digit", day: "2-digit" } : kind === "time" ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" };
    f = new Intl.DateTimeFormat(kind === "day" ? "en-CA" : "en-US", { timeZone: tz, ...opts });
    formatters.set(key, f);
  }
  return f;
}

/** "today 7:21 AM", "yesterday 9:05 PM" or "Oct 12 · 4:40 PM", in Michael's local time. */
export function localWhen(iso, now = new Date(), tz = process.env.RICK_DISPLAY_TZ || CARD_TZ) {
  const t = Date.parse(String(iso || ""));
  if (!Number.isFinite(t)) return "time unknown";
  const day = (ms) => formatter(tz, "day").format(new Date(ms));
  const time = formatter(tz, "time").format(new Date(t));
  const d = day(t);
  if (d === day(now.getTime())) return `today ${time}`;
  if (d === day(now.getTime() - 86400000)) return `yesterday ${time}`;
  const date = formatter(tz, "date").format(new Date(t));
  return `${date} · ${time}`;
}

/** A short readable title from the roadmap item name: "loop-install-list-from-commit" -> "Install list from commit". */
export function shortTitle(roadmapItem, max = 48) {
  let words = String(roadmapItem || "").replace(/[-_]+/g, " ").trim().replace(/^loop /, "");
  if (!words) return "Change";
  words = words.charAt(0).toUpperCase() + words.slice(1);
  if (words.length <= max) return words;
  const cut = words.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 12))}…`;
}

/** Claude Code builds on claude/ branches; every other pull request was built by Rick's own workers. */
export function builtBy(branch) {
  return /^claude\//.test(String(branch || "")) ? "Claude Code" : "Rick";
}

/** The header every approval card leads with: "PR 562 · Install list from commit · today 7:21 AM · built by Claude Code". */
export function cardHeader({ prNumber, roadmapItem, branch, createdAt }, now = new Date()) {
  const pr = prNumber ? `PR ${prNumber}` : "PR ?";
  return `${pr} · ${shortTitle(roadmapItem)} · ${localWhen(createdAt, now)} · built by ${builtBy(branch)}`;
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
export function plainCardHtml(pc, esc, header = "") {
  const badge = pc.risk === "GREEN" ? "ok" : pc.risk === "AMBER" ? "warn" : "bad";
  return `<div class="plain-card ${riskClass(pc.risk)}" data-risk="${esc(pc.risk)}">
          ${header ? `<p class="plain-head"><strong>${esc(header)}</strong></p>` : ""}
          <p class="plain-risk"><span class="badge ${badge}">${esc(pc.risk)}</span> ${esc(riskMeaning(pc.risk))}. ${esc(pc.risk_reason)}</p>
          <h3>What it does</h3><p>${esc(pc.what_it_does)}</p>
          <h3>Why it matters to you</h3><p>${esc(pc.why_it_matters)}</p>
          ${pc.business_effect ? `<h3>Business effect</h3><p><strong>${esc(pc.business_effect)}</strong></p>` : ""}
          <h3>After you approve</h3><p>${esc(pc.what_changes)}</p>
          <h3>What could go wrong</h3><p>${esc(pc.what_could_go_wrong)}</p>
          <h3>How to undo it</h3><p>${esc(pc.how_to_undo)}</p>
        </div>`;
}
