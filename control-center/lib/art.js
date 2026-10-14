/**
 * Illustrated art asset helpers for Control Center (PR #333 exact-reference).
 * ARTWORK LOCKED — do not regenerate. Assembly/layout only from V7→V10.
 * Exact owner reference crops live under /art/exact-reference/.
 * Canonical agent display names stay Scout/Analyst/Forge/Navigator/Operations;
 * Spark/Byte/Gear/Volt/Orbit are decorative artwork ids only.
 */

const FAMILY_MAP = {
  research: "research",
  software: "software",
  creative: "creative",
  business: "business",
  security: "security",
  memory: "memory",
  ops: "software",
};

/** Canonical specialist → exact-reference bot artwork id. */
const EXACT_BOT_ART = {
  scout: "spark",
  analyst: "byte",
  forge: "gear",
  navigator: "volt",
  operations: "orbit",
};

const INDIVIDUAL = new Set(Object.keys(EXACT_BOT_ART));

export function agentArtFamily(specialistId, role = "") {
  const id = String(specialistId || "").toLowerCase();
  const r = String(role || "").toLowerCase();
  if (/scout|analyst|prospector|performance|navigator/.test(id) || /research|analysis|planning/.test(r))
    return "research";
  if (/forge|inspector|diagnostician|finisher|operations/.test(id) || /software|qa|build|delivery|internal/.test(r))
    return "software";
  if (/author|scriptwriter|publisher|artist|director|editor|producer/.test(id) || /writ|media|creat|art/.test(r))
    return "creative";
  if (/strategist|marketer|automation|dispatcher/.test(id) || /business|market|strateg/.test(r))
    return "business";
  if (/sentry|sentinel|guardian|auditor/.test(id) || /secur|guard|audit/.test(r))
    return "security";
  if (/archivist|librarian|contextor|toolmaster|toolsmith|modelsmith|quartermaster/.test(id) || /memory|context|tool|model|archiv/.test(r))
    return "memory";
  return "ops";
}

/** Illustrated agent portrait URL (exact-reference bot art for featured five). */
export function agentArtSrc(specialistId, role = "") {
  const id = String(specialistId || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (INDIVIDUAL.has(id)) {
    const art = EXACT_BOT_ART[id];
    return `/art/exact-reference/agents/agent-${art}.png`;
  }
  const fam = FAMILY_MAP[agentArtFamily(id, role)] || "software";
  return `/art/families/${fam}.png`;
}

export function agentArtImg(specialistId, role = "", opts = {}) {
  const src = agentArtSrc(specialistId, role);
  const cls = opts.className || "agent-art";
  const alt = opts.alt || String(specialistId || "agent");
  const w = opts.width || 96;
  const h = opts.height || 96;
  return `<img class="${cls}" src="${src}" alt="${alt}" width="${w}" height="${h}" loading="lazy" decoding="async"/>`;
}

export function rickArtImg(opts = {}) {
  const cls = opts.className || "rick-art";
  const w = opts.width || 280;
  const h = opts.height || 360;
  const src =
    opts.src || "/art/exact-reference/06-rick-orchestrator.png";
  return `<img class="${cls}" src="${src}" alt="Rick AI Orchestrator" width="${w}" height="${h}" loading="lazy" decoding="async"/>`;
}
