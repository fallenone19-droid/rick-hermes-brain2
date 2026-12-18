/**
 * "Eyes" for Rick's chat builds (Michael, 2026-12-18): after a build turn, open what was built in a real headless
 * browser, click every control once, collect script errors, and take a screenshot. Until now Rick could only say
 * "my tests pass"; a page that loads blank or a button that does nothing looked the same as a working app.
 *
 * What it does, and what it deliberately does not:
 * - Works on a COPY of the project in a fresh temp folder (the repo is never touched). A probe script is appended to
 *   the copy's index.html; the screenshot is taken from a second, pristine copy.
 * - The browser gets no network: a dead proxy with loopback un-bypassed plus unresolvable host names, so a generated
 *   page cannot reach the internet, Rick's own control center on 127.0.0.1, or anything else on this machine.
 *   It still runs as an ordinary browser on the host (not inside bubblewrap): the page's JavaScript can run, nothing more.
 * - It reports facts ("loads", "N of M controls changed the page", "script errors: ..."), never "works". A control
 *   whose click changes nothing visible is counted as unresponsive; that is a heuristic, so the wording says so.
 * - Never throws: any failure becomes { ran: false, reason }, and the build result is unaffected.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BuildTurnResult } from "./builder";
import { describeAcceptance } from "./acceptance";
import { appendProjectMemory } from "./project-memory";
import { appendBuildScore, scoreOf } from "./scores";

export const LOOK_TIMEOUT_MS = 45_000;
export const LOOK_MAX_COPY_BYTES = 5_000_000;
const SKIP_DIRS = new Set([".git", "node_modules", ".aider.tags.cache.v4"]);

export type LookResult =
  | { ran: false; reason: string }
  | {
      ran: true;
      /** The page opened and rendered something (not blank). */
      loaded: boolean;
      title: string;
      /** Visible text characters on the page at load time. */
      textLength: number;
      controls: number;
      /** Canvas, SVG, image and video elements: a page that draws instead of writing text is not blank. */
      visuals: number;
      /** Controls whose single click changed the page (text, inputs or structure). */
      responded: number;
      /** Labels of controls that did nothing, at most 8. */
      silent: string[];
      /** Script errors, unhandled rejections and console.error output, at most 5, each cut to 160 chars. */
      errors: string[];
      /** Absolute path of the PNG screenshot (taken from the untouched copy), or null if the browser could not take one. */
      screenshotPath: string | null;
    };

/** The code appended to the copy's index.html. Kept as a string so the test can run it in a fake DOM-free check of its shape. */
export const PROBE_SCRIPT = `
(function(){
  var log={errors:[],visuals:0,controls:0,responded:0,silent:[],title:document.title,textLength:0};
  function note(m){ if(log.errors.length<5) log.errors.push(String(m).slice(0,160)); }
  window.addEventListener('error',function(e){ note((e.message||'script error')+(e.filename?' ('+String(e.filename).split('/').pop()+':'+e.lineno+')':'')); });
  window.addEventListener('unhandledrejection',function(e){ note('promise: '+(e.reason&&e.reason.message||e.reason)); });
  var ce=console.error; console.error=function(){ note('console.error: '+[].slice.call(arguments).join(' ')); try{ce.apply(console,arguments);}catch(x){} };
  window.alert=window.confirm=window.prompt=function(){return null;};
  window.open=function(){return null;};
  document.addEventListener('submit',function(e){ e.preventDefault(); },true);
  document.addEventListener('click',function(e){ var a=e.target&&e.target.closest&&e.target.closest('a[href]'); if(a&&!/^#/.test(a.getAttribute('href')||'')) e.preventDefault(); },true);
  function snap(){
    var v=[].map.call(document.querySelectorAll('input,textarea,select'),function(e){return e.value+(e.checked?'1':'0');}).join(',');
    return (document.body.innerText||'')+'|'+document.body.innerHTML.length+'|'+v+'|'+document.title;
  }
  function done(){
    log.title=document.title;
    var pre=document.createElement('pre'); pre.id='__rick_probe'; pre.style.display='none';
    pre.textContent=JSON.stringify(log); document.body.appendChild(pre);
  }
  window.addEventListener('load',function(){
    setTimeout(function(){
      try{
        log.textLength=(document.body.innerText||'').replace(/\\s+/g,'').length;
        log.visuals=document.querySelectorAll('canvas,svg,img,video').length;
        var els=[].slice.call(document.querySelectorAll('button,[role=button],input[type=button],input[type=submit],input[type=checkbox],input[type=radio],select,summary,a[href^="#"]'));
        log.controls=els.length;
        els.slice(0,60).forEach(function(el){
          var label=((el.tagName==='SELECT'?(el.id||el.name||'dropdown'):(el.innerText||el.value||el.getAttribute('aria-label')||el.id||el.tagName))+'').replace(/\\s+/g,' ').trim().slice(0,24);
          var before=snap();
          try{
            if(el.tagName==='SELECT'){
              if(el.options.length>1){ el.selectedIndex=(el.selectedIndex+1)%el.options.length; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); }
            } else { el.click(); }
          }catch(x){ note('click '+label+': '+x.message); }
          if(snap()!==before) log.responded++; else if(log.silent.length<8) log.silent.push(label);
        });
      }catch(x){ note('probe: '+x.message); }
      done();
    },400);
  });
})();
`;

