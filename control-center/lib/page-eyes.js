/**
 * look_at_page: the assistant's eyes (Michael, 2026-12-22: "start with the eyes").
 *
 * He opens a page he built (a folder with index.html, an .html file, or a URL such as his dev server) in a real headless
 * browser on this PC, optionally clicks and types first, and gets back:
 *   - a SCREENSHOT, saved as a chat file so Michael sees it in the chat and a vision model can look at it,
 *   - every uncaught error and console.error the page produced while loading and during the steps,
 *   - every image, script or stylesheet that failed to load,
 *   - LAYOUT PROBLEMS a person would notice: things wider than the screen, text too small to read, text the same colour
 *     as its background, broken images, buttons with no size, elements pushed off the top or left,
 *   - the text on the page and the title,
 * as desktop (1100x800), phone (390x844) or tall (1100x2400).
 *
 * How: one headless Chrome run per look (about a second). The browser is found in this order: PAGE_BROWSER /
 * MORTY_PAGE_BROWSER, a Linux chrome or chromium, then Windows Chrome or Edge reached from WSL (the page folder is
 * copied to the Windows temp folder so that browser can read it; a URL is opened as is). For a folder or file the report
 * script is put FIRST in the page, so even errors during load are caught. For a URL nothing can be injected, so only
 * the screenshot, the title and the text come back and the report says so.
 *
 * It reports what it saw. It never says the page is right beyond what it checked.
 */
import { LINT_SCRIPT, formatDesignLint, lintFindings, lintMode, lintSources } from "./design-lint.js";
import { measuredFacts } from "./design-compare.js";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { designCheck } from "./design-compare.js";

export const DEVICES = Object.freeze({
  desktop: { width: 1100, height: 800 },
  phone: { width: 390, height: 844 },
  tall: { width: 1100, height: 2400 },
});
export const LOOK_MAX_STEPS = 30;
const LOOK_TIMEOUT_MS = 45_000;
const MAX_COPY_BYTES = 30_000_000;
const SKIP_DIRS = new Set(["node_modules", ".git", ".next", ".cache"]); // dist/ and build/ stay: pages often load ./dist/app.js
const STEP_KINDS = ["click", "type", "select", "wait"];
const TEXT_MAX = 2500;

const run = (cmd, args, opts = {}) =>
  new Promise((resolve) => {
    execFile(cmd, args, { encoding: "utf8", maxBuffer: 30_000_000, ...opts }, (err, stdout, stderr) =>
      resolve({ ok: !err, stdout: String(stdout || ""), stderr: String(stderr || ""), timedOut: !!(err && err.killed) }),
    );
  });

export function candidateBrowsers(env = process.env) {
  const out = [];
  for (const k of ["PAGE_BROWSER", "MORTY_PAGE_BROWSER", "RICK_PAGE_BROWSER"]) if (env[k]) out.push({ cmd: env[k], windows: /\.exe$/i.test(env[k]) });
  for (const c of ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"]) out.push({ cmd: c, windows: false });
  for (const c of ["/mnt/c/Program Files/Google/Chrome/Application/chrome.exe", "/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"]) out.push({ cmd: c, windows: true });
  return out.filter((c) => fs.existsSync(c.cmd));
}

let windowsTemp;
async function workRoot(windows) {
  if (!windows) return os.tmpdir();
  if (windowsTemp !== undefined) return windowsTemp;
  const r = await run("cmd.exe", ["/c", "echo %TEMP%"], { cwd: "/mnt/c", timeout: 10_000 });
  const m = /^([A-Za-z]):\\(.*)$/.exec((r.stdout.trim().split(/\r?\n/)[0] || "").trim());
  const p = m ? `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}` : null;
  // only a found folder is remembered: one slow interop start must not disable the eyes until the next restart
  if (p && fs.existsSync(p)) windowsTemp = p;
  return p && fs.existsSync(p) ? p : null;
}

async function toBrowserPath(p, windows) {
  if (!windows) return p;
  const r = await run("wslpath", ["-w", p], { timeout: 10_000 });
  return r.stdout.trim() || p;
}

function copyProject(src, dest) {
  let bytes = 0;
  const walk = (from, to) => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if (SKIP_DIRS.has(e.name) || e.isSymbolicLink()) continue;
      const f = path.join(from, e.name);
      const t = path.join(to, e.name);
      if (e.isDirectory()) {
        const bad = walk(f, t);
        if (bad) return bad;
      } else if (e.isFile()) {
        bytes += fs.statSync(f).size;
        if (bytes > MAX_COPY_BYTES) return "the folder is too large to open (over 30 MB)";
        fs.copyFileSync(f, t);
      }
    }
    return null;
  };
  return walk(src, dest);
}

/** Checks the steps the model sent (click / type+into / select+in / wait). Returns { ok, steps } or { ok: false, reason }. */
export function readSteps(raw) {
  if (raw == null || raw === "") return { ok: true, steps: [] };
  let list = raw;
  if (typeof list === "string") {
    try { list = JSON.parse(list); } catch { return { ok: false, reason: "steps is not valid JSON" }; }
  }
  if (!Array.isArray(list)) return { ok: false, reason: 'steps must be a list like [{"type":"2","into":"#a"},{"click":"Add"},{"wait":500}]' };
  const steps = list.slice(0, LOOK_MAX_STEPS).filter((s) => s && typeof s === "object" && !Array.isArray(s));
  const odd = steps.find((s) => !STEP_KINDS.some((k) => k in s));
  if (odd) return { ok: false, reason: `a step is not click, type, select or wait: ${JSON.stringify(odd).slice(0, 100)}` };
  return { ok: true, steps };
}

