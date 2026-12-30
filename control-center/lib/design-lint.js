/**
 * The deterministic design lint (Design Intelligence Engine item 2, Michael, 2026-12-29). The eyes model guesses;
 * this measures. Two halves:
 *
 *   1. In the browser (LINT_SCRIPT runs inside look_at_page's injected report, after the page loaded): real text
 *      contrast against the real composited background (WCAG 4.5:1, 3:1 for large text), tap targets that are too
 *      small, how many distinct font sizes and button radii the page uses, how many competing accent colours, inputs
 *      without a label, images without alt, no or many h1, browser-default serif font, a typed "•" inside a pill
 *      that already draws its dot, text under 12px.
 *   2. On disk (lintSources): when the folder has a generated design system (design/tokens.css), the app's own CSS
 *      and HTML must not carry raw colours, must not redefine the system's classes (that broke the phone rules in
 *      the third real build), and every page must link both files.
 *
 * MUST-FIX items make the look not clean (the done gate then refuses delivery, exactly like a layout problem);
 * SHOULD-FIX items are advice. CHAT_DESIGN_LINT=0 turns it off; CHAT_DESIGN_LINT=advise keeps it advisory only.
 * Calibrated so the four gallery references and the generator's previews report 0 must-fix (test).
 */
import fs from "node:fs";
import path from "node:path";

export const lintMode = (env = process.env) => { const v = String(env.CHAT_DESIGN_LINT ?? "1").trim().toLowerCase(); return v === "0" || v === "off" || v === "false" ? "off" : v === "advise" || v === "advice" ? "advise" : "on"; };

