/**
 * Acceptance replay (Michael, 2026-12-18): the browser check in look.ts says a page loads and its buttons do something; it
 * cannot say the app does the RIGHT thing (2+3 shows 5). So every build is asked to write `acceptance.json`: a few short
 * cases, each a list of real user actions and what should be visible afterwards. This module replays them in the same
 * network-less headless browser, one fresh page per case, and reports each failing step in words. The build wrapper hands
 * those failures back to Rick as a repair turn, exactly like failing tests.
 *
 * Steps (all plain JSON):
 *   {"click": "7"}                         a button/link by its visible text, aria-label or value; or a CSS selector starting with # . [
 *   {"type": "hello", "into": "#name"}     put text in an input or textarea
 *   {"select": "Blue", "in": "#colour"}    choose an option by its text
 *   {"expect": "5", "in": "#display"}      the element's text or value contains it (add "exact": true for equals); no "in" = the whole page
 *   {"expectNot": "NaN"}                   the text must NOT appear
 *   {"wait": 200}                          milliseconds (virtual time, so cheap)
 *
 * It reports what happened; it never says the app is right beyond the cases it was given. A spec the model wrote wrongly
 * fails like a wrong app would, and the repair turn can fix either.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { candidateBrowsers, copyProject, inlineLocalScripts, isolationFlags, toBrowserPath, workRoot } from "./look";

export const ACCEPTANCE_FILE = "acceptance.json";
export const ACCEPTANCE_MAX_CASES = 4;
export const ACCEPTANCE_MAX_STEPS = 40;
export const ACCEPTANCE_CASE_TIMEOUT_MS = 30_000;

export type AcceptanceCaseResult = { name: string; passed: boolean; failures: string[] };
export type AcceptanceResult =
  | { status: "none"; reason: string }
  | { status: "could_not_run"; reason: string }
  | { status: "passed" | "failed"; cases: AcceptanceCaseResult[] };

type Step = Record<string, unknown>;
export type AcceptanceCase = { name: string; steps: Step[] };

/** Reads and checks acceptance.json. Returns the cases, or a plain reason it cannot be used. */
export function readAcceptanceSpec(repoPath: string): { ok: true; cases: AcceptanceCase[] } | { ok: false; status: "none" | "could_not_run"; reason: string } {
  const file = path.join(repoPath, ACCEPTANCE_FILE);
  if (!fs.existsSync(file)) return { ok: false, status: "none", reason: `no ${ACCEPTANCE_FILE} was written, so nothing checks that the app gives the right answers` };
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return { ok: false, status: "could_not_run", reason: `${ACCEPTANCE_FILE} is not valid JSON (${e instanceof Error ? e.message.slice(0, 80) : "parse error"})` };
  }
  const list = (raw as { cases?: unknown })?.cases;
  if (!Array.isArray(list) || !list.length) return { ok: false, status: "could_not_run", reason: `${ACCEPTANCE_FILE} has no "cases" list` };
  const cases: AcceptanceCase[] = [];
  for (const [i, c] of list.slice(0, ACCEPTANCE_MAX_CASES).entries()) {
    const steps = (c as { steps?: unknown })?.steps;
    if (!Array.isArray(steps) || !steps.length) return { ok: false, status: "could_not_run", reason: `case ${i + 1} in ${ACCEPTANCE_FILE} has no "steps"` };
    const clean = steps.slice(0, ACCEPTANCE_MAX_STEPS).filter((s) => s && typeof s === "object" && !Array.isArray(s)) as Step[];
    const known = clean.every((s) => ["click", "type", "select", "expect", "expectNot", "wait"].some((k) => k in s));
    if (!known || !clean.length) return { ok: false, status: "could_not_run", reason: `case ${i + 1} in ${ACCEPTANCE_FILE} has a step that is not click, type, select, expect, expectNot or wait` };
    if (!clean.some((s) => "expect" in s || "expectNot" in s)) return { ok: false, status: "could_not_run", reason: `case ${i + 1} ("${String((c as { name?: unknown }).name ?? "unnamed")}") never checks anything: add at least one expect step` };
    cases.push({ name: String((c as { name?: unknown }).name ?? `case ${i + 1}`).slice(0, 80), steps: clean });
  }
  return { ok: true, cases };
}

