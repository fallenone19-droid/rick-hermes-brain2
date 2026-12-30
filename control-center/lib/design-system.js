/**
 * The design system generator (Michael, 2026-12-29: "professional design system generator"). The model chooses a few
 * things a designer would be asked — the app's name, category, mood, light or dark, density, a brand hue — and the
 * CODE computes everything a consistent product needs: a tinted neutral ramp, an accent with hover and soft tint,
 * semantic colours, text colours whose contrast is checked by the WCAG formula (and nudged until it passes), a type
 * scale, spacing, radii, shadows; then the component CSS (buttons, cards, KPI tiles, pills, fields, tables that turn
 * into cards on a phone, toolbar, segmented control, toast, dialog, empty state, skeleton, app shell) and a preview
 * page that shows all of it with sample content, so look_at_page can grade the system before any screen is built.
 *
 * Why generated, not remembered: consistency is the thing a small model loses first. With tokens computed once and
 * components that only use tokens, the page is coherent by construction and a theme change is a variable swap.
 * No dependencies. Deterministic: the same inputs give the same files.
 */
import fs from "node:fs";
import path from "node:path";

export const MOODS = Object.freeze({
  calm: { radius: [10, 16], weightTitle: 600, shadow: "0 1px 2px rgba(0,0,0,.05)", letter: "0", tint: 0.04 },
  bold: { radius: [6, 12], weightTitle: 700, shadow: "0 2px 6px rgba(0,0,0,.10)", letter: "-0.01em", tint: 0.02 },
  warm: { radius: [12, 20], weightTitle: 600, shadow: "0 1px 3px rgba(0,0,0,.06)", letter: "0", tint: 0.06 },
  technical: { radius: [4, 8], weightTitle: 600, shadow: "none", letter: "0", tint: 0.03 },
});
export const CATEGORY_HUES = Object.freeze({ "saas-dashboard": 24, "business-app": 215, "mobile-app": 250, "ai-command-center": 215, site: 150, other: 215 });
const NAMED_HUES = { red: 0, orange: 24, amber: 38, yellow: 48, lime: 90, green: 145, teal: 175, cyan: 190, sky: 200, blue: 215, indigo: 235, violet: 262, purple: 275, pink: 330, rose: 345 };

/* ----------------------------------------------------------------- colour math */
export function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m].map((v) => Math.round(v * 255));
}
export const hex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
export const hsl = (h, s, l) => hex(hslToRgb(h, s, l));
export function hexToRgb(x) { const m = /^#?([0-9a-f]{6})$/i.exec(String(x).trim()); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function luminance(rgb) { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const [r, g, b] = rgb.map(f); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
/** WCAG contrast ratio between two hex colours. */
export function contrast(a, b) { const la = luminance(hexToRgb(a)), lb = luminance(hexToRgb(b)); const [hi, lo] = la > lb ? [la, lb] : [lb, la]; return (hi + 0.05) / (lo + 0.05); }
/** Move a colour's lightness away from `bg` until the contrast is at least `min` (or we run out of room). */
function ensureContrast(h, s, l, bg, min, darker) {
  let c = hsl(h, s, l);
  for (let i = 0; i < 40 && contrast(c, bg) < min; i++) { l += darker ? -0.02 : 0.02; if (l < 0 || l > 1) break; c = hsl(h, s, l); }
  return c;
}
export function parseHue(x, fallback) {
  if (typeof x === "number" && Number.isFinite(x)) return ((x % 360) + 360) % 360;
  const s = String(x || "").trim().toLowerCase();
  if (!s) return fallback;
  if (NAMED_HUES[s] != null) return NAMED_HUES[s];
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s) % 360;
  const rgb = hexToRgb(s);
  if (rgb) { const [r, g, b] = rgb.map((v) => v / 255); const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min; if (!d) return fallback; let hh = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; hh = Math.round(hh * 60); return (hh + 360) % 360; }
  return fallback;
}

/* ----------------------------------------------------------------- tokens */
/** The resolved choices + computed colours for one theme (light or dark). */
export function paletteFor({ hue, dark, mood }) {
  const m = MOODS[mood] || MOODS.calm;
  const tintS = m.tint; // neutrals carry a little of the brand hue: this is what makes a palette look designed, not default
  const bg = dark ? hsl(hue, tintS + 0.06, 0.07) : hsl(hue, tintS + 0.02, 0.975);
  const surface = dark ? hsl(hue, tintS + 0.05, 0.105) : "#ffffff";
  const raised = dark ? hsl(hue, tintS + 0.05, 0.145) : hsl(hue, tintS + 0.02, 0.95);
  const border = dark ? "rgba(255,255,255,.09)" : "rgba(15,23,42,.10)";
  const text = dark ? hsl(hue, 0.08, 0.92) : hsl(hue, 0.25, 0.11);
  const muted = ensureContrast(hue, 0.08, dark ? 0.66 : 0.42, raised, 4.6, !dark); // raised is the harder background (pills, segmented control, hover rows)
  const faint = dark ? hsl(hue, 0.06, 0.5) : hsl(hue, 0.06, 0.6);
  // accent: saturated, mid lightness; its text is white or near-black, whichever reads
  let accentL = dark ? 0.62 : 0.46;
  const accentS = 0.72;
  let accent = hsl(hue, accentS, accentL);
  // on light themes the filled button needs white text at >= 4.5; darken until it does
  if (!dark) { for (let i = 0; i < 20 && contrast("#ffffff", accent) < 4.5; i++) { accentL -= 0.02; accent = hsl(hue, accentS, accentL); } }
  const accentText = contrast("#ffffff", accent) >= contrast("#111318", accent) ? "#ffffff" : "#111318";
  const accentHover = hsl(hue, accentS, dark ? accentL + 0.06 : accentL - 0.07);
  const accentSoft = dark ? hsl(hue, 0.45, 0.2) : hsl(hue, 0.85, 0.94);
  const accentInk = ensureContrast(hue, 0.7, dark ? 0.75 : 0.36, accentSoft, 4.5, !dark); // accent-coloured text on the soft tint
  const sem = (h) => {
    const soft = dark ? hsl(h, 0.4, 0.17) : hsl(h, 0.8, 0.93);
    return { ink: ensureContrast(h, 0.65, dark ? 0.7 : 0.32, surface, 4.5, !dark), soft, dot: hsl(h, 0.7, dark ? 0.6 : 0.42), inkOnSoft: ensureContrast(h, 0.7, dark ? 0.78 : 0.3, soft, 4.5, !dark) };
  };
  const ok = sem(145), warn = sem(38), bad = sem(2), info = sem(215);
  return { bg, surface, raised, border, text, muted, faint, accent, accentText, accentHover, accentSoft, accentInk, ok, warn, bad, info, focus: accent };
}

