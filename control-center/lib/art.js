/**
 * Illustrated art asset helpers for Control Center (PR #333 exact-reference rework).
 * Assets live under /art/ — replaceable for commercial identity later.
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

const INDIVIDUAL = new Set([
  "scout",
  "analyst",
  "forge",
  "navigator",
  "operations",
]);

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

/** Illustrated agent portrait URL (individual or family asset). */
export function agentArtSrc(specialistId, role = "") {
  const id = String(specialistId || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (INDIVIDUAL.has(id)) return `/art/agents/${id}.png`;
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
  const w = opts.width || 220;
  const h = opts.height || 220;
  return `<img class="${cls}" src="/art/rick/orchestrator.png" alt="Rick AI Orchestrator" width="${w}" height="${h}" loading="lazy" decoding="async"/>`;
}

/** Layered lab environment — decorative only (pointer-events:none via CSS). */
export function labDecorHtml() {
  return `<div class="lab-frame lab-frame-bg" aria-hidden="true">
    <div class="lab-header-art"></div>
    <div class="lab-edge-glow lab-edge-left"></div>
    <div class="lab-edge-glow lab-edge-right"></div>
  </div>
  <div class="lab-frame lab-frame-fg" aria-hidden="true">
    <div class="lab-desk-art"></div>
    <div class="lab-flask"></div>
    <div class="lab-chamber"></div>
    <div class="lab-sticky lab-sticky-left">ideas leak</div>
    <div class="lab-sticky lab-sticky-right">portals → progress</div>
  </div>`;
}