/** Browser-side: defines designLint() returning plain data. Kept ES5 for the injected page. */
export const LINT_SCRIPT = String.raw`
  function designLint(){
    var vw=window.innerWidth, phone=vw<=600;
    var R={contrast:[],targets:[],smallTargets:[],fontSizes:{},radii:{},accents:{},h1:0,noAlt:0,unlabeled:0,defaultFont:false,dupDots:0,textEls:0,smallText:[],vw:vw,phone:phone,pills:{n:0,dots:0},clipped:[],clippedN:0,align:{kpi:{},numLeft:0,num:0}};
    function parse(c){ var m=/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(c||''); return m?[+m[1],+m[2],+m[3],m[4]==null?1:+m[4]]:null; }
    function lum(c){ function f(v){ v/=255; return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4); } return 0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2]); }
    function blend(fg,bg){ var a=fg[3]; return [fg[0]*a+bg[0]*(1-a),fg[1]*a+bg[1]*(1-a),fg[2]*a+bg[2]*(1-a),1]; }
    function ratio(a,b){ var la=lum(a),lb=lum(b),hi=Math.max(la,lb),lo=Math.min(la,lb); return (hi+0.05)/(lo+0.05); }
    function sat(c){ var r=c[0]/255,g=c[1]/255,b=c[2]/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b); if(mx===mn) return 0; var l=(mx+mn)/2,d=mx-mn; return l>0.5?d/(2-mx-mn):d/(mx+mn); }
    function light(c){ return (Math.max(c[0],c[1],c[2])+Math.min(c[0],c[1],c[2]))/510; }
    function rgbs(c){ return 'rgb('+Math.round(c[0])+','+Math.round(c[1])+','+Math.round(c[2])+')'; }
    // the colour behind an element: its own and its ancestors' backgrounds composited bottom-up; null when an image or gradient is behind it (unknown)
    function bgOf(el){ var p=el,layers=[]; while(p&&p.nodeType===1){ var cs=getComputedStyle(p); if(cs.backgroundImage&&cs.backgroundImage!=='none') return null; var c=parse(cs.backgroundColor); if(c&&c[3]>0){ layers.push(c); if(c[3]>=1) break; } p=p.parentElement; } var base=[255,255,255,1]; for(var i=layers.length-1;i>=0;i--) base=blend(layers[i],base); return base; }
    function faded(el){ var p=el; for(var d=0;p&&p.nodeType===1&&d<4;d++){ var o=parseFloat(getComputedStyle(p).opacity); if(o<1) return true; if(p.disabled||p.getAttribute('aria-disabled')==='true') return true; p=p.parentElement; } return false; }
    function ownText(el){ var s=''; for(var c=0;c<el.childNodes.length;c++){ if(el.childNodes[c].nodeType===3) s+=el.childNodes[c].nodeValue; } return s.replace(/\s+/g,' ').trim(); }
    var body=document.body; if(!body) return R;
    var fam=(getComputedStyle(body).fontFamily||'').toLowerCase().replace(/["']/g,'').trim();
    R.defaultFont=/^(times new roman|times|serif)(,|$)/.test(fam)||fam==='';
    var all=body.querySelectorAll('*'), seen=0;
    for(var i=0;i<all.length&&seen<4000;i++){ var el=all[i]; seen++;
      if(el.id==='__eyes'||/^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|svg|SVG|path|PATH)$/.test(el.tagName)) continue;
      var cs=getComputedStyle(el); if(cs.display==='none'||cs.visibility==='hidden'||el.getClientRects().length===0) continue;
      var r=el.getBoundingClientRect(), tag=el.tagName, cls=typeof el.className==='string'?el.className:'';
      var own=ownText(el);
      if(tag==='H1') R.h1++;
      if(tag==='IMG'&&!el.hasAttribute('alt')) R.noAlt++;
      if((tag==='INPUT'&&!/^(hidden|submit|button|reset|checkbox|radio|image)$/.test(el.type))||tag==='SELECT'||tag==='TEXTAREA'){
        var lab=(el.id&&document.querySelector('label[for="'+el.id.replace(/"/g,'')+'"]'))||el.closest('label')||el.getAttribute('aria-label')||el.getAttribute('aria-labelledby')||el.getAttribute('placeholder')||el.getAttribute('title');
        if(!lab) R.unlabeled++; }
      var inter=tag==='BUTTON'||(tag==='A'&&el.href)||(tag==='INPUT'&&/^(button|submit|checkbox|radio|reset|image)$/.test(el.type))||el.getAttribute('role')==='button'||tag==='SELECT'||tag==='SUMMARY';
      if(inter&&r.width>0&&r.height>0){
        var inline=cs.display==='inline'; // a link inside a sentence is text, not a control
        var mn=Math.min(r.width,r.height), name=(own||el.getAttribute('aria-label')||el.value||tag.toLowerCase()).slice(0,24);
        if(!inline&&mn<24&&R.targets.length<6) R.targets.push({t:name,w:Math.round(r.width),h:Math.round(r.height),need:24}); // WCAG 2.2 minimum, every screen
        else if(!inline&&phone&&mn<36&&!el.closest('.chip,.pill,.chips')&&R.smallTargets.length<4) R.smallTargets.push(name+' '+Math.round(r.width)+'x'+Math.round(r.height)); // thumbs want more
        if(tag==='BUTTON'||el.getAttribute('role')==='button'){ var br=Math.round(parseFloat(cs.borderTopLeftRadius)||0); if(br>=40) br=999; R.radii[br]=(R.radii[br]||0)+1; }
      }
      var bgc=parse(cs.backgroundColor);
      if(bgc&&bgc[3]>0.5&&r.width>10&&r.height>10&&sat(bgc)>0.3&&light(bgc)>0.22&&light(bgc)<0.88&&!/pill|badge|chip|tag|dot|status|alert|toast|avatar|ic\b|swatch|sw\b/i.test(cls)) R.accents[rgbs(bgc)]=(R.accents[rgbs(bgc)]||0)+1;
      // facts for the design check (12-30): a small vision model cannot see a 7px dot and invents cut-off text, so both are measured here
      if(own&&/(^|\s)(pill|badge|chip|status|tag)(\s|$)/i.test(cls)){ R.pills.n++; var pb=getComputedStyle(el,'::before'), pbc=parse(pb.backgroundColor), pw=parseFloat(pb.width)||0; var kid=el.querySelector('i,.dot,svg'); var kw=kid?kid.getBoundingClientRect().width:0; if((pb.content&&pb.content!=='none'&&pw>=5&&pbc&&pbc[3]>0)||kw>=5) R.pills.dots++; }
      // alignment facts: KPI values share one text-align; .num cells are right-aligned (the eyes claim misalignment at will)
      if(own&&/(^|\s)value(\s|$)/.test(cls)&&el.closest('.kpi')) R.align.kpi[cs.textAlign]=(R.align.kpi[cs.textAlign]||0)+1;
      if(own&&(tag==='TD'||tag==='TH')&&/(^|\s)num(\s|$)/.test(cls)){ R.align.num++; if(cs.textAlign!=='right'&&cs.textAlign!=='end') R.align.numLeft++; }
      if(own&&r.width>0){ var how='';
        if(/ellipsis|clip/.test(cs.textOverflow)&&cs.overflowX!=='visible'&&el.scrollWidth>el.clientWidth+1) how='ellipsis';
        else { var anc=el.parentElement; while(anc&&anc!==body){ var ao=getComputedStyle(anc).overflowX; if(/auto|scroll|hidden|clip/.test(ao)){ var ar=anc.getBoundingClientRect(); if(r.right>ar.right+1&&r.width<=ar.width) how=r.left<ar.right-1?'edge':'beyond'; break; } anc=anc.parentElement; } }
        if(how){ R.clippedN++; if(R.clipped.length<5){ var col='', td=el.closest('td'); if(td){ var tbl=td.closest('table'), idx=Array.prototype.indexOf.call(td.parentElement.children,td), th=tbl?tbl.querySelectorAll('thead th')[idx]:null; col=th?(th.textContent||'').replace(/\s+/g,' ').trim().slice(0,20):''; } R.clipped.push({t:own.slice(0,28),how:how,col:col}); } } }
      if(own){ var fs=parseFloat(cs.fontSize); var k=String(Math.round(fs*2)/2); R.fontSizes[k]=(R.fontSizes[k]||0)+1; R.textEls++;
        if(fs<11&&own.length>2&&R.smallText.length<4) R.smallText.push(own.slice(0,28)+' ('+fs+'px)');
        var fg=parse(cs.color), bg=bgOf(el);
        if(fg&&bg&&r.width>0&&!faded(el)){ var f2=fg[3]<1?blend(fg,bg):fg, rt=ratio(f2,bg), bold=parseInt(cs.fontWeight,10)>=700, large=fs>=24||(fs>=18.66&&bold), need2=large?3:4.5;
          if(rt<need2) R.contrast.push({t:own.slice(0,30),r:Math.round(rt*100)/100,need:need2,fg:rgbs(f2),bg:rgbs(bg)}); }
        if(/^[•●▪■◦○·]\s?/.test(own)&&/pill|badge|chip|status|tag/i.test(cls)){ var pc=getComputedStyle(el,'::before').content; if(pc&&pc!=='none'&&pc!=='normal') R.dupDots++; }
      }
    }
    R.contrast.sort(function(a,b){ return a.r-b.r; }); R.contrast=R.contrast.slice(0,6);
    return R;
  }
`;