export function candidateBrowsers(): Array<{ cmd: string; windows: boolean }> {
  const out: Array<{ cmd: string; windows: boolean }> = [];
  if (process.env.RICK_LOOK_BROWSER) out.push({ cmd: process.env.RICK_LOOK_BROWSER, windows: /\.exe$/i.test(process.env.RICK_LOOK_BROWSER) });
  for (const c of ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]) out.push({ cmd: c, windows: false });
  for (const c of ["/mnt/c/Program Files/Google/Chrome/Application/chrome.exe", "/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"]) out.push({ cmd: c, windows: true });
  return out.filter((c) => fs.existsSync(c.cmd));
}

/** Where the copies live: an ordinary temp folder, or for a Windows browser started from WSL the Windows temp folder. */
export function workRoot(windows: boolean): string | null {
  if (!windows) return os.tmpdir();
  const fromEnv = process.env.RICK_LOOK_WINDOWS_TEMP;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const r = spawnSync("cmd.exe", ["/c", "echo %TEMP%"], { cwd: "/mnt/c", encoding: "utf8", timeout: 10_000 });
  const win = (r.stdout || "").trim().split(/\r?\n/)[0] ?? "";
  const m = /^([A-Za-z]):\\(.*)$/.exec(win);
  if (!m) return null;
  const p = `/mnt/${m[1]!.toLowerCase()}/${m[2]!.replace(/\\/g, "/")}`;
  return fs.existsSync(p) ? p : null;
}

export function toBrowserPath(p: string, windows: boolean): string {
  if (!windows) return p;
  const r = spawnSync("wslpath", ["-w", p], { encoding: "utf8", timeout: 10_000 });
  return (r.stdout || "").trim() || p;
}

export function copyProject(src: string, dest: string): { ok: boolean; reason?: string } {
  let bytes = 0;
  const walk = (from: string, to: string): string | null => {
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
        if (bytes > LOOK_MAX_COPY_BYTES) return "the project is too large to open in the browser check";
        fs.copyFileSync(f, t);
      }
    }
    return null;
  };
  const bad = walk(src, dest);
  return bad ? { ok: false, reason: bad } : { ok: true };
}

