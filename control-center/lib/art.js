/**
 * Illustrated art asset helpers for Control Center (PR #333 exact-reference V5).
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

export function rickThumbSrc() {
  return "/art/exact-reference/06-rick-face.png";
}

/**
 * Layered lab environment from exact-reference crops.
 * Decorative only (pointer-events:none via CSS).
 */
export function labDecorHtml() {
  const base = "/art/exact-reference";
  // Inline critical overrides so exact-reference art wins over older !important lab CSS.
  return `<style id="exact-ref-v5-art">
body.exact-ref-v5 .lab-header-art{background-image:linear-gradient(180deg,rgba(2,8,13,.05),rgba(2,8,13,.55) 70%,rgba(2,8,13,.92)),url("${base}/01-header-lab.webp")!important;background-size:cover!important;background-position:center top!important}
body.exact-ref-v5 .lab-desk-art{background-image:linear-gradient(0deg,rgba(2,8,13,.02),rgba(2,8,13,.28) 40%,rgba(2,8,13,.72)),url("${base}/05-bottom-desk.webp")!important;background-size:cover!important;background-position:center bottom!important}
body.exact-ref-v5 .lab-chamber{background-image:url("${base}/07-science-chamber.webp")!important;background-size:contain!important;background-position:right center!important;background-repeat:no-repeat!important}
body.exact-ref-v5 .lab-left-frame{background-image:url("${base}/03-left-lab-frame.webp")!important}
body.exact-ref-v5 .lab-right-frame{background-image:url("${base}/04-right-lab-frame.webp")!important}
body.exact-ref-v5 .lab-mug{background-image:url("${base}/10-mug.webp")!important}
body.exact-ref-v5 .lab-pizza{background-image:url("${base}/11-pizza.webp")!important}
body.exact-ref-v5 .lab-blueprint{background-image:url("${base}/12-blueprint-desk.webp")!important}
body.exact-ref-v5 .lab-sticky-left{background-image:url("${base}/08-sticky-good-ideas.webp")!important}
body.exact-ref-v5 .lab-sticky-right{background-image:url("${base}/09-sticky-portals.webp")!important}
</style>
<div class="lab-frame lab-frame-bg" aria-hidden="true">
    <div class="lab-header-art"></div>
    <div class="lab-left-frame"></div>
    <div class="lab-right-frame"></div>
    <div class="lab-edge-glow lab-edge-left"></div>
    <div class="lab-edge-glow lab-edge-right"></div>
  </div>
  <div class="lab-frame lab-frame-fg" aria-hidden="true">
    <div class="lab-desk-art"></div>
    <div class="lab-prop lab-mug"></div>
    <div class="lab-prop lab-pizza"></div>
    <div class="lab-prop lab-blueprint"></div>
    <div class="lab-chamber"></div>
    <div class="lab-sticky lab-sticky-left"></div>
    <div class="lab-sticky lab-sticky-right"></div>
  </div>`;
}

/** DEV-ONLY visual calibration overlay (?reference-overlay=1). */
export function referenceOverlayHtml(enabled) {
  if (!enabled) return "";
  return `<div id="reference-overlay" class="reference-overlay" aria-hidden="true" data-dev-only="1">
    <img src="/art/exact-reference/REFERENCE_SOURCE.png" alt="" width="1672" height="941"/>
    <div class="reference-overlay-controls">
      <label>REF OPACITY <input type="range" id="ref-overlay-opacity" min="0" max="100" value="45"/></label>
      <span>DEV · ?reference-overlay=1</span>
    </div>
  </div>
  <script>
  (function(){
    var root=document.getElementById('reference-overlay');
    var range=document.getElementById('ref-overlay-opacity');
    if(!root||!range) return;
    function apply(){ root.style.setProperty('--ref-opacity', String(Number(range.value)/100)); }
    range.addEventListener('input', apply); apply();
  })();
  </script>`;
}