export const SYSTEM_CLASSES = ["shell", "side", "top", "content", "brand", "nav", "topbar", "page", "page-head", "kpis", "kpi", "card", "btn", "icon-btn", "pill", "badge", "chip", "chips", "field", "form", "input", "toolbar", "seg", "tbl", "tbl-wrap", "pager", "list", "prog", "track", "bars", "bar", "empty", "sk", "alert", "toast", "dlg", "tabs", "avatar", "divider", "props", "feed", "grid", "split", "row", "stack"];
const CLASS_START_RE = new RegExp(`^\\.(${SYSTEM_CLASSES.join("|")})(?![\\w-])`);
/**
 * The system classes a stylesheet redefines: a rule whose selector IS a system class, alone or compounded (".shell{…}",
 * ".btn.primary{…}", ".pill:hover{…}") overrides the component everywhere, phone rules included. A rule that only reaches
 * INTO it with a combinator (".shell>.top{…}", ".nav a{…}", ".kpi .value{…}") or is scoped from outside ("#detail .btn{…}")
 * is a tweak and is fine (2026-12-29: a legitimate phone tweak of the shell's top bar looped a build for nine minutes).
 */
export function redefinedClasses(css) {
  const found = new Set();
  const clean = stripComments(css).replace(/@media[^{]*\{/g, "").replace(/\}\s*\}/g, "}");
  for (const m of clean.matchAll(/([^{}]+)\{[^{}]*\}/g)) for (const sel of m[1].split(",")) {
    const t = sel.trim(); const r = CLASS_START_RE.exec(t);
    if (!r) continue;
    const rest = t.slice(r[0].length);
    if (/[\s>+~]/.test(rest)) continue; // a combinator follows: the rule styles something inside the component, not the component
    found.add(`.${r[1]}`);
  }
  return [...found];
}
const RAW_COLOUR_RE = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/gi;
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The design system's folder for a page folder: the folder itself (…/design) or null. */
export function systemDirFor(folder) { const d = path.join(folder, "design"); return fs.existsSync(path.join(d, "tokens.css")) && fs.existsSync(path.join(d, "components.css")) ? d : null; }

