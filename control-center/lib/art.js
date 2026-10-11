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

export function rickThumbSrc() {
  return "/art/exact-reference/06-rick-face.png";
}

/**
 * Scene layers from locked exact-reference crops.
 * BACKGROUND (z1) → APP SHELL (z10–30) → FOREGROUND DESK (z50).
 * Decorative only: pointer-events none via CSS.
 * ARTWORK LOCKED — URLs only, no generation.
 */
export function labDecorHtml() {
  const base = "/art/exact-reference";
  return `<style id="exact-ref-v11-art">
/* Locked asset URLs (PNG) — V11 polish; no new art */
body.exact-ref-v7 .lab-bg-header,body.exact-ref-v8 .lab-bg-header,body.exact-ref-v9 .lab-bg-header,body.exact-ref-v10 .lab-bg-header,body.exact-ref-v11 .lab-bg-header,
body.exact-ref-v9 .lab-header-art-plane,body.exact-ref-v10 .lab-header-art-plane,body.exact-ref-v11 .lab-header-art-plane{background-image:url("${base}/01-header-lab.png")!important;background-size:cover!important;background-position:12% top!important;background-repeat:no-repeat!important}
body.exact-ref-v8 .lab-bg-portal,body.exact-ref-v9 .lab-bg-portal,body.exact-ref-v10 .lab-bg-portal,body.exact-ref-v11 .lab-bg-portal,
body.exact-ref-v9 .lab-header-portal-plane,body.exact-ref-v10 .lab-header-portal-plane,body.exact-ref-v11 .lab-header-portal-plane{background-image:url("${base}/02-portal-header.png")!important;background-size:contain!important;background-repeat:no-repeat!important;background-position:center center!important}
body.exact-ref-v7 .lab-bg-left,body.exact-ref-v8 .lab-bg-left,body.exact-ref-v9 .lab-bg-left,body.exact-ref-v10 .lab-bg-left,body.exact-ref-v11 .lab-bg-left{background-image:url("${base}/03-left-lab-frame.png")!important;background-size:cover!important;background-position:left center!important;background-repeat:no-repeat!important}
body.exact-ref-v7 .lab-bg-right,body.exact-ref-v8 .lab-bg-right,body.exact-ref-v9 .lab-bg-right,body.exact-ref-v10 .lab-bg-right,body.exact-ref-v11 .lab-bg-right{background-image:url("${base}/04-right-lab-frame.png")!important;background-size:cover!important;background-position:right center!important;background-repeat:no-repeat!important}
body.exact-ref-v7 .lab-bg-chamber,body.exact-ref-v8 .lab-bg-chamber,body.exact-ref-v9 .lab-bg-chamber,body.exact-ref-v10 .lab-bg-chamber,body.exact-ref-v11 .lab-bg-chamber{background-image:url("${base}/07-science-chamber.png")!important;background-size:contain!important;background-repeat:no-repeat!important;background-position:right 42%!important}
body.exact-ref-v7 .lab-fg-desk,body.exact-ref-v8 .lab-fg-desk,body.exact-ref-v9 .lab-fg-desk,body.exact-ref-v10 .lab-fg-desk,body.exact-ref-v11 .lab-fg-desk{background-image:url("${base}/05-bottom-desk.png")!important;background-size:cover!important;background-position:center 88%!important;background-repeat:no-repeat!important}
body.exact-ref-v7 .lab-fg-mug,body.exact-ref-v8 .lab-fg-mug,body.exact-ref-v9 .lab-fg-mug,body.exact-ref-v10 .lab-fg-mug,body.exact-ref-v11 .lab-fg-mug{background-image:url("${base}/10-mug.png")!important;background-size:contain!important;background-repeat:no-repeat!important}
body.exact-ref-v7 .lab-fg-pizza,body.exact-ref-v8 .lab-fg-pizza,body.exact-ref-v9 .lab-fg-pizza,body.exact-ref-v10 .lab-fg-pizza,body.exact-ref-v11 .lab-fg-pizza{background-image:url("${base}/11-pizza.png")!important;background-size:contain!important;background-repeat:no-repeat!important}
body.exact-ref-v7 .lab-fg-blueprint,body.exact-ref-v8 .lab-fg-blueprint,body.exact-ref-v9 .lab-fg-blueprint,body.exact-ref-v10 .lab-fg-blueprint,body.exact-ref-v11 .lab-fg-blueprint{background-image:url("${base}/12-blueprint-desk.png")!important;background-size:contain!important;background-repeat:no-repeat!important}
body.exact-ref-v7 .lab-fg-sticky-a,body.exact-ref-v8 .lab-fg-sticky-a,body.exact-ref-v9 .lab-fg-sticky-a,body.exact-ref-v10 .lab-fg-sticky-a,body.exact-ref-v11 .lab-fg-sticky-a{background-image:url("${base}/08-sticky-good-ideas.png")!important;background-size:contain!important;background-repeat:no-repeat!important}
body.exact-ref-v7 .lab-fg-sticky-b,body.exact-ref-v8 .lab-fg-sticky-b,body.exact-ref-v9 .lab-fg-sticky-b,body.exact-ref-v10 .lab-fg-sticky-b,body.exact-ref-v11 .lab-fg-sticky-b{background-image:url("${base}/09-sticky-portals.png")!important;background-size:contain!important;background-repeat:no-repeat!important}
@media (max-width:900px){body .lab-foreground,body .lab-fg-desk,body .lab-fg-prop{display:none!important;height:0!important;min-height:0!important}}
</style>
<div class="lab-background" aria-hidden="true">
  <div class="lab-bg-header"></div>
  <div class="lab-bg-portal"></div>
  <div class="lab-bg-left"></div>
  <div class="lab-bg-right"></div>
  <div class="lab-bg-chamber"></div>
  <div class="lab-bg-ambient"></div>
</div>
<div class="lab-foreground" aria-hidden="true">
  <div class="lab-fg-desk"></div>
  <div class="lab-fg-prop lab-fg-blueprint"></div>
  <div class="lab-fg-prop lab-fg-mug"></div>
  <div class="lab-fg-prop lab-fg-pizza"></div>
  <div class="lab-fg-prop lab-fg-sticky-a"></div>
  <div class="lab-fg-prop lab-fg-sticky-b"></div>
</div>`;
}

/** DEV-ONLY visual calibration overlay (?reference-overlay=1). */
export function referenceOverlayHtml(enabled) {
  if (!enabled) return "";
  return `<div id="reference-overlay" class="reference-overlay" aria-hidden="true" data-dev-only="1">
    <img src="/art/exact-reference/REFERENCE_SOURCE.png" alt="" width="1672" height="941"/>
    <div class="reference-overlay-controls">
      <label>REF OPACITY <input type="range" id="ref-overlay-opacity" min="0" max="100" value="40"/></label>
      <span>DEV · ?reference-overlay=1 · V10 cleanup</span>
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