/** Runs INSIDE the page. `__STEPS__` is replaced by the case's steps as JSON. Early in the document so load-time errors are seen. */
export const ACCEPTANCE_SCRIPT = `
(function(){
  var STEPS=__STEPS__;
  var out={failures:[],errors:[],done:false};
  window.addEventListener('error',function(e){ if(out.errors.length<3) out.errors.push(String(e.message||'error').slice(0,120)); });
  window.alert=window.confirm=window.prompt=function(){return null;};
  window.open=function(){return null;};
  document.addEventListener('submit',function(e){ e.preventDefault(); },true);
  function norm(s){ return String(s==null?'':s).replace(/\\s+/g,' ').trim(); }
  function low(s){ return norm(s).toLowerCase(); }
  function isCss(t){ return /^[#.\\[]/.test(t)||/^css:/.test(t); }
  function find(t){
    if(isCss(t)){ try{ return document.querySelector(t.replace(/^css:/,'')); }catch(x){ return null; } }
    var els=[].slice.call(document.querySelectorAll('button,a,[role=button],input[type=button],input[type=submit],label,summary,li,td,th,span,div'));
    var want=low(t), exact=[], part=[];
    els.forEach(function(el){
      var texts=[el.innerText,el.value,el.getAttribute('aria-label'),el.getAttribute('title')];
      for(var i=0;i<texts.length;i++){ var s=low(texts[i]); if(!s) continue; if(s===want){ exact.push(el); return; } if(s.indexOf(want)>=0&&s.length<=want.length+12){ part.push(el); return; } }
    });
    var pick=exact.length?exact:part;
    // prefer real controls over wrapping containers
    var ctl=pick.filter(function(e){ return /^(BUTTON|A|INPUT|LABEL|SUMMARY)$/.test(e.tagName)||e.getAttribute('role')==='button'; });
    var use=ctl.length?ctl:pick;
    return use.length?use[0]:null;
  }
  function textOf(el){ if(!el) return norm(document.body.innerText); return norm(el.tagName==='INPUT'||el.tagName==='TEXTAREA'||el.tagName==='SELECT'?el.value:el.innerText||el.textContent); }
  function fail(i,s,msg){ out.failures.push('step '+(i+1)+' '+JSON.stringify(s).slice(0,90)+': '+msg); }
  function wait(ms){ return new Promise(function(r){ setTimeout(r,ms); }); }
  async function run(){
    await wait(300);
    for(var i=0;i<STEPS.length;i++){
      var s=STEPS[i];
      try{
        if('click' in s){ var el=find(String(s.click)); if(!el){ fail(i,s,'no button, link or element with that text or selector'); break; } el.click(); }
        else if('type' in s){ var t=find(String(s.into)); if(!t){ fail(i,s,'no input found for "into"'); break; } t.focus&&t.focus(); t.value=String(s.type); t.dispatchEvent(new Event('input',{bubbles:true})); t.dispatchEvent(new Event('change',{bubbles:true})); }
        else if('select' in s){ var sel=find(String(s['in'])); if(!sel||!sel.options){ fail(i,s,'no dropdown found for "in"'); break; } var ok=false; for(var k=0;k<sel.options.length;k++){ if(low(sel.options[k].text)===low(s.select)||low(sel.options[k].value)===low(s.select)){ sel.selectedIndex=k; ok=true; } } if(!ok){ fail(i,s,'no option with that text'); break; } sel.dispatchEvent(new Event('input',{bubbles:true})); sel.dispatchEvent(new Event('change',{bubbles:true})); }
        else if('expect' in s||'expectNot' in s){
          var isNot='expectNot' in s; var want=norm(isNot?s.expectNot:s.expect); var tgt=s['in']?find(String(s['in'])):null;
          if(s['in']&&!tgt){ fail(i,s,'no element found for "in"'); break; }
          var got=textOf(tgt); var has=s.exact&&!isNot?low(got)===low(want):low(got).indexOf(low(want))>=0;
          if(isNot?has:!has){ fail(i,s,isNot?('"'+want+'" is on the page but should not be (saw "'+got.slice(0,80)+'")'):('expected "'+want+'" but saw "'+got.slice(0,80)+'"')); break; }
        }
        else if('wait' in s){ await wait(Math.min(2000,Number(s.wait)||0)); }
      }catch(x){ fail(i,s,'threw '+String(x&&x.message).slice(0,80)); break; }
      await wait(30);
    }
    out.done=true; finish();
  }
  function finish(){ var pre=document.createElement('pre'); pre.id='__rick_accept'; pre.style.display='none'; pre.textContent=JSON.stringify(out); (document.body||document.documentElement).appendChild(pre); }
  window.addEventListener('load',function(){ run().catch(function(x){ out.failures.push('probe crashed: '+String(x&&x.message).slice(0,80)); out.done=true; finish(); }); });
})();
`;

export function parseAcceptanceDom(dom: string): { failures: string[]; errors: string[]; done: boolean } | null {
  const m = /<pre id="__rick_accept"[^>]*>([\s\S]*?)<\/pre>/.exec(dom);
  if (!m) return null;
  try {
    const text = m[1]!.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&");
    const j = JSON.parse(text) as { failures?: string[]; errors?: string[]; done?: boolean };
    return { failures: j.failures ?? [], errors: j.errors ?? [], done: Boolean(j.done) };
  } catch {
    return null;
  }
}