/** Runs INSIDE the page, first thing. __STEPS__ is replaced by the steps as JSON. Leaves <pre id="__eyes"> with the report. */
const PAGE_SCRIPT = String.raw`
(function(){
  var STEPS=__STEPS__;
  var out={errors:[],failedLoads:[],issues:[],stepFailures:[],done:false};
  function add(list,s){ if(list.length<12) list.push(String(s).slice(0,200)); }
  window.addEventListener('error',function(e){
    var t=e&&e.target;
    if(t&&t!==window&&t.tagName){ add(out.failedLoads,(t.tagName.toLowerCase())+' '+(t.src||t.href||'')); return; }
    add(out.errors,'uncaught: '+String(e&&e.message||'error'));
  },true);
  window.addEventListener('unhandledrejection',function(e){ add(out.errors,'unhandled promise: '+String(e&&e.reason&&(e.reason.message||e.reason)||'rejection')); });
  var oe=console.error; console.error=function(){ add(out.errors,'console.error: '+[].slice.call(arguments).map(function(a){ return a&&a.message?a.message:String(a); }).join(' ')); try{ oe.apply(console,arguments); }catch(x){} };
  var ow=console.warn; console.warn=function(){ if(out.warnings===undefined) out.warnings=[]; add(out.warnings,[].slice.call(arguments).join(' ')); try{ ow.apply(console,arguments); }catch(x){} };
  window.alert=window.confirm=window.prompt=function(){ return null; }; window.open=function(){ return null; };
  function norm(s){ return String(s==null?'':s).replace(/\s+/g,' ').trim(); }
  function low(s){ return norm(s).toLowerCase(); }
  function isCss(t){ return /^[#.\[]/.test(t)||/^css:/.test(t); }
  function find(t){
    if(isCss(t)){ try{ return document.querySelector(t.replace(/^css:/,'')); }catch(x){ return null; } }
    var els=[].slice.call(document.querySelectorAll('button,a,[role=button],input,textarea,select,label,summary,li,td,th,span,div,h1,h2,h3,p'));
    var want=low(t), exact=[], part=[];
    els.forEach(function(el){
      var texts=[el.innerText,el.value,el.placeholder,el.getAttribute('aria-label'),el.getAttribute('title'),el.name,el.id];
      for(var i=0;i<texts.length;i++){ var s=low(texts[i]); if(!s) continue; if(s===want){ exact.push(el); return; } if(s.indexOf(want)>=0&&s.length<=want.length+14){ part.push(el); return; } }
    });
    var pick=exact.length?exact:part;
    var ctl=pick.filter(function(e){ return /^(BUTTON|A|INPUT|TEXTAREA|SELECT|LABEL|SUMMARY)$/.test(e.tagName)||e.getAttribute('role')==='button'; });
    var use=ctl.length?ctl:pick; return use.length?use[0]:null;
  }
  function wait(ms){ return new Promise(function(r){ setTimeout(r,ms); }); }
  async function steps(){
    for(var i=0;i<STEPS.length;i++){ var s=STEPS[i];
      try{
        if('click' in s){ var el=find(String(s.click)); if(!el){ add(out.stepFailures,'step '+(i+1)+' click "'+s.click+'": nothing with that text or selector'); break; } el.click(); }
        else if('type' in s){ var t=find(String(s.into)); if(!t){ add(out.stepFailures,'step '+(i+1)+' type into "'+s.into+'": no input found'); break; } t.focus&&t.focus(); t.value=String(s.type); t.dispatchEvent(new Event('input',{bubbles:true})); t.dispatchEvent(new Event('change',{bubbles:true})); }
        else if('select' in s){ var sel=find(String(s['in'])); if(!sel||!sel.options){ add(out.stepFailures,'step '+(i+1)+' select in "'+s['in']+'": no dropdown found'); break; } var ok=false; for(var k=0;k<sel.options.length;k++){ if(low(sel.options[k].text)===low(s.select)||sel.options[k].value===String(s.select)){ sel.selectedIndex=k; ok=true; break; } } if(!ok){ add(out.stepFailures,'step '+(i+1)+' select "'+s.select+'": no such option'); break; } sel.dispatchEvent(new Event('change',{bubbles:true})); }
        else if('wait' in s){ await wait(Math.min(3000,Number(s.wait)||0)); }
      }catch(x){ add(out.stepFailures,'step '+(i+1)+' threw '+String(x&&x.message)); break; }
      await wait(60);
    }
  }
  // inside a box that scrolls sideways on purpose (overflow-x auto/scroll) and itself fits the screen: a wide table in a .tbl-wrap is fine (12-29: twelve false "wider than the screen" lines on a phone)
  function inScroller(el,vw){ var p=el.parentElement; for(var d=0;p&&p!==document.body&&d<12;d++){ var o=getComputedStyle(p).overflowX; if(o==='auto'||o==='scroll'||o==='hidden'){ var pr=p.getBoundingClientRect(); if(pr.right<=vw+2) return true; } p=p.parentElement; } return false; }
  function layout(){
    var vw=window.innerWidth, vh=window.innerHeight, seen=0;
    var all=[].slice.call(document.querySelectorAll('body *'));
    for(var i=0;i<all.length&&seen<4000;i++){ var el=all[i]; seen++;
      if(el.id==='__eyes'||/^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) continue;
      var cs=getComputedStyle(el); if(cs.display==='none'||cs.visibility==='hidden') continue;
      if(el.getClientRects().length===0) continue; // not rendered at all (an ancestor is display:none / hidden): nothing to judge, and not a zero-size button (12-29: four buttons in a hidden detail view blocked a delivery)
      var r=el.getBoundingClientRect(); var label='<'+el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+(el.className&&typeof el.className==='string'?'.'+el.className.trim().split(/\s+/).slice(0,2).join('.'):'')+'>';
      if(r.width>0&&r.right>vw+2&&cs.position!=='fixed'&&!inScroller(el,vw)) add(out.issues,'wider than the screen: '+label+' reaches '+Math.round(r.right)+'px, screen is '+vw+'px');
      if(r.width>0&&r.height>0&&(r.right<0||r.bottom<0)) add(out.issues,'pushed off the top or left of the screen: '+label);
      var own=''; for(var c=0;c<el.childNodes.length;c++){ if(el.childNodes[c].nodeType===3) own+=el.childNodes[c].nodeValue; } own=norm(own);
      if(own){ var fs=parseFloat(cs.fontSize); if(fs&&fs<9) add(out.issues,'text too small to read ('+fs+'px): "'+own.slice(0,40)+'"');
        if(cs.color===cs.backgroundColor&&cs.backgroundColor!=='rgba(0, 0, 0, 0)') add(out.issues,'text is the same colour as its background: "'+own.slice(0,40)+'"'); }
      if(el.tagName==='IMG'&&el.complete&&el.naturalWidth===0&&el.getAttribute('src')) add(out.issues,'broken image: '+el.getAttribute('src'));
      if((el.tagName==='BUTTON'||el.getAttribute('role')==='button'||(el.tagName==='A'&&el.href))&&r.width===0&&r.height===0) add(out.issues,'button or link with no size (cannot be clicked): '+label+' "'+norm(el.innerText).slice(0,30)+'"');
      if(el.tagName==='INPUT'&&!/^(hidden|submit|button|checkbox|radio)$/.test(el.type)&&r.width>0&&r.width<40) add(out.issues,'input too narrow to use ('+Math.round(r.width)+'px): '+label);
    }
    if(document.documentElement.scrollWidth>vw+2) add(out.issues,'the page scrolls sideways (content '+document.documentElement.scrollWidth+'px wide on a '+vw+'px screen)');
  }
  __LINT__
  function finish(){ try{ layout(); }catch(x){ add(out.errors,'layout check threw '+String(x&&x.message)); }
    try{ out.design=designLint(); }catch(x){ out.lintError=String(x&&x.message); }
    out.title=norm(document.title); out.text=norm(document.body?document.body.innerText:'').slice(0,__TEXT_MAX__); out.inner={w:window.innerWidth,h:window.innerHeight}; out.done=true;
    var p=document.createElement('pre'); p.id='__eyes'; p.style.display='none'; p.textContent=JSON.stringify(out); (document.body||document.documentElement).appendChild(p); }
  window.addEventListener('load',function(){ setTimeout(function(){ steps().then(function(){ return wait(250); }).then(finish,function(x){ add(out.errors,'steps crashed: '+String(x&&x.message)); finish(); }); },350); });
})();
`;