/** Browser flags that cut the page off from every network, including this machine's own loopback. */
export function isolationFlags(profileDir: string): string[] {
  return [
    "--headless=new",
    "--disable-gpu",
    "--disable-extensions",
    "--disable-sync",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${profileDir}`,
    "--proxy-server=http://127.0.0.1:9",
    "--proxy-bypass-list=<-loopback>", // belt and braces: measured, the dead proxy and the resolver rule each block loopback alone; this keeps a future Chrome default from bypassing the proxy
    "--host-resolver-rules=MAP * ~NOTFOUND",
  ];
}

/**
 * Browsers mask the message of an error thrown in a separate script file opened from file:// ("Script error."), because each
 * file is its own origin. The usual cure, --allow-file-access-from-files, would also let a generated page read other local
 * files, so it is NOT used. Instead the probe copy has its plain local <script src> files pasted inline, which is enough for
 * real messages; the pristine screenshot copy is left as it was written.
 */
export function inlineLocalScripts(html: string, dir: string): string {
  return html.replace(/<script\b([^>]*?)\bsrc\s*=\s*["']([^"':?#]+)["']([^>]*)>\s*<\/script>/gi, (whole, before: string, src: string, after: string) => {
    if (/type\s*=\s*["'](?!text\/javascript|application\/javascript)/i.test(`${before} ${after}`)) return whole;
    const file = path.resolve(dir, src);
    if (!file.startsWith(path.resolve(dir) + path.sep)) return whole;
    try {
      return `<script data-src="${src.replace(/"/g, "")}">${fs.readFileSync(file, "utf8").replace(/<\/script/gi, "<\\/script")}</script>`;
    } catch {
      return whole;
    }
  });
}

/**
 * The probe goes at the START of the document (right after <head>, else <html>, else the doctype), so its error listeners are
 * in place before the page's own scripts run. Put at the end it missed every error thrown while the page first loads, which
 * is the most common way a build is broken. The click phase waits for the load event, so nothing needs the body yet.
 */
export function injectProbe(html: string): string {
  const tag = `<script>${PROBE_SCRIPT}</script>`;
  for (const re of [/<head\b[^>]*>/i, /<html\b[^>]*>/i, /<!doctype[^>]*>/i]) {
    const m = re.exec(html);
    if (m) return `${html.slice(0, m.index + m[0].length)}${tag}${html.slice(m.index + m[0].length)}`;
  }
  return `${tag}${html}`;
}

export function parseProbe(dom: string): Omit<Extract<LookResult, { ran: true }>, "ran" | "screenshotPath" | "loaded"> | null {
  const m = /<pre id="__rick_probe"[^>]*>([\s\S]*?)<\/pre>/.exec(dom);
  if (!m) return null;
  try {
    const text = m[1]!.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&");
    const j = JSON.parse(text) as { visuals?: number; errors: string[]; controls: number; responded: number; silent: string[]; title: string; textLength: number };
    return { title: String(j.title ?? ""), textLength: Number(j.textLength) || 0, visuals: Number(j.visuals) || 0, controls: Number(j.controls) || 0, responded: Number(j.responded) || 0, silent: j.silent ?? [], errors: j.errors ?? [] };
  } catch {
    return null;
  }
}

/** `outDir`: where the screenshot is kept (it must outlive the temp copies). */
export const LOOK_KEEP_SCREENSHOTS = 20;