export function resolveChoices(input = {}) {
  const category = ["saas-dashboard", "business-app", "mobile-app", "ai-command-center", "site"].includes(input.category) ? input.category : "other";
  const mood = MOODS[input.mood] ? input.mood : category === "ai-command-center" ? "technical" : category === "site" ? "warm" : "calm";
  const theme = ["light", "dark", "auto"].includes(input.theme) ? input.theme : category === "ai-command-center" || category === "saas-dashboard" ? "dark" : "light";
  const density = input.density === "dense" ? "dense" : input.density === "airy" ? "airy" : category === "mobile-app" || category === "site" ? "airy" : "comfortable";
  const hue = parseHue(input.hue, CATEGORY_HUES[category]);
  const name = String(input.name || "App").replace(/[<>"]/g, "").replace(/\*\//g, "").slice(0, 40).trim() || "App";
  const font = input.font === "serif-display" ? "serif-display" : input.font === "mono" ? "mono" : "system";
  return { name, category, mood, theme, density, hue, font };
}

export function tokensCss(choices) {
  const c = resolveChoices(choices);
  const m = MOODS[c.mood];
  const light = paletteFor({ hue: c.hue, dark: false, mood: c.mood });
  const dark = paletteFor({ hue: c.hue, dark: true, mood: c.mood });
  const body = c.density === "dense" ? 13 : c.density === "airy" ? 16 : 14;
  const scale = c.density === "dense" ? [11, 12, 13, 15, 18, 24, 30] : c.density === "airy" ? [13, 14, 16, 18, 22, 30, 40] : [12, 13, 14, 16, 20, 28, 36];
  const sp = c.density === "dense" ? [4, 6, 10, 14, 20, 28, 40] : c.density === "airy" ? [4, 8, 14, 20, 32, 48, 72] : [4, 8, 12, 16, 24, 32, 48];
  const control = c.density === "dense" ? 32 : c.density === "airy" ? 44 : 38;
  const fontStack = c.font === "serif-display" ? `Georgia, "Iowan Old Style", "Palatino Linotype", serif` : c.font === "mono" ? `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` : `system-ui, -apple-system, "Segoe UI", Roboto, Inter, sans-serif`;
  const vars = (p) => `  --bg:${p.bg};--surface:${p.surface};--raised:${p.raised};--border:${p.border};--text:${p.text};--muted:${p.muted};--faint:${p.faint};
  --accent:${p.accent};--accent-text:${p.accentText};--accent-hover:${p.accentHover};--accent-soft:${p.accentSoft};--accent-ink:${p.accentInk};--focus:${p.focus};
  --ok:${p.ok.ink};--ok-soft:${p.ok.soft};--ok-dot:${p.ok.dot};--ok-ink:${p.ok.inkOnSoft};--warn:${p.warn.ink};--warn-soft:${p.warn.soft};--warn-dot:${p.warn.dot};--warn-ink:${p.warn.inkOnSoft};
  --bad:${p.bad.ink};--bad-soft:${p.bad.soft};--bad-dot:${p.bad.dot};--bad-ink:${p.bad.inkOnSoft};--info:${p.info.ink};--info-soft:${p.info.soft};--info-dot:${p.info.dot};--info-ink:${p.info.inkOnSoft};`;
  const base = (p) => `${vars(p)}\n  color-scheme:${p === dark ? "dark" : "light"};`;
  const themeBlock = c.theme === "dark" ? `:root{\n${base(dark)}\n}` : c.theme === "light" ? `:root{\n${base(light)}\n}` : `:root{\n${base(light)}\n}\n@media (prefers-color-scheme:dark){:root{\n${base(dark)}\n}}\n:root[data-theme="dark"]{\n${base(dark)}\n}\n:root[data-theme="light"]{\n${base(light)}\n}`;
  return `/* ${c.name} design tokens — generated: category ${c.category}, mood ${c.mood}, theme ${c.theme}, density ${c.density}, hue ${c.hue}.
   Components only use these variables. Change a value here and the whole app follows. */
${themeBlock}
:root{
  --font:${fontStack};--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  --fs-xs:${scale[0]}px;--fs-sm:${scale[1]}px;--fs-md:${scale[2]}px;--fs-lg:${scale[3]}px;--fs-xl:${scale[4]}px;--fs-2xl:${scale[5]}px;--fs-3xl:${scale[6]}px;
  --fs-body:${body}px;--lh:1.5;--lh-tight:1.2;--w-title:${m.weightTitle};--letter-title:${m.letter};
  --s1:${sp[0]}px;--s2:${sp[1]}px;--s3:${sp[2]}px;--s4:${sp[3]}px;--s5:${sp[4]}px;--s6:${sp[5]}px;--s7:${sp[6]}px;
  --r:${m.radius[0]}px;--r-lg:${m.radius[1]}px;--r-pill:999px;--control:${control}px;--shadow:${m.shadow};--shadow-pop:0 12px 32px rgba(0,0,0,.18);
  --content-max:1360px;--sidebar:240px;--topbar:56px;--ease:cubic-bezier(.2,.7,.2,1);--t:160ms;
}
*,*::before,*::after{box-sizing:border-box}
[hidden]{display:none!important}
html{-webkit-text-size-adjust:100%}
body{margin:0;font:var(--fs-body)/var(--lh) var(--font);color:var(--text);background:var(--bg);font-variant-numeric:tabular-nums}
h1,h2,h3{margin:0;line-height:var(--lh-tight);font-weight:var(--w-title);letter-spacing:var(--letter-title)}
h1{font-size:var(--fs-2xl)}h2{font-size:var(--fs-xl)}h3{font-size:var(--fs-lg)}
p{margin:0 0 var(--s3)}a{color:var(--accent-ink);text-decoration:none}a:hover{text-decoration:underline}
small{font-size:var(--fs-sm)}small,.muted{color:var(--muted)}.faint{color:var(--faint)}.mono{font-family:var(--mono)}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
@media (max-width:640px){:root{--control:44px}}
`;
}

export function componentsCss() {
  return `/* Components — every value comes from tokens.css. Add classes here, never raw colours in pages. */
/* layout */
.shell{display:grid;grid-template-columns:var(--sidebar) minmax(0,1fr);grid-template-rows:var(--topbar) 1fr;min-height:100dvh}
.shell>.side{grid-row:1/3;padding:var(--s4) var(--s3);border-right:1px solid var(--border);background:var(--surface);display:flex;flex-direction:column;gap:var(--s1)}
.shell>.top{display:flex;align-items:center;gap:var(--s3);padding:0 var(--s5);border-bottom:1px solid var(--border);background:var(--surface)}
.shell>.content{padding:var(--s5);max-width:var(--content-max);width:100%;min-width:0}
.brand{display:flex;align-items:center;gap:var(--s2);font-weight:700;font-size:var(--fs-lg);padding:var(--s2) var(--s3) var(--s4)}
.brand i{width:22px;height:22px;border-radius:7px;background:var(--accent);display:inline-block}
.nav a{display:flex;align-items:center;gap:var(--s2);padding:var(--s2) var(--s3);border-radius:var(--r);color:var(--muted);font-weight:500}
.nav a:hover{background:var(--raised);text-decoration:none}.nav a.on{background:var(--raised);color:var(--text);font-weight:600}
.topbar{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:space-between;gap:var(--s3);height:var(--topbar);padding:0 var(--s4);background:var(--surface);border-bottom:1px solid var(--border)}
.page{max-width:var(--content-max);margin:0 auto;padding:var(--s5) var(--s4)}
.page-head{display:flex;align-items:flex-end;justify-content:space-between;gap:var(--s3);margin-bottom:var(--s5)}
.page-head .sub{color:var(--muted);margin-top:var(--s1)}
.grid{display:grid;gap:var(--s4);grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.kpis{display:grid;gap:var(--s4);grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-bottom:var(--s5)}
.split{display:grid;grid-template-columns:340px 1fr;gap:var(--s4)}
.row{display:flex;align-items:center;gap:var(--s2)}.row.between{justify-content:space-between}.row.end{justify-content:flex-end}.wrap{flex-wrap:wrap}
.stack{display:grid;gap:var(--s3)}
.shell>.top .input{flex:1;min-width:0;width:auto}
@media (max-width:900px){.wide-only{display:none!important}.shell{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto 1fr}.shell>.top{height:auto;min-height:var(--topbar);flex-wrap:wrap;padding:var(--s2) var(--s3)}.shell>.top .input{flex:1 1 160px}.shell>.side{grid-row:auto;flex-direction:row;flex-wrap:nowrap;align-items:center;gap:var(--s2);overflow-x:auto;border-right:0;border-bottom:1px solid var(--border);padding:var(--s2)}.shell>.side .nav{display:flex;flex-direction:row;flex-wrap:nowrap;gap:var(--s1);flex:1}.shell>.side .nav a{white-space:nowrap}.brand{padding:var(--s1) var(--s2);white-space:nowrap}.split{grid-template-columns:1fr}}
@media (max-width:640px){.shell>.top,.topbar{padding:0 var(--s3)}.shell>.content,.page{padding:var(--s4) var(--s3)}.page-head{flex-direction:column;align-items:flex-start}h1{font-size:var(--fs-xl)}.kpis{grid-template-columns:1fr 1fr;gap:var(--s2)}.kpi{min-height:0;padding:var(--s3)}.kpi .value{font-size:var(--fs-xl)}.kpi .delta span{display:none}}
/* surfaces */
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);padding:var(--s4);box-shadow:var(--shadow)}
.card>header{display:flex;align-items:center;justify-content:space-between;gap:var(--s3);margin-bottom:var(--s3)}
.card>header h3{font-size:var(--fs-lg)}.card .meta{font-size:var(--fs-sm);color:var(--muted)}
.kpi{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);padding:var(--s4);display:grid;gap:var(--s1);min-height:104px;box-shadow:var(--shadow)}
.kpi .label{font-size:var(--fs-xs);letter-spacing:.05em;text-transform:uppercase;color:var(--muted);font-weight:600}
.kpi .value{font-size:var(--fs-2xl);font-weight:700;line-height:1.1}
.kpi .delta{font-size:var(--fs-sm);font-weight:600;display:inline-flex;gap:var(--s1);align-items:center}.kpi .delta span{color:var(--muted);font-weight:400}
.kpi .delta.up{color:var(--ok)}.kpi .delta.down{color:var(--bad)}
/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:var(--s2);height:var(--control);padding:0 var(--s4);border-radius:var(--r);border:1px solid var(--border);background:var(--surface);color:var(--text);font:inherit;font-weight:600;cursor:pointer;white-space:nowrap;transition:background var(--t) var(--ease),border-color var(--t) var(--ease)}
.btn:hover{background:var(--raised);text-decoration:none}.btn:active{transform:translateY(1px)}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-text)}.btn.primary:hover{background:var(--accent-hover);border-color:var(--accent-hover)}
.btn.ghost{border-color:transparent;background:transparent}.btn.ghost:hover{background:var(--raised)}
.btn.danger{color:var(--bad);border-color:var(--bad)}.btn.danger.primary{background:var(--bad);border-color:var(--bad);color:var(--surface)}
.btn.sm{height:calc(var(--control) - 8px);padding:0 var(--s3);font-size:var(--fs-sm)}.btn.block{width:100%}
.btn:disabled{opacity:.5;cursor:not-allowed}
.icon-btn{width:var(--control);padding:0}
/* pills, badges */
.pill{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 10px;border-radius:var(--r-pill);font-size:var(--fs-xs);font-weight:600;background:var(--raised);color:var(--muted);white-space:nowrap}
.pill::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.pill.ok{background:var(--ok-soft);color:var(--ok-ink)}.pill.ok::before{background:var(--ok-dot)}
.pill.warn{background:var(--warn-soft);color:var(--warn-ink)}.pill.warn::before{background:var(--warn-dot)}
.pill.bad{background:var(--bad-soft);color:var(--bad-ink)}.pill.bad::before{background:var(--bad-dot)}
.pill.info{background:var(--info-soft);color:var(--info-ink)}.pill.info::before{background:var(--info-dot)}
.pill.accent{background:var(--accent-soft);color:var(--accent-ink)}.pill.accent::before{background:var(--accent)}
.pill.plain::before{display:none}
.badge{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:var(--r-pill);background:var(--accent);color:var(--accent-text);font-size:var(--fs-xs);font-weight:700}
.chip{display:inline-flex;align-items:center;gap:6px;padding:3px 8px 3px 10px;border-radius:var(--r-pill);background:var(--accent-soft);color:var(--accent-ink);font-size:var(--fs-xs);font-weight:600}
.chip button{border:0;background:transparent;color:inherit;cursor:pointer;font:inherit;line-height:1;min-width:24px;min-height:24px;margin:-4px -6px -4px 0;border-radius:50%}.chip button:hover{background:rgba(0,0,0,.08)}
/* forms */
.field{display:grid;gap:6px}
.field label{font-size:var(--fs-sm);font-weight:600}
.input,.field input,.field select,.field textarea{height:var(--control);padding:0 var(--s3);border:1px solid var(--border);border-radius:var(--r);background:var(--surface);color:var(--text);font:inherit;width:100%;transition:border-color var(--t) var(--ease)}
.field textarea{height:auto;min-height:96px;padding:var(--s2) var(--s3);resize:vertical}
.field input:focus-visible,.field select:focus-visible,.field textarea:focus-visible,.input:focus-visible{outline:2px solid var(--focus);outline-offset:1px;border-color:var(--accent)}
.field .help{font-size:var(--fs-xs);color:var(--muted)}
.field.err input,.field.err select,.field.err textarea{border-color:var(--bad)}.field.err .help{color:var(--bad)}
.form{display:grid;gap:var(--s4);max-width:560px}.form .two{display:grid;gap:var(--s3);grid-template-columns:1fr 1fr}
.form .actions{display:flex;gap:var(--s2);justify-content:flex-end;padding-top:var(--s2)}
@media (max-width:640px){.form .two{grid-template-columns:1fr}.form .actions .btn{flex:1}}
/* toolbar */
.toolbar{display:flex;gap:var(--s2);align-items:center;flex-wrap:wrap;margin-bottom:var(--s3)}
.toolbar .input{flex:1;min-width:140px;width:auto}.toolbar select.input{width:auto;flex:none}
.toolbar .count{margin-left:auto;font-size:var(--fs-sm);color:var(--muted)}
.chips{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:var(--s2) 0 var(--s3);font-size:var(--fs-xs)}.chips a,.chips .link{display:inline-flex;align-items:center;min-height:24px;padding:0 6px;border-radius:var(--r)}
/* segmented */
.seg{display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:3px;border-radius:calc(var(--r) + 2px);background:var(--raised)}
.seg button{height:calc(var(--control) - 6px);padding:0 var(--s3);border:0;border-radius:var(--r);background:transparent;color:var(--muted);font:inherit;font-weight:600;cursor:pointer}
.seg button.on{background:var(--surface);color:var(--text);box-shadow:0 1px 2px rgba(0,0,0,.10)}
/* tables */
.tbl-wrap{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);overflow:auto;box-shadow:var(--shadow)}
.tbl{width:100%;border-collapse:collapse;font-size:var(--fs-md)}
.tbl th{text-align:left;font-size:var(--fs-xs);letter-spacing:.04em;text-transform:uppercase;color:var(--muted);font-weight:600;padding:var(--s3) var(--s3);border-bottom:1px solid var(--border);position:sticky;top:0;background:var(--surface);white-space:nowrap}
.tbl td{padding:var(--s3);border-bottom:1px solid var(--border);vertical-align:middle;white-space:nowrap}.tbl td.wrap{white-space:normal;min-width:10em;overflow-wrap:anywhere}.tbl td.email{min-width:14em;overflow-wrap:normal;word-break:keep-all} /* an email breaks only at the <wbr> after its @ */
.tbl tbody tr:last-child td{border-bottom:0}.tbl tbody tr:hover td{background:var(--raised)}
.tbl .num,.tbl th.num{text-align:right}.tbl .actions{text-align:right;white-space:nowrap}
.tbl .primary-cell{font-weight:600}
@media (max-width:1279px){.tbl .lo{display:none}} /* low-value columns leave first; the cards under 640px show every field again */
@media (max-width:640px){.tbl thead{display:none}.tbl tr{display:grid;grid-template-columns:1fr 1fr;gap:var(--s1) var(--s3);padding:var(--s3);border-bottom:1px solid var(--border)}
  .tbl td,.tbl td.lo{display:block;padding:0;border:0;white-space:normal}.tbl td[data-l]::before{content:attr(data-l);display:block;font-size:var(--fs-xs);color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
  .tbl td.num{text-align:left}.tbl td.primary-cell{grid-column:1/-1;font-size:var(--fs-lg)}.tbl td.actions{grid-column:1/-1;text-align:left}}
.pager{display:flex;align-items:center;justify-content:space-between;padding:var(--s2) var(--s3);font-size:var(--fs-sm);color:var(--muted)}.pager .row{gap:6px}
/* list rows (phone-friendly) */
.list{display:grid;background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);overflow:hidden}
.list .item{display:grid;grid-template-columns:40px 1fr auto;align-items:center;gap:var(--s3);min-height:56px;padding:var(--s2) var(--s4);border-bottom:1px solid var(--border);color:inherit}
.list .item:last-child{border-bottom:0}.list .item:hover{background:var(--raised);text-decoration:none}
.list .ic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent-ink);font-weight:700}
.list .txt{display:grid}.list .txt small{color:var(--muted)}.list .amt{font-weight:600}
/* progress, bars */
.prog .row{justify-content:space-between;font-size:var(--fs-sm);margin-bottom:6px}
.track{height:6px;border-radius:3px;background:var(--raised);overflow:hidden}.track i{display:block;height:100%;background:var(--accent);border-radius:3px;transition:width .25s var(--ease)}
.bars{display:grid;gap:10px}.bar{display:grid;grid-template-columns:90px 1fr 48px;align-items:center;gap:10px;font-size:var(--fs-sm)}
.bar i{height:8px;border-radius:4px;background:var(--raised);position:relative;overflow:hidden}.bar i::after{content:"";position:absolute;inset:0;width:var(--v,0%);background:var(--accent);border-radius:4px}
.bar b{text-align:right}
/* states */
.empty{display:grid;justify-items:center;text-align:center;gap:var(--s2);padding:var(--s7) var(--s4);color:var(--muted)}
.empty .ico{width:48px;height:48px;border-radius:14px;background:var(--raised);display:grid;place-items:center;font-size:22px}
.empty h3{color:var(--text)}.empty p{max-width:360px;margin:0 0 var(--s2)}
.sk{display:inline-block;height:12px;border-radius:6px;background:linear-gradient(90deg,var(--raised) 25%,var(--border) 50%,var(--raised) 75%);background-size:200% 100%;animation:sk 1.2s infinite}
@keyframes sk{to{background-position:-200% 0}}
.alert{padding:var(--s2) var(--s3);border-radius:var(--r);font-size:var(--fs-sm);border:1px solid transparent}
.alert.info{background:var(--info-soft);color:var(--info-ink)}.alert.warn{background:var(--warn-soft);color:var(--warn-ink)}.alert.bad{background:var(--bad-soft);color:var(--bad-ink)}.alert.ok{background:var(--ok-soft);color:var(--ok-ink)}
.toast{position:fixed;left:50%;bottom:calc(var(--s5) + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;gap:var(--s3);align-items:center;padding:10px 14px;border-radius:var(--r);background:#1b222b;color:#fff;font-size:var(--fs-sm);box-shadow:var(--shadow-pop);z-index:50}
.toast .btn{color:#9cc7ff;border:0;background:transparent;height:auto;padding:0}
dialog.dlg{border:0;border-radius:var(--r-lg);padding:var(--s5);width:min(92vw,460px);background:var(--surface);color:var(--text);box-shadow:var(--shadow-pop)}
dialog.dlg::backdrop{background:rgba(0,0,0,.45)}dialog.dlg h2{margin-bottom:var(--s1)}dialog.dlg p{color:var(--muted);margin-bottom:var(--s4)}
@media (max-width:640px){dialog.dlg{width:100vw;max-width:none;margin:auto 0 0;border-radius:var(--r-lg) var(--r-lg) 0 0}}
/* phone tab bar */
.tabs{position:fixed;left:0;right:0;bottom:0;display:grid;grid-auto-flow:column;height:calc(56px + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);background:var(--surface);border-top:1px solid var(--border);z-index:20}
.tabs a{display:grid;justify-items:center;align-content:center;gap:2px;font-size:11px;color:var(--muted)}.tabs a i{font-style:normal;font-size:20px}.tabs a.on{color:var(--accent-ink)}
.has-tabs{padding-bottom:calc(72px + env(safe-area-inset-bottom))}
/* misc */
.avatar{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent-ink);font-size:var(--fs-xs);font-weight:700}
.divider{height:1px;background:var(--border);margin:var(--s4) 0}
.props{display:grid;grid-template-columns:auto 1fr;gap:var(--s2) var(--s4);margin:0;font-size:var(--fs-md)}.props dt{color:var(--muted)}.props dd{margin:0;text-align:right}
.feed{margin:0;padding:var(--s3);height:280px;overflow:auto;border-radius:var(--r);background:#0b0f14;color:#d6dde6;font:12px/1.6 var(--mono);white-space:pre-wrap}.feed .t{color:#7c8794}.feed .err{color:#f87171;font-weight:700;font-style:normal}
`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** The preview page: every component with sample content, in the app's own shell, so a look grades the system itself. */
export function previewHtml(choices) {
  const c = resolveChoices(choices);
  const n = esc(c.name);
  const money = (v) => `$${v.toLocaleString("en-US")}`;
  const rows = [["Acme Co.", "Growth", 1240, "ok", "Paid", "Dec 18, 2026"], ["Northwind", "Starter", 240, "warn", "Trial", "Dec 22, 2026"], ["Globex", "Enterprise", 8900, "ok", "Paid", "Dec 20, 2026"], ["Initech", "Growth", 1240, "bad", "Overdue", "Nov 30, 2026"], ["Umbrella", "Starter", 240, "info", "New", "Dec 28, 2026"]];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${n} — design system preview</title>
<link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="components.css">
<style>.demo-section{margin-bottom:var(--s6)}.demo-section>h2{margin-bottom:var(--s3)}.swatches{display:grid;gap:var(--s2);grid-template-columns:repeat(auto-fit,minmax(110px,1fr))}.sw{border-radius:var(--r);border:1px solid var(--border);overflow:hidden;font-size:var(--fs-xs)}.sw i{display:block;height:40px}.sw span{display:block;padding:6px 8px;background:var(--surface)}.type-row{display:grid;gap:var(--s1)}.t-h1{font-size:var(--fs-2xl);font-weight:var(--w-title);line-height:var(--lh-tight)}</style>
</head><body>
<div class="shell">
  <nav class="side"><div class="brand"><i></i>${n}</div><div class="nav"><a class="on" href="#">Overview</a><a href="#">Customers</a><a href="#">Reports</a><a href="#">Settings</a></div></nav>
  <header class="top"><input class="input" placeholder="Search…" aria-label="Search"><span class="row" style="margin-left:auto"><button class="btn">Export</button><button class="btn primary">New customer</button></span></header>
  <main class="content">
    <div class="page-head"><div><h1>Design system preview</h1><div class="sub">${esc(c.category)} · ${esc(c.mood)} · ${esc(c.theme)} · ${esc(c.density)} · hue ${c.hue}</div></div><div class="seg" role="tablist"><button class="on">Week</button><button>Month</button><button>Year</button></div></div>

    <section class="demo-section"><div class="kpis">
      <div class="kpi"><div class="label">Total revenue</div><div class="value">${money(248320)}</div><div class="delta up">▲ 12.4% <span>vs last 30 days</span></div></div>
      <div class="kpi"><div class="label">Active customers</div><div class="value">12,840</div><div class="delta up">▲ 3.1% <span>vs last 30 days</span></div></div>
      <div class="kpi"><div class="label">Conversion</div><div class="value">3.8%</div><div class="delta down">▼ 0.4 pt <span>vs last 30 days</span></div></div>
      <div class="kpi"><div class="label">Avg. order</div><div class="value">${money(72)}.40</div><div class="delta up">▲ 1.9% <span>vs last 30 days</span></div></div>
    </div></section>

    <section class="demo-section"><h2>Table</h2>
      <div class="toolbar"><input class="input" placeholder="Search customers…" aria-label="Search customers"><select class="input" aria-label="Plan"><option>All plans</option></select><button class="btn">Filter</button><span class="count">5 of 142</span></div>
      <div class="chips"><span class="chip">Status: Paid <button aria-label="Remove">×</button></span><a href="#">Clear all</a></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Customer</th><th>Plan</th><th class="num">Amount</th><th>Status</th><th>Last invoice</th><th class="actions"></th></tr></thead><tbody>
      ${rows.map(([a, b, v, k, s, d]) => `<tr><td class="primary-cell" data-l="Customer">${a}</td><td data-l="Plan">${b}</td><td class="num" data-l="Amount">${money(v)}.00</td><td data-l="Status"><span class="pill ${k}">${s}</span></td><td data-l="Last invoice">${d}</td><td class="actions"><button class="btn ghost sm">Open</button></td></tr>`).join("\n      ")}
      </tbody></table><div class="pager"><span>5 of 142</span><span class="row"><button class="btn sm" disabled>Previous</button><button class="btn sm">Next</button></span></div></div>
    </section>

    <section class="demo-section grid">
      <div class="card"><header><h3>Form</h3><span class="meta">validation</span></header>
        <form class="form" onsubmit="return false">
          <div class="two"><div class="field"><label for="f1">Name</label><input id="f1" value="Jane Doe"></div><div class="field"><label for="f2">Plan</label><select id="f2"><option>Growth</option><option>Starter</option></select></div></div>
          <div class="field err"><label for="f3">Email</label><input id="f3" value="jane@"><p class="help">Enter an address like name@example.com</p></div>
          <div class="field"><label for="f4">Notes</label><textarea id="f4" placeholder="Optional"></textarea><p class="help">Visible to your team only.</p></div>
          <div class="actions"><button class="btn" type="button">Cancel</button><button class="btn primary" type="submit">Save changes</button></div>
        </form></div>
      <div class="stack">
        <div class="card"><header><h3>Buttons & pills</h3></header><div class="row wrap"><button class="btn primary">Primary</button><button class="btn">Secondary</button><button class="btn ghost">Ghost</button><button class="btn danger">Delete</button><button class="btn" disabled>Disabled</button></div>
          <div class="divider"></div><div class="row wrap"><span class="pill ok">Active</span><span class="pill warn">Pending</span><span class="pill bad">Failed</span><span class="pill info">New</span><span class="pill accent">Featured</span><span class="pill plain">Draft</span><span class="badge">3</span></div></div>
        <div class="card"><header><h3>Traffic</h3><span class="meta">this week</span></header><div class="bars"><div class="bar" style="--v:52%"><span>Organic</span><i></i><b>52%</b></div><div class="bar" style="--v:26%"><span>Paid</span><i></i><b>26%</b></div><div class="bar" style="--v:14%"><span>Direct</span><i></i><b>14%</b></div><div class="bar" style="--v:8%"><span>Referral</span><i></i><b>8%</b></div></div></div>
        <div class="card"><header><h3>Progress</h3></header><div class="prog"><div class="row"><span>Import · 1,204 rows</span><b>72%</b></div><div class="track"><i style="width:72%"></i></div></div></div>
      </div>
    </section>

    <section class="demo-section grid">
      <div class="card"><header><h3>List</h3></header><div class="list"><a class="item" href="#"><span class="ic">AC</span><span class="txt"><b>Acme Co.</b><small>Growth · renewed yesterday</small></span><span class="amt">${money(1240)}</span></a><a class="item" href="#"><span class="ic">NW</span><span class="txt"><b>Northwind</b><small>Starter · trial ends Fri</small></span><span class="amt">${money(240)}</span></a></div></div>
      <div class="card"><div class="empty"><div class="ico">📂</div><h3>No reports yet</h3><p>Reports you schedule will show up here with their last run and status.</p><button class="btn primary">+ Schedule a report</button></div></div>
      <div class="card"><header><h3>States</h3></header><div class="stack"><div class="alert info"><b>Heads up:</b> imports pause during maintenance tonight.</div><div class="alert warn"><b>Trial ends in 3 days.</b> Add a payment method to keep your data.</div><div class="alert bad"><b>Couldn't save.</b> Check your connection and try again.</div><div class="row"><span class="sk" style="width:40%"></span><span class="sk" style="width:20%"></span><span class="sk" style="width:15%"></span></div></div></div>
    </section>

    <section class="demo-section"><h2>Tokens</h2>
      <div class="swatches">${["bg", "surface", "raised", "text", "muted", "accent", "accent-soft", "ok-soft", "warn-soft", "bad-soft", "info-soft"].map((k) => `<div class="sw"><i class="swatch" style="background:var(--${k})"></i><span>--${k}</span></div>`).join("")}</div>
      <div class="divider"></div>
      <div class="type-row"><div class="t-h1">Heading one · ${n}</div><h2>Heading two</h2><h3>Heading three</h3><p>Body text at the base size, line height 1.5, comfortable to read. <a href="#">A link</a>.</p><small>Small muted text for meta information.</small></div>
    </section>
  </main>
</div>
</body></html>
`;
}

/** The contrast report: every text/background pair the system uses, with its ratio and pass/fail. */
export function contrastReport(choices) {
  const c = resolveChoices(choices);
  const out = [];
  for (const dark of c.theme === "dark" ? [true] : c.theme === "light" ? [false] : [false, true]) {
    const p = paletteFor({ hue: c.hue, dark, mood: c.mood });
    const pairs = [["text on surface", p.text, p.surface], ["text on bg", p.text, p.bg], ["muted on surface", p.muted, p.surface], ["muted on raised (pills, seg)", p.muted, p.raised], ["accent text on accent", p.accentText, p.accent], ["accent ink on accent-soft", p.accentInk, p.accentSoft], ["accent ink on surface (links)", p.accentInk, p.surface], ["ok ink on ok-soft", p.ok.inkOnSoft, p.ok.soft], ["warn ink on warn-soft", p.warn.inkOnSoft, p.warn.soft], ["bad ink on bad-soft", p.bad.inkOnSoft, p.bad.soft], ["info ink on info-soft", p.info.inkOnSoft, p.info.soft], ["ok on surface", p.ok.ink, p.surface], ["bad on surface", p.bad.ink, p.surface], ["surface on bad (danger button)", p.surface, p.bad.ink]];
    for (const [what, fg, bg] of pairs) { const r = contrast(fg, bg); out.push({ theme: dark ? "dark" : "light", what, fg, bg, ratio: Math.round(r * 100) / 100, pass: r >= 4.5 }); }
  }
  return out;
}

/** Generate everything in memory. */
export function generateDesignSystem(input = {}) {
  const choices = resolveChoices(input);
  const report = contrastReport(choices);
  return { choices, files: { "tokens.css": tokensCss(choices), "components.css": componentsCss(), "preview.html": previewHtml(choices), "README.md": readme(choices, report) }, contrast: report };
}

function readme(c, report) {
  const fails = report.filter((r) => !r.pass);
  return `# ${c.name} design system

Generated: category **${c.category}**, mood **${c.mood}**, theme **${c.theme}**, density **${c.density}**, brand hue **${c.hue}**, font **${c.font}**.

## Use it
1. In every page: \`<link rel="stylesheet" href="design/tokens.css"><link rel="stylesheet" href="design/components.css">\`
2. Build screens from the classes in components.css (\`.shell .side .top .content\`, \`.kpi\`, \`.card\`, \`.btn.primary\`, \`.pill.ok\`, \`.field\`, \`.tbl\` with \`data-l\` on each td, \`.toolbar\`, \`.seg\`, \`.list .item\`, \`.empty\`, \`.alert\`, \`.toast\`, \`dialog.dlg\`, \`.tabs\`).
3. Never write a raw colour, font size or radius in a page: use \`var(--accent)\`, \`var(--fs-lg)\`, \`var(--r)\`. Add a new component to components.css, not to a page.
4. Open preview.html to see every component; look_at_page it on desktop and phone.

## Contrast (WCAG 4.5:1 for text)
${report.map((r) => `- ${r.theme} · ${r.what}: ${r.ratio} ${r.pass ? "✓" : "✗"}`).join("\n")}
${fails.length ? `\n${fails.length} pair(s) below 4.5 — avoid those combinations for body text.` : "\nAll text pairs pass."}
`;
}

/** Write the system into <folder>/design/. Returns { dir, files: [names], contrast, choices }. */
export function writeDesignSystem(folder, input = {}) {
  const dir = path.join(folder, "design");
  const g = generateDesignSystem(input);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(g.files)) fs.writeFileSync(path.join(dir, name), text);
  return { dir, files: Object.keys(g.files), contents: g.files, contrast: g.contrast, choices: g.choices };
}

export const MAKE_DESIGN_SYSTEM_TOOL = {
  type: "function",
  function: {
    name: "make_design_system",
    description:
      "Generate a complete, consistent design system for an app BEFORE building its screens: tokens.css (tinted neutrals, accent with hover/soft, semantic colours, type scale, spacing, radii — contrast checked by the WCAG formula), components.css (app shell, KPI tile, card, buttons, pills, fields, responsive table, toolbar, segmented control, list, progress, empty/alert/toast/dialog, phone tab bar) and preview.html showing all of it. Written to <folder>/design/. Then look_at_page the preview, link both CSS files in every page and build only with the classes and variables — no raw colours or sizes in pages. Use a different mood/theme/density per design concept to make concepts genuinely different.",
    parameters: {
      type: "object",
      properties: {
        folder: { type: "string", description: "The project folder (the system goes in <folder>/design/)." },
        name: { type: "string", description: "The app's name, shown in the preview." },
        category: { type: "string", enum: ["saas-dashboard", "business-app", "mobile-app", "ai-command-center", "site", "other"] },
        mood: { type: "string", enum: ["calm", "bold", "warm", "technical"], description: "calm = soft radii, quiet; bold = tighter radii, stronger shadows; warm = rounder, friendlier; technical = square, dense, no shadows." },
        theme: { type: "string", enum: ["light", "dark", "auto"], description: "auto follows the device and supports data-theme on <html>." },
        density: { type: "string", enum: ["dense", "comfortable", "airy"], description: "dense = pro tools; airy = phones and sites." },
        hue: { type: "string", description: "Brand hue: a colour name (blue, green, orange, violet…), a number 0–360, or a hex like #2563eb. Default fits the category." },
        font: { type: "string", enum: ["system", "serif-display", "mono"] },
      },
      required: ["folder", "name"],
    },
  },
};

/** The tool handler. `resolve(path)` turns the model's path into the local one. Never throws. */
export function makeDesignSystem(args = {}, { resolve = (p) => p, onFileChange } = {}) {
  try {
    if (typeof args.folder !== "string" || !args.folder.trim()) return "error: folder is required";
    const folder = resolve(args.folder);
    const r = writeDesignSystem(folder, args);
    // the "What changed" panel sees the files like a write_file would
    if (typeof onFileChange === "function") for (const f of r.files) { const full = path.join(r.dir, f); try { onFileChange({ path: full, file: full, before: "", after: r.contents[f] }); } catch { /* the panel is a bonus */ } }
    const fails = r.contrast.filter((x) => !x.pass);
    const c = r.choices;
    return [
      `DESIGN SYSTEM WRITTEN to ${r.dir}: ${r.files.join(", ")}.`,
      `Choices: ${c.category} · mood ${c.mood} · theme ${c.theme} · density ${c.density} · hue ${c.hue} · font ${c.font}.`,
      `Contrast: ${r.contrast.length - fails.length}/${r.contrast.length} text pairs pass 4.5:1${fails.length ? ` (below: ${fails.map((x) => `${x.theme} ${x.what} ${x.ratio}`).join("; ")})` : ""}.`,
      `Next: look_at_page ${path.join(r.dir, "preview.html")} (desktop, and phone if it matters) to see the system; then in every page add <link rel="stylesheet" href="design/tokens.css"><link rel="stylesheet" href="design/components.css"> (adjust the relative path) and build with the classes: .shell/.side/.top/.content or .topbar+.page, .kpis>.kpi, .card, .btn.primary, .pill.ok|warn|bad|info (the pill draws its own dot: put only the word inside), .field, .toolbar, .tbl (data-l on each td for phones; td.wrap for long text), .seg, .list>.item, .empty, .alert, .toast, dialog.dlg, .tabs. Do NOT redefine these classes in your own css (no .shell/.nav/.kpis/.btn rules of your own — add a new class instead) and no raw colours, font sizes or radii anywhere — only var(--…). Read ${path.join(r.dir, "README.md")} for the full list.`,
    ].join("\n");
  } catch (e) {
    return `error: could not write the design system: ${String(e?.message || e).slice(0, 160)}`;
  }
}