/**
 * Headless Chrome on Windows will not lay a window out narrower than 500 px: `--window-size=390,844` renders the page at
 * 500x749 and crops the screenshot to 390 (found 2026-12-27 on the plumber site, found again 2026-12-29 when every phone
 * look of a build was a cropped 500 px layout and the eyes "saw" a cut-off button). So a look narrower than that opens a
 * HOST page whose only content is an iframe of exactly the device size: the page lays out at the true width, the
 * screenshot (top-left of the window) is exactly the iframe, and the host copies the iframe's report into its own DOM
 * for --dump-dom. Needs --allow-file-access-from-files for the host to read the frame.
 */
export const HOST_MIN_WIDTH = 500;
function hostHtml(pageFile, width, height) {
  return `<!doctype html><html><head><meta charset="utf-8"><title></title><style>html,body{margin:0;padding:0;background:#fff;overflow:hidden}iframe{display:block;border:0;width:${width}px;height:${height}px}</style></head><body><iframe id="__f" src="${pageFile.replace(/"/g, "&quot;")}"></iframe><script>
(function(){ var f=document.getElementById('__f'), tries=0, copied=false;
  function copy(){ if(copied) return; try{ var d=f.contentDocument; if(!d) return; var pre=d.getElementById('__eyes'); if(pre){ copied=true; document.title=d.title; document.body.appendChild(pre.cloneNode(true)); return; }
    if(tries>80 && d.body){ copied=true; document.title=d.title; var div=document.createElement('div'); div.id='__eyes_fallback'; div.hidden=true; div.textContent=(d.body.innerText||'').slice(0,20000); document.body.appendChild(div); } }catch(e){ if(tries>80&&!copied){ copied=true; var p=document.createElement('pre'); p.id='__eyes'; p.style.display='none'; p.textContent=JSON.stringify({errors:['the host page could not read the frame: '+String(e&&e.message||e)],failedLoads:[],issues:[],stepFailures:[],done:false}); document.body.appendChild(p); } } }
  var t=setInterval(function(){ tries++; copy(); if(copied) clearInterval(t); },50);
})();
</script></body></html>`;
}