/** Disk-side checks for a page folder. Returns { system, rawColours: [{file, n}], redefined: [{file, classes}], notLinked: [page], inlineColours: n }. */
export function lintSources(folder, page = "index.html") {
  const out = { system: null, rawColours: [], redefined: [], notLinked: [], inlineColours: 0 };
  try {
    const sys = systemDirFor(folder);
    out.system = sys;
    const files = [];
    const walk = (dir, depth) => {
      let names = [];
      try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of names) {
        if (files.length >= 40) return;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { if (depth < 2 && !/^(node_modules|\.git|design|concepts|dist|build|vendor)$/.test(e.name)) walk(full, depth + 1); continue; }
        if (/\.(css|html?)$/i.test(e.name) && e.isFile()) files.push(full);
      }
    };
    walk(folder, 0);
    for (const f of files) {
      let text = "";
      try { text = fs.readFileSync(f, "utf8"); } catch { continue; }
      const rel = path.relative(folder, f);
      const isHtml = /\.html?$/i.test(f);
      const css = isHtml ? (text.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || []).join("\n") : text;
      const inline = isHtml ? (text.match(/style\s*=\s*"[^"]*"/gi) || []).join("\n") : "";
      out.inlineColours += (inline.match(RAW_COLOUR_RE) || []).length;
      if (sys) {
        const clean = stripComments(css).replace(/var\([^)]*\)/g, "");
        const raw = (clean.match(RAW_COLOUR_RE) || []).length;
        if (raw) out.rawColours.push({ file: rel, n: raw });
        const found = redefinedClasses(css);
        if (found.length) out.redefined.push({ file: rel, classes: found.slice(0, 8) });
        if (isHtml && path.basename(f) === page) { if (!/design\/tokens\.css/.test(text) || !/design\/components\.css/.test(text)) out.notLinked.push(rel); }
      }
    }
  } catch { /* a folder that cannot be read: nothing to say */ }
  return out;
}