/** `opts.flags` exists only so a test can remove ONE isolation flag and show the browser then behaves differently. */
export function lookAtProject(repoPath: string, outDir: string, opts: { flags?: (f: string[]) => string[] } = {}): LookResult {
  try {
    const index = path.join(repoPath, "index.html");
    if (!fs.existsSync(index)) return { ran: false, reason: "there is no index.html, so there is nothing to open in a browser" };
    const browser = candidateBrowsers()[0];
    if (!browser) return { ran: false, reason: "no browser is installed on this machine for the check" };
    const root = workRoot(browser.windows);
    if (!root) return { ran: false, reason: "could not find a temp folder the browser can read" };
    const work = fs.mkdtempSync(path.join(root, "rick-look-"));
    try {
      const probeDir = path.join(work, "probe");
      const plainDir = path.join(work, "plain");
      for (const d of [probeDir, plainDir]) {
        const c = copyProject(repoPath, d);
        if (!c.ok) return { ran: false, reason: c.reason ?? "could not copy the project" };
      }
      fs.writeFileSync(path.join(probeDir, "index.html"), injectProbe(inlineLocalScripts(fs.readFileSync(index, "utf8"), probeDir)));
      const shot = path.join(work, "shot.png");
      const run = (extra: string[], dir: string, profile: string) =>
        spawnSync(browser.cmd, [...(opts.flags ?? ((f: string[]) => f))(isolationFlags(toBrowserPath(path.join(work, profile), browser.windows))), "--window-size=1100,800", ...extra, `file:///${toBrowserPath(path.join(dir, "index.html"), browser.windows).replace(/\\/g, "/")}`], { encoding: "utf8", timeout: LOOK_TIMEOUT_MS, maxBuffer: 20_000_000 });
      const dumped = run(["--virtual-time-budget=4000", "--dump-dom"], probeDir, "profile-a");
      const probe = parseProbe(dumped.stdout || "");
      run(["--virtual-time-budget=2000", `--screenshot=${toBrowserPath(shot, browser.windows)}`], plainDir, "profile-b");
      let screenshotPath: string | null = null;
      if (fs.existsSync(shot) && fs.statSync(shot).size > 0) {
        fs.mkdirSync(outDir, { recursive: true });
        screenshotPath = path.join(outDir, `look-${Date.now()}.png`);
        fs.copyFileSync(shot, screenshotPath);
        pruneOldScreenshots(outDir);
      }
      if (!probe) return { ran: false, reason: "the browser opened the page but returned nothing readable (the page may have crashed it or taken too long)" };
      return { ran: true, loaded: probe.textLength > 0 || probe.controls > 0 || probe.visuals > 0, ...probe, screenshotPath };
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  } catch (e) {
    return { ran: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** Keeps the folder of leftover screenshots (builds that never reached the chat reply) from growing without limit. */
function pruneOldScreenshots(dir: string): void {
  try {
    const files = fs.readdirSync(dir).filter((f) => /^look-\d+\.png$/.test(f)).sort();
    for (const f of files.slice(0, Math.max(0, files.length - LOOK_KEEP_SCREENSHOTS))) fs.rmSync(path.join(dir, f), { force: true });
  } catch {
    /* housekeeping only */
  }
}

/** One plain-English line for the chat reply. */
export function describeLook(look: LookResult | undefined): string {
  if (!look) return "";
  if (!look.ran) return ` I could not open it in a browser to look at it (${look.reason}).`;
  if (!look.loaded) return " I opened it in a real browser and the page came up blank — do not trust this build.";
  const parts = [`I opened it in a real browser: it loads`];
  if (look.controls > 0) parts.push(`${look.responded} of ${look.controls} buttons and controls changed the page when clicked once${look.silent.length ? ` (nothing visible happened for: ${look.silent.join(", ")})` : ""}`);
  parts.push(look.errors.length ? `script errors: ${look.errors.slice(0, 2).join(" | ")}` : "no script errors");
  return ` ${parts.join("; ")}.${look.screenshotPath ? " Screenshot attached." : ""} (A click that changes nothing you can see counts as silent, so this is a hint, not proof it works.)`;
}

/**
 * What the run script does after a successful or failed build turn, as one testable function: look (only if the build
 * succeeded), then append the score line. Returns the fields to add to the result JSON.
 */
export function lookAndScore(o: {
  repoPath: string;
  jobsRepoRoot: string;
  result: BuildTurnResult;
  /** The request of this turn, for the project notes. */
  instruction?: string;
  look?: (repoPath: string, outDir: string) => LookResult;
}): { look?: LookResult; lookNote?: string } {
  const base = path.dirname(o.jobsRepoRoot);
  const scoresFile = path.join(base, "build-scores.jsonl");
  const jobFolder = path.basename(o.repoPath);
  if (!o.result.ok) {
    appendBuildScore(scoresFile, scoreOf(jobFolder, o.result, undefined));
    if (o.instruction) appendProjectMemory(o.repoPath, { instruction: o.instruction, result: o.result });
    return {};
  }
  let look: LookResult;
  try {
    look = (o.look ?? lookAtProject)(o.repoPath, path.join(base, "build-looks"));
  } catch (e) {
    look = { ran: false, reason: e instanceof Error ? e.message : String(e) };
  }
  appendBuildScore(scoresFile, scoreOf(jobFolder, o.result, look));
  if (o.instruction) appendProjectMemory(o.repoPath, { instruction: o.instruction, result: o.result, look });
  return { look, lookNote: describeLook(look) + describeAcceptance(o.result.acceptance) };
}