function injectFirst(html, script) {
  const tag = `<script>${script}</script>`;
  for (const re of [/<head\b[^>]*>/i, /<html\b[^>]*>/i, /<!doctype[^>]*>/i]) {
    const m = re.exec(html);
    if (m) return `${html.slice(0, m.index + m[0].length)}${tag}${html.slice(m.index + m[0].length)}`;
  }
  return `${tag}${html}`;
}

/** Local <script src="app.js"> files are put inside the page so the report and the app share one document. */
function inlineLocalScripts(html, dir) {
  return html.replace(/<script\b([^>]*?)\bsrc\s*=\s*["']([^"':?#]+)["']([^>]*)>\s*<\/script>/gi, (whole, before, src, after) => {
    if (/type\s*=\s*["'](?!text\/javascript|application\/javascript|module)/i.test(`${before} ${after}`)) return whole;
    const file = path.resolve(dir, src);
    if (!file.startsWith(path.resolve(dir) + path.sep)) return whole;
    try {
      const attrs = `${before} ${after}`;
      const mod = /type\s*=\s*["']module["']/i.test(attrs) ? ' type="module"' : "";
      let code = fs.readFileSync(file, "utf8").replace(/<\/script/gi, "<\\/script");
      // an inline script ignores defer/async and runs where it stands; a deferred one expects the body to exist, so it
      // keeps its timing by waiting for DOMContentLoaded (modules are deferred by nature already)
      if (!mod && /\b(defer|async)\b/i.test(attrs)) code = `document.addEventListener("DOMContentLoaded", function () {\n${code}\n});`;
      return `<script${mod} data-src="${src.replace(/"/g, "")}">${code}</script>`;
    } catch {
      return whole;
    }
  });
}

/** The report the page left in its DOM dump, or null. */
export function parseReport(dom) {
  const m = /<pre id="__eyes"[^>]*>([\s\S]*?)<\/pre>/.exec(String(dom || ""));
  if (!m) return null;
  try {
    return JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&"));
  } catch {
    return null;
  }
}

function textFromDom(dom) {
  const s = String(dom || "");
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(s)?.[1] || "").replace(/\s+/g, " ").trim();
  const body = s.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
  return { title, text: body.slice(0, TEXT_MAX) };
}

/**
 * Looks at the page. Never throws.
 * Returns { status: "ok", url, device, viewport, png (Buffer), title, text, errors, warnings, failedLoads, issues, stepFailures, injected, ms }
 * or { status: "could_not_run", reason }.
 */
export async function lookAtPage({ target, steps: rawSteps, device = "desktop" } = {}, env = process.env) {
  const t0 = Date.now();
  let work = null;
  try {
    const spec = readSteps(rawSteps);
    if (!spec.ok) return { status: "could_not_run", reason: spec.reason };
    const dev = DEVICES[device] ? device : "desktop";
    const { width, height } = DEVICES[dev];
    const browser = candidateBrowsers(env)[0];
    if (!browser) return { status: "could_not_run", reason: "no browser was found on this PC (Chrome, Chromium or Edge)" };
    const root = await workRoot(browser.windows);
    if (!root) return { status: "could_not_run", reason: "could not find a temp folder the browser can read" };
    work = fs.mkdtempSync(path.join(root, "eyes-"));
    const isUrl = /^https?:\/\//i.test(String(target || ""));
    let url;
    let injected = false, hosted = false;
    let folder = "", page = "index.html";
    if (isUrl) {
      url = String(target);
      if (spec.steps.length) return { status: "could_not_run", reason: "steps only work on a folder or .html file (nothing can be injected into a live URL); look at the URL without steps, or point at the page's folder" };
    } else {
      folder = path.resolve(String(target || ""));
      if (/\.html?$/i.test(folder)) { page = path.basename(folder); folder = path.dirname(folder); }
      if (!fs.existsSync(path.join(folder, page))) return { status: "could_not_run", reason: `there is no ${page} in ${folder}` };
      const dir = path.join(work, "page");
      const bad = copyProject(folder, dir);
      if (bad) return { status: "could_not_run", reason: bad };
      const script = PAGE_SCRIPT.replace("__STEPS__", () => JSON.stringify(spec.steps).replace(/</g, "\\u003c")).replace("__TEXT_MAX__", String(TEXT_MAX)).replace("__LINT__", () => LINT_SCRIPT);
      fs.writeFileSync(path.join(dir, page), injectFirst(inlineLocalScripts(fs.readFileSync(path.join(folder, page), "utf8"), dir), script));
      let open = page;
      if (width < HOST_MIN_WIDTH) { open = "__eyes_host.html"; fs.writeFileSync(path.join(dir, open), hostHtml(page, width, height)); hosted = true; }
      url = `file:///${(await toBrowserPath(path.join(dir, open), browser.windows)).replace(/\\/g, "/").replace(/^\/+/, "")}`;
      injected = true;
    }
    const shotPath = path.join(work, "shot.png");
    const profile = await toBrowserPath(path.join(work, "profile"), browser.windows);
    const shotArg = await toBrowserPath(shotPath, browser.windows);
    const r = await run(
      browser.cmd,
      [
        "--headless=new", "--disable-gpu", "--disable-extensions", "--disable-sync", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars",
        `--user-data-dir=${profile}`, `--window-size=${width},${height}`, "--virtual-time-budget=6000", `--screenshot=${shotArg}`, "--dump-dom", ...(hosted ? ["--allow-file-access-from-files"] : []), url,
      ],
      { timeout: LOOK_TIMEOUT_MS },
    );
    if (r.timedOut) return { status: "could_not_run", reason: "the browser did not finish within 45 seconds (the page may hang on load)" };
    let png = null;
    try { png = fs.readFileSync(shotPath); } catch { png = null; }
    if (!png || png.length < 100) return { status: "could_not_run", reason: `the browser produced no screenshot${r.stderr ? `: ${r.stderr.trim().slice(0, 200)}` : ""}` };
    const rep = injected ? parseReport(r.stdout) : null;
    const plain = textFromDom(r.stdout);
    // the design lint (12-29): measured facts from the page + the folder's own css/html; null for live URLs
    const lint = injected && rep ? lintFindings(rep.design, lintSources(folder, page), { device: dev }) : null;
    return {
      status: "ok",
      url: isUrl ? url : String(target),
      device: dev,
      viewport: { width, height },
      png,
      title: rep?.title ?? plain.title,
      text: rep?.text ?? plain.text,
      errors: rep?.errors ?? [],
      warnings: rep?.warnings ?? [],
      failedLoads: rep?.failedLoads ?? [],
      issues: rep?.issues ?? [],
      stepFailures: rep?.stepFailures ?? [],
      lint,
      designData: rep?.design || null, // the lint's raw measurements (pill dots, cut-off text…): the design check's facts
      injected,
      hosted,
      measured: rep?.inner || null, // the width and height the page really laid out at (the eyes' own proof of the device size)
      reportMissing: injected && !rep,
      ms: Date.now() - t0,
    };
  } catch (e) {
    return { status: "could_not_run", reason: e instanceof Error ? e.message : String(e) };
  } finally {
    if (work) {
      try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* a locked profile on the Windows drive: the temp folder's own cleanup takes it */ }
    }
  }
}

/** The result as text for the model. `screenshotToken` is the chat-file token of the saved screenshot, if any. */
export function describeLook(r, { screenshotToken = "", screenshotNote = "", env = process.env } = {}) {
  if (r.status === "could_not_run") return `LOOK COULD NOT RUN: ${r.reason}`;
  const lines = [`LOOKED AT ${r.url} as ${r.device} (${r.viewport.width}x${r.viewport.height})${r.title ? `, title "${r.title}"` : ""}.`];
  if (screenshotToken) lines.push(`Screenshot: ${screenshotToken} (Michael sees this picture in the chat${screenshotNote ? `; ${screenshotNote}` : ""}).`);
  const lintMust = r.lint && lintMode(env) === "on" ? r.lint.must.length : 0;
  const bad = r.errors.length + r.failedLoads.length + r.issues.length + r.stepFailures.length + lintMust;
  if (r.injected) {
    if (r.reportMissing) lines.push("The page never finished loading its own scripts, so errors and layout could not be checked (it may have crashed or hung before load).");
    lines.push(`PAGE ERRORS (${r.errors.length}): ${r.errors.length ? r.errors.map((e) => `\n- ${e}`).join("") : "none"}`);
    if (r.failedLoads.length) lines.push(`FAILED TO LOAD (${r.failedLoads.length}):${r.failedLoads.map((e) => `\n- ${e}`).join("")}`);
    lines.push(`LAYOUT PROBLEMS (${r.issues.length}): ${r.issues.length ? r.issues.map((e) => `\n- ${e}`).join("") : "none found by the automatic checks (the screenshot is still the real test)"}`);
    if (r.stepFailures.length) lines.push(`STEPS THAT FAILED:${r.stepFailures.map((e) => `\n- ${e}`).join("")}`);
    if (r.lint) { const t = formatDesignLint(r.lint, { env }); if (t) lines.push(t); }
    if (r.warnings?.length) lines.push(`console warnings: ${r.warnings.slice(0, 5).join(" | ")}`);
  } else {
    lines.push("This was a live URL: only the screenshot, title and text could be read (errors and layout checks need the page's folder or .html file).");
  }
  lines.push(`TEXT ON THE PAGE: ${r.text ? r.text.slice(0, 1500) : "(no visible text)"}`);
  if (bad) lines.push("Fix what is listed, then look again. A page with errors, broken loads, layout problems or must-fix design lint is not finished.");
  return lines.join("\n");
}

export const LOOK_TOOL = {
  type: "function",
  function: {
    name: "look_at_page",
    description:
      "SEE a web page you built: opens it in a real headless browser on this PC and returns a screenshot (saved to the chat, so Michael sees it too), every page error, every failed load, layout problems (too wide for the screen, unreadable text, broken images, unclickable buttons) and the text on the page. Use it after you build or change any page, as desktop AND phone when the page is for a phone, and before you say a page is done. Optional steps run first (click, type, select, wait) so you can see the page after a user action. target: a folder with index.html, an .html file, or a URL such as http://127.0.0.1:3000 (URLs: screenshot and text only, no steps).",
    parameters: {
      type: "object",
      properties: {
        target: { type: "string", description: "Folder with index.html, path of an .html file, or an http(s) URL." },
        device: { type: "string", enum: ["desktop", "phone", "tall"], description: "desktop 1100x800 (default), phone 390x844, tall 1100x2400 for long pages." },
        steps: {
          type: "array",
          description: 'Optional, up to 30, run before the screenshot: {"click":"Add"} {"type":"2","into":"#a"} {"select":"Blue","in":"#color"} {"wait":500}. Text or a CSS selector.',
          items: { type: "object" },
        },
      },
      required: ["target"],
    },
  },
};

/** The screenshot token regex: a look result's chat-file token for a png, used by the chat loop to show the image to a vision model. */
export const SHOT_TOOL_NAMES = new Set(["look_at_page", "run_android", "workers"]); // workers: screenshots a worker took come back in its report
export const LOOK_SHOT_TOKEN_RE = /\[\[file:(cf_[0-9a-f]{24})\|(look-[a-z]+(?:-\d+)?\.png)\]\]/g;

/** The screenshot tokens in a round's tool outputs (look_at_page and run_android), in order, without repeats. */
export function screenshotTokensIn(rounds) {
  const out = [];
  for (const r of rounds || []) {
    if (!SHOT_TOOL_NAMES.has(r?.name)) continue;
    LOOK_SHOT_TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = LOOK_SHOT_TOKEN_RE.exec(String(r.out || "")))) if (!out.includes(m[0])) out.push(m[0]);
  }
  return out;
}