/** Turn the browser data + disk data into { must: [], should: [] } lines. */
export function lintFindings(R, src, { device = "desktop" } = {}) {
  const must = [], should = [];
  if (R && typeof R === "object") {
    for (const c of R.contrast || []) must.push(`contrast ${c.r}:1 for "${c.t}" (${c.fg} on ${c.bg}; needs ${c.need}:1) — use var(--text)/var(--muted) on var(--surface), never a light grey on white`);
    for (const t of R.targets || []) must.push(`${t.w}x${t.h}px tap target "${t.t}" (needs 24px) — give it min-height var(--control) and real padding`);
    if (R.smallTargets?.length) should.push(`controls under 36px on a phone (thumbs miss them): ${R.smallTargets.join(", ")} — min-height 40–44px on phones`);
    if (R.defaultFont) must.push("browser-default serif font on body — set font-family (var(--font))");
    if ((R.dupDots || 0) > 0) must.push(`${R.dupDots} pill(s) with a typed "•" next to the dot the pill already draws — put only the word inside .pill`);
    if ((R.textEls || 0) > 5 && (R.h1 || 0) === 0) should.push("no h1 on the page — one page title the eye lands on first");
    if ((R.h1 || 0) > 1) should.push(`${R.h1} h1 elements — one page title, the rest h2/h3`);
    const sizes = Object.keys(R.fontSizes || {}).length;
    if (sizes > 8) should.push(`${sizes} distinct font sizes (${Object.keys(R.fontSizes).sort((a, b) => a - b).join(", ")}px) — a type scale has 6 to 8: use var(--fs-xs…--fs-2xl)`);
    const radii = Object.keys(R.radii || {}).length;
    if (radii > 3) should.push(`${radii} different button radii (${Object.keys(R.radii).join(", ")}px) — buttons share var(--r)`);
    const accents = Object.keys(R.accents || {}).length;
    if (accents > 5) should.push(`${accents} competing accent colours (${Object.keys(R.accents).slice(0, 4).join(", ")}…) — one brand accent plus the four semantic colours`);
    if ((R.unlabeled || 0) > 0) should.push(`${R.unlabeled} input(s) without a label, aria-label or placeholder`);
    if ((R.noAlt || 0) > 0) should.push(`${R.noAlt} image(s) without alt text`);
    if (R.smallText?.length) should.push(`text under 11px: ${R.smallText.join("; ")}`);
    if ((R.clippedN || 0) > 0) should.push(clippedGap(R));
  }
  if (src && src.system) {
    for (const r of src.rawColours) must.push(`${r.n} raw colour(s) in ${r.file} while the design system has tokens — use var(--accent), var(--ok-soft), var(--border)…`);
    for (const r of src.redefined) must.push(`${r.file} redefines design-system classes ${r.classes.join(" ")} — a bare rule on a system class overrides it everywhere, phone rules included; delete it and use your own class (.my-thing{…}), or reach inside the component instead (.shell>.top{…} and #detail .btn{…} are fine, .shell{…} is not)`);
    for (const p of src.notLinked) must.push(`${p} does not link design/tokens.css and design/components.css`);
  } else if (src && src.inlineColours > 3) should.push(`${src.inlineColours} inline style colours in the HTML — move them to a stylesheet with variables`);
  return { must, should };
}

/** The measured cut-off-text gap, in one sentence (the lint's should-fix line and the design check's gap are the same words). */
export function clippedGap(R) {
  const list = Array.isArray(R?.clipped) ? R.clipped : [];
  const cols = [...new Set(list.map((c) => c.col).filter(Boolean))];
  const n = R?.clippedN || list.length;
  const advice = cols.length ? `hide a low-value column first at this width (class "lo" in the design system), let a long text column wrap (class "wrap" on its cells: emails, notes), shorten it; a table that needs a sideways scroll reads as unfinished` : `give it room at this width (wrap it, shorten it, or drop a low-value item from the row); nothing a reader needs should sit past the edge`;
  return `${n} text element(s) cut off at the right edge of a scrolling area or by an ellipsis${cols.length ? ` (column${cols.length > 1 ? "s" : ""} ${cols.join(", ")})` : ""}: ${list.slice(0, 3).map((c) => `"${c.t}"`).join(", ")} — measured in the page: ${advice}`;
}

/** The block for the model. "" when the lint is off. */
export function formatDesignLint(f, { env = process.env } = {}) {
  const mode = lintMode(env);
  if (mode === "off" || !f) return "";
  const must = mode === "advise" ? [] : f.must;
  const should = mode === "advise" ? [...f.must, ...f.should] : f.should;
  const head = `DESIGN LINT (${must.length} must-fix, ${should.length} should-fix; measured, not guessed)`;
  if (!must.length && !should.length) return `${head}: clean.`;
  const lines = [head + ":"];
  if (must.length) lines.push(`MUST FIX (the page is not finished until these are 0):${must.slice(0, 10).map((s) => `\n- ${s}`).join("")}`);
  if (should.length) lines.push(`SHOULD FIX (do it when it is cheap; it is what separates B from A):${should.slice(0, 8).map((s) => `\n- ${s}`).join("")}`);
  return lines.join("\n");
}

/** Does a look's text have must-fix lint items? (the done gate's question) */
export const LINT_MUST_RE = /DESIGN LINT \((?!0 must)/;