function injectFirst(html: string, script: string): string {
  const tag = `<script>${script}</script>`;
  for (const re of [/<head\b[^>]*>/i, /<html\b[^>]*>/i, /<!doctype[^>]*>/i]) {
    const m = re.exec(html);
    if (m) return `${html.slice(0, m.index + m[0].length)}${tag}${html.slice(m.index + m[0].length)}`;
  }
  return `${tag}${html}`;
}

/** The whole acceptance check for one project (its own acceptance.json). Never throws. */
export function runAcceptance(repoPath: string): AcceptanceResult {
  try {
    const spec = readAcceptanceSpec(repoPath);
    if (!spec.ok) return { status: spec.status, reason: spec.reason };
    return runAcceptanceCases(repoPath, spec.cases);
  } catch (e) {
    return { status: "could_not_run", reason: e instanceof Error ? e.message : String(e) };
  }
}

/** Replays the given cases (from acceptance.json, or hidden ones from the benchmark) against the project's index.html. Never throws. */
export function runAcceptanceCases(repoPath: string, cases0: AcceptanceCase[]): AcceptanceResult {
  try {
    const index = path.join(repoPath, "index.html");
    if (!fs.existsSync(index)) return { status: "could_not_run", reason: "there is no index.html to run the acceptance cases against" };
    const browser = candidateBrowsers()[0];
    if (!browser) return { status: "could_not_run", reason: "no browser is installed on this machine for the check" };
    const root = workRoot(browser.windows);
    if (!root) return { status: "could_not_run", reason: "could not find a temp folder the browser can read" };
    const work = fs.mkdtempSync(path.join(root, "rick-accept-"));
    try {
      const cases: AcceptanceCaseResult[] = [];
      for (const [n, c] of cases0.entries()) {
        const dir = path.join(work, `case${n}`);
        const copied = copyProject(repoPath, dir);
        if (!copied.ok) return { status: "could_not_run", reason: copied.reason ?? "could not copy the project" };
        const html = injectFirst(inlineLocalScripts(fs.readFileSync(index, "utf8"), dir), ACCEPTANCE_SCRIPT.replace("__STEPS__", () => JSON.stringify(c.steps).replace(/</g, "\\u003c")));
        fs.writeFileSync(path.join(dir, "index.html"), html);
        const r = spawnSync(
          browser.cmd,
          [...isolationFlags(toBrowserPath(path.join(work, `profile${n}`), browser.windows)), "--window-size=1100,800", "--virtual-time-budget=15000", "--dump-dom", `file:///${toBrowserPath(path.join(dir, "index.html"), browser.windows).replace(/\\/g, "/")}`],
          { encoding: "utf8", timeout: ACCEPTANCE_CASE_TIMEOUT_MS, maxBuffer: 20_000_000 },
        );
        const got = parseAcceptanceDom(r.stdout || "");
        if (!got) {
          cases.push({ name: c.name, passed: false, failures: ["the page produced no result (it may have crashed or hung before the steps could run)"] });
        } else if (!got.done) {
          cases.push({ name: c.name, passed: false, failures: ["the steps did not finish in time", ...got.failures] });
        } else {
          cases.push({ name: c.name, passed: got.failures.length === 0, failures: got.failures });
        }
      }
      return { status: cases.every((x) => x.passed) ? "passed" : "failed", cases };
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  } catch (e) {
    return { status: "could_not_run", reason: e instanceof Error ? e.message : String(e) };
  }
}

/** One plain sentence for the chat reply. */
export function describeAcceptance(a: AcceptanceResult | undefined): string {
  if (!a) return "";
  if (a.status === "none") return ` I did not check that the answers are right: ${a.reason}.`;
  if (a.status === "could_not_run") return ` I could not run the answer checks (${a.reason}).`;
  const total = a.cases.length;
  const ok = a.cases.filter((c) => c.passed).length;
  if (a.status === "passed") return ` Answer checks: ${ok} of ${total} real-use cases passed (${a.cases.map((c) => c.name).join("; ")}).`;
  const bad = a.cases.filter((c) => !c.passed);
  return ` Answer checks: only ${ok} of ${total} real-use cases passed. Failing: ${bad.map((c) => `"${c.name}" — ${c.failures[0] ?? "failed"}`).slice(0, 2).join(" | ")}.`;
}

/** What a repair turn is told when the answer checks fail. */
export function buildAcceptanceRepairText(a: AcceptanceResult): string {
  if (a.status !== "failed") return "";
  const lines = a.cases.filter((c) => !c.passed).map((c) => `- case "${c.name}": ${c.failures.join("; ")}`);
  return (
    `The real-use cases in ${ACCEPTANCE_FILE}, replayed in a browser by clicking the page, fail:\n${lines.join("\n")}\n` +
    `Fix the app so it does what each case expects. If a case itself is wrong (it clicks a label that is not on the page, or expects something the request never asked for), fix ${ACCEPTANCE_FILE} instead, but do not weaken it just to pass: every case must still check a real result.`
  );
}
