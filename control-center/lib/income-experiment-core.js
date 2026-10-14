/**
 * Income experiment tracker — pure rules (no I/O).
 * Listings/products: 14-day check. Videos: 7-day check.
 */

export const EXPERIMENT_KINDS = new Set(["product", "video", "listing"]);

export const EXPERIMENT_DECISIONS = new Set(["scale", "improve", "kill"]);

/** @type {Record<string, number>} */
export const CHECK_DAYS_BY_KIND = {
  listing: 14,
  product: 14,
  video: 7,
};

/** Avenue → vault skill note (under 07 Knowledge/Skills/). */
export const AVENUE_SKILL_NOTE = {
  etsy: "etsy-experiments.md",
  listing: "etsy-experiments.md",
  youtube: "video-experiments.md",
  tiktok: "video-experiments.md",
  video: "video-experiments.md",
  kdp: "kdp-experiments.md",
  books: "kdp-experiments.md",
  product: "kdp-experiments.md",
  digital: "digital-experiments.md",
  merch: "merch-experiments.md",
  affiliate: "affiliate-experiments.md",
  other: "income-experiments-other.md",
};

export function normalizeKind(kind) {
  const k = String(kind || "").trim().toLowerCase();
  if (!EXPERIMENT_KINDS.has(k)) throw new Error("kind must be product, video, or listing");
  return k;
}

export function normalizeAvenue(avenue) {
  const a = String(avenue || "").trim().toLowerCase();
  if (!a) throw new Error("avenue required");
  return a;
}

export function checkDaysForKind(kind) {
  const k = normalizeKind(kind);
  const days = CHECK_DAYS_BY_KIND[k];
  if (!days) throw new Error(`no check window for kind ${k}`);
  return days;
}

/** @param {string} startedOn YYYY-MM-DD */
export function computeCheckOn(startedOn, kind) {
  const start = String(startedOn || "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new Error("started_on required (YYYY-MM-DD)");
  const days = checkDaysForKind(kind);
  const d = new Date(`${start}T12:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new Error("invalid started_on");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** @param {string} checkOn @param {string} today YYYY-MM-DD */
export function isCheckDue(checkOn, today) {
  const c = String(checkOn || "").slice(0, 10);
  const t = String(today || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c) || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
  return c <= t;
}

export function skillNoteRelForAvenue(avenue) {
  const key = normalizeAvenue(avenue);
  return AVENUE_SKILL_NOTE[key] || AVENUE_SKILL_NOTE.other;
}

export function normalizeDecision(decision) {
  const d = String(decision || "").trim().toLowerCase();
  if (!EXPERIMENT_DECISIONS.has(d)) throw new Error("decision must be scale, improve, or kill");
  return d;
}

/**
 * Markdown block appended to the avenue skill note on decide.
 * @param {object} exp
 * @param {string} decision
 * @param {string} [notes]
 */
export function formatDecisionLogEntry(exp, decision, notes = "") {
  const decidedAt = new Date().toISOString();
  const lines = [
    `### ${exp.title} (${exp.kind})`,
    "",
    `- **Check date:** ${exp.check_on}`,
    `- **Started:** ${exp.started_on}`,
    `- **Decision:** ${decision}`,
    `- **Recorded:** ${decidedAt}`,
  ];
  if (exp.ref_url) lines.push(`- **Ref:** ${exp.ref_url}`);
  const note = String(notes || "").trim();
  if (note) lines.push(`- **Notes:** ${note.replace(/\n/g, " ")}`);
  lines.push("");
  return lines.join("\n");
}

/** Ensure skill note has a decision log section; append entry. */
export function appendDecisionToSkillMarkdown(existing, entry) {
  const text = String(existing || "");
  const marker = "## Experiment decisions";
  if (!text.includes(marker)) {
    const base = text.trimEnd();
    const header = base
      ? `${base}\n\n${marker}\n\n`
      : `---\ntitle: Income experiments\n---\n\n# Income experiments\n\n${marker}\n\n`;
    return `${header}${entry}`;
  }
  return `${text.trimEnd()}\n\n${entry}`;
}