/**
 * The final reply with the screenshots he took attached (the last 6), unless the reply already shows them. The chat
 * renders the tokens as pictures, so Michael sees what the assistant saw without asking.
 */
export function appendScreenshots(text, tokens) {
  const missing = (tokens || []).filter((t) => !String(text || "").includes(t)).slice(-6);
  if (!missing.length) return text;
  return `${String(text || "").trimEnd()}

What I saw (screenshots): ${missing.join(" ")}`;
}

/* ------------------------------------------------------------- look_at_image (added 2026-12-25) */
/**
 * "give them mustaches" (Michael, 2026-12-25): the model drew two black bars in Rick's hair because it edited the
 * picture blind. look_at_image sends any picture file to the vision model with a question, so the model can see
 * what it is about to edit (where the faces are, in pixels) and check what it produced before answering.
 */
export const IMAGE_LOOK_TOOL = {
  type: "function",
  function: {
    name: "look_at_image",
    description:
      "Look at a picture file (png/jpg/gif/webp, local or the 3090) with the vision model and get a plain description, or the answer to a question about it (for example: 'where are the two characters' noses, as x,y pixel positions?'). Use it BEFORE editing a picture to find out where things are, and AFTER making or changing one to check the result really shows what was asked — never answer that an image edit is done without having looked at the output.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "The image file." },
        host: { type: "string", enum: ["local", "3090"] },
        question: { type: "string", description: "What you want to know about it. Default: describe it, with the position of each main thing." },
        find: { type: "array", items: { type: "string" }, description: "Names of things to locate exactly, e.g. [\"Rick's nose\", \"Morty's nose\"]. The answer then gives each one's pixel box and centre, ready to use in drawing code. Use this before drawing on a picture, and again afterwards (e.g. find the mustache and the nose) to check placement." },
      },
      required: ["path"],
    },
  },
};
const IMAGE_MIME = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
/** png/jpg/gif/webp by magic bytes, else null. */
export function imageKind(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  return null;
}
/** Pixel size from the header (png, gif, baseline/progressive jpg); null when unknown. */
export function imageSize(b) {
  const kind = imageKind(b);
  try {
    if (kind === "png") return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (kind === "gif") return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
    if (kind === "jpg") {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const marker = b[i + 1];
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch { /* header too short or odd */ }
  return null;
}
export const IMAGE_LOOK_MAX_BYTES = 8 * 1024 * 1024;
export const FIND_ATTEMPTS = 3;
/** The question for `find`: strict JSON boxes on the 0-1000 grid. */
export function findQuestion(names) {
  const list = names.map((x, i) => `${i + 1}. ${x}`).join("\n");
  return `Locate each of these in the picture:\n${list}\nAnswer ONLY with JSON, nothing else: [{"what":"<name as given>","box":[x1,y1,x2,y2],"found":true}] — box on the 0-1000 grid (x 0 left → 1000 right, y 0 top → 1000 bottom), tight around the thing. Do not calculate, convert or explain anything; just look and give the boxes. If one is not in the picture, give "found":false and no box.`;
}
/** Parse the vision model's JSON answer into pixel boxes. Returns [{ what, found, grid, px, centre }] or null when unparseable. */
export function parseFound(text, size) {
  const m = /\[[\s\S]*\]/.exec(String(text || "").replace(/```(?:json)?/g, ""));
  if (!m) return null;
  let arr;
  try { arr = JSON.parse(m[0]); } catch { return null; }
  if (!Array.isArray(arr) || !arr.length || !arr.every((it) => it && typeof it === "object" && !Array.isArray(it))) return null;
  return arr.map((it) => {
    const what = String(it?.what ?? it?.name ?? "?");
    const b = Array.isArray(it?.box || it?.bbox) ? (it.box || it.bbox).map(Number) : null;
    const ok = it?.found !== false && b && b.length === 4 && b.every((v) => Number.isFinite(v));
    if (!ok) return { what, found: false };
    const g = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
    if (!size) return { what, found: true, grid: g };
    const px = [Math.round(g[0] * size.width / 1000), Math.round(g[1] * size.height / 1000), Math.round(g[2] * size.width / 1000), Math.round(g[3] * size.height / 1000)];
    return { what, found: true, grid: g, px, centre: [Math.round((px[0] + px[2]) / 2), Math.round((px[1] + px[3]) / 2)] };
  });
}
/** Lines the model can copy numbers from. */
export function describeFound(found, size) {
  return found.map((f) => {
    if (!f.found) return `NOT FOUND: ${f.what}`;
    if (!f.px) return `FOUND ${f.what}: grid box [${f.grid.join(", ")}] (picture size unknown; pixels = grid × size / 1000)`;
    return `FOUND ${f.what}: pixels x ${f.px[0]}-${f.px[2]}, y ${f.px[1]}-${f.px[3]}; CENTRE (${f.centre[0]}, ${f.centre[1]}); width ${f.px[2] - f.px[0]}, height ${f.px[3] - f.px[1]}`;
  }).join("\n") + (size ? `\n(picture ${size.width}x${size.height} px; use these pixel numbers as they are in your drawing code — do not round them to guesses)` : "");
}
export const IMAGE_DEFAULT_QUESTION =
  "Describe this picture plainly: what is in it, and for each main thing (every person or character, their face, eyes, nose, mouth, any text or object) give its position as a bounding box [x1,y1,x2,y2] on the 0-1000 grid. Say what looks wrong, misplaced or unfinished, if anything.";
/** Qwen-VL family models place things on a 0-1000 grid, whatever the pixel size; the tool says so and converts. */
export const GRID_NOTE = " Give every position or box on a 0-1000 grid: x from 0 at the left edge to 1000 at the right edge, y from 0 at the top to 1000 at the bottom.";
/**
 * Ask the vision model about an image. `vision` = { model, base, apiKey }. Returns text, never throws.
 */
export async function visionAsk(bytes, mime, question, { model, base, apiKey = "", timeoutMs = 240_000 } = {}, _size = null) {
  if (!model || !base) return "(no vision model is set up here)";
  // Never tell the vision model the pixel size: a thinking model then spends its whole budget converting grid to
  // pixels in its head and answers nothing (seen 2026-12-25). The tool does the conversion afterwards.
  const dims = GRID_NOTE;
  try {
    const res = await fetch(`${String(base).replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: [{ type: "text", text: `${question}${dims}` }, { type: "image_url", image_url: { url: `data:${mime};base64,${bytes.toString("base64")}` } }] }],
        max_tokens: 4000,
        stream: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return `(the vision model answered ${res.status})`;
    const j = await res.json();
    const m = j?.choices?.[0]?.message || {};
    const text = String(m.content || "").trim();
    if (text) return text.slice(0, 2500);
    const reasoning = String(m.reasoning || m.reasoning_content || "").trim();
    return reasoning ? `(from its unfinished reasoning) ${reasoning.slice(-800)}` : "(the vision model said nothing)";
  } catch (e) {
    return `(the vision model could not be reached: ${String(e?.name === "TimeoutError" ? "timed out" : e?.message || e).slice(0, 100)})`;
  }
}
/**
 * The look_at_image tool. `readBytes(path, host)` returns a Buffer (the caller knows how to read local or the 3090).
 * Returns the text for the model; never throws.
 */
export async function lookAtImage({ path: p, host = "local", question, find } = {}, { readBytes, vision } = {}) {
  if (typeof p !== "string" || !p) return "error: path is required";
  let bytes;
  try { bytes = await readBytes(p, host === "3090" ? "3090" : "local"); } catch (e) { return `error: could not read ${p} on ${host}: ${String(e?.message || e).slice(0, 200)}`; }
  if (!bytes || !bytes.length) return `error: ${p} is empty`;
  const kind = imageKind(bytes);
  if (!kind) return `error: ${p} is not a png/jpg/gif/webp picture (first bytes: ${bytes.subarray(0, 4).toString("hex")}). Convert it first (python3 with Pillow: Image.open(...).save('x.png')).`;
  if (bytes.length > IMAGE_LOOK_MAX_BYTES) return `error: ${p} is ${bytes.length} bytes; shrink it under 8 MB first (Pillow: img.thumbnail((2000, 2000)))`;
  const size = imageSize(bytes);
  const names = Array.isArray(find) ? find.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 12) : [];
  const head = `IMAGE ${p} (${host}): ${kind}, ${size ? `${size.width}x${size.height} px, ` : ""}${bytes.length} bytes.`;
  if (names.length) {
    // A thinking vision model sometimes spends its whole budget reasoning and answers nothing (about 1 call in 5
    // on the 3090, 2026-12-25): ask again rather than hand the coder model a failure it would paper over with guesses.
    let raw = "";
    for (let attempt = 1; attempt <= FIND_ATTEMPTS; attempt++) {
      raw = await visionAsk(bytes, IMAGE_MIME[kind], findQuestion(names), vision || {}, size);
      const found = parseFound(raw, size);
      if (found) return `${head}\n${describeFound(found, size)}`;
      if (/^\(no vision model|^\(the vision model answered|could not be reached/.test(raw)) break;
    }
    return `${head}\nThe vision model did not answer in the expected form after ${FIND_ATTEMPTS} tries; its last words were:\n${raw}\n(Positions it gives are on a 0-1000 grid, not pixels. Do NOT guess coordinates from this: call look_at_image with find again.)`;
  }
  const q = typeof question === "string" && question.trim() ? question.trim() : IMAGE_DEFAULT_QUESTION;
  const answer = await visionAsk(bytes, IMAGE_MIME[kind], q, vision || {}, size);
  const conv = size ? `\nPOSITIONS ABOVE ARE ON A 0-1000 GRID, NOT PIXELS. To get pixels: x_px = x * ${size.width} / 1000, y_px = y * ${size.height} / 1000 (so grid 500,500 is pixel ${Math.round(size.width / 2)},${Math.round(size.height / 2)}).` : "\nPOSITIONS ABOVE ARE ON A 0-1000 GRID, NOT PIXELS: multiply by the picture's width/1000 and height/1000.";
  return `${head}\nWHAT THE VISION MODEL SEES:\n${answer}${conv}`;
}

export const VISION_QUESTION =
  "You are reviewing a screenshot of a web page an assistant just built, shown at the size given. Say in plain words, at most 6 short lines: what the page shows; anything that looks broken, overlapping, cut off, misaligned, empty where content should be, unreadable, or unfinished; and whether it looks like a finished page a person could use. Be concrete (name the element and where it is). If nothing looks wrong, say so in one line.";

/**
 * Asks a model that can see pictures ONE question about the screenshot and returns its answer as text (or a short note
 * when it cannot). The driving model stays the coder: a small vision model is good at looking, not at running tools.
 * `vision` = { model, base, apiKey?, timeoutMs? } (OpenAI-style /chat/completions). Never throws.
 */
export async function visionReview(png, { model, base, apiKey = "", timeoutMs = 240_000 } = {}, { device = "desktop", viewport } = {}) {
  if (!model || !base || !png) return "";
  try {
    const size = viewport ? ` (${viewport.width}x${viewport.height}, ${device})` : ` (${device})`;
    const res = await fetch(`${String(base).replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: [{ type: "text", text: `${VISION_QUESTION}${size}` }, { type: "image_url", image_url: { url: `data:image/png;base64,${png.toString("base64")}` } }] }],
        // A thinking model spends tokens before it answers: room for that, or the answer comes back empty.
        max_tokens: 1500,
        temperature: 0.2,
        stream: false,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return `(the vision model answered ${res.status})`;
    const data = await res.json();
    const msg = data?.choices?.[0]?.message || {};
    const text = String(msg.content || "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    if (text) return text.slice(0, 1200);
    // Ran out of room while thinking: the end of its reasoning is still a real look at the page.
    const reasoning = String(msg.reasoning || msg.reasoning_content || "").replace(/<\/?think>/g, "").trim();
    return reasoning ? `(from its unfinished reasoning) ${reasoning.slice(-600)}` : "(the vision model said nothing)";
  } catch (e) {
    return `(the vision model could not be reached: ${String(e?.name === "TimeoutError" ? "timed out" : e?.message || e).slice(0, 100)})`;
  }
}

/**
 * Runs a look and saves the screenshot as a chat file (so it renders in the chat). `saveChatFile` is chat-files.js's;
 * `tenantBindKey` is the chat's tenant. With `vision` ({ model, base, apiKey }) a vision model's review of the
 * screenshot is added. Returns the text for the model.
 */
export async function lookAndDescribe(args, { tenantBindKey, saveChatFile, env = process.env, counter, vision, design } = {}) {
  const r = await lookAtPage(args, env);
  if (r.status !== "ok") return describeLook(r);
  const review = vision?.model ? await visionReview(r.png, vision, { device: r.device, viewport: r.viewport }) : "";
  // the design check (2026-12-28): the screenshot graded against the matching reference app; `design` = { vision, userText }
  const designText = design?.capped ? String(design.capped) : design?.vision?.model ? await designCheck(r.png, design.vision, { userText: design.userText || "", pageText: r.text, title: r.title, device: r.device, target: String(args?.target || ""), ask: visionAsk, env, facts: measuredFacts(r.designData, { device: r.device }) }) : "";
  let token = "";
  let note = "";
  if (typeof saveChatFile === "function" && tenantBindKey) {
    try {
      const n = counter ? counter() : 0;
      const saved = saveChatFile({ tenantBindKey, name: `look-${r.device}${n ? `-${n}` : ""}.png`, buffer: r.png });
      token = `[[file:${saved.id || saved.file_id}|${saved.name}]]`;
    } catch (e) {
      note = `the screenshot could not be saved to the chat: ${String(e?.message || e).slice(0, 120)}`;
    }
  } else {
    note = "no chat to save the screenshot into";
  }
  const text = describeLook(r, { screenshotToken: token, screenshotNote: note, env });
  const withReview = review ? `${text}\nWHAT A VISION MODEL SEES IN THE SCREENSHOT (${vision.model}):\n${review}\nTreat what it names as real until you have looked at the page code and fixed or ruled it out.` : text;
  return designText ? `${withReview}\n${designText}` : withReview;
}
