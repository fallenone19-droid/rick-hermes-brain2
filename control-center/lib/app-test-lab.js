/**
 * Health > App Test Lab: what the last run of the Rick App Test Lab saw (scripts/rick-app-test-lab.mts writes
 * <hermes>/rick-app-test-lab/RESULTS.json and a dated run folder with the pictures). Display, plus one safe button that only asks
 * for a run (a request file the doctor picks up in step 3). Nothing here stops Rick or spends anything; no secrets are read.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { escapeHtml } from "./html.js";
import { hermesHome } from "./poll-status.js";

export function appTestLabDir(env = process.env) {
  if (env.RICK_APP_TEST_LAB_DIR && String(env.RICK_APP_TEST_LAB_DIR).trim()) return path.resolve(String(env.RICK_APP_TEST_LAB_DIR).trim());
  return path.join(hermesHome(env), "rick-app-test-lab");
}

const RUN_REQUEST = "RUN-REQUEST.json";
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

/** The flows in plain words (the approved mockup's wording); an unknown flow keeps its own name. */
const FLOW_WORDS = {
  "01": "Open the app and sign in",
  "02": "Home shows Working, Needs you and Budget",
  "03": "Pause Rick: confirm sheet opens, Cancel changes nothing",
  "04": "STOP EVERYTHING: only opens the confirm sheet",
  "05": "Open Budget, type a reading, Save",
  "06": "Wrong password is refused, nothing is signed in",
  "07": "Approvals with nothing waiting says so",
  "08": "PC off: the app says it cannot reach Rick and stays alive",
  "09": "Kill the app and open it again: still signed in",
};
/** The three pictures the panel shows (the mockup: Home, Stop confirm, Budget), by file name. */
const KEY_PICTURES = [["02-home.png", "Home"], ["04-stop-sheet.png", "Stop confirm"], ["05-budget.png", "Budget"]];

function readJson(file) {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
  } catch {
    return null;
  }
}

const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const s = (v, max = 300) => String(v ?? "").slice(0, max);

/** "Wed 22 Oct, 10:54 AM" in the PC's own time zone. */
export function whenLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).replace(",", "").replace(/ (\d{1,2} \w{3})/, ", $1,");
}

export function tookLabel(seconds) {
  const sec = Math.round(n(seconds));
  if (sec < 60) return `${sec} s`;
  return `${Math.floor(sec / 60)} min ${sec % 60} s`;
}

/** Everything the panel and the run page show, from RESULTS.json alone. Allowlisted fields; no paths from the file are trusted. */
export function readAppTestLab(env = process.env) {
  const dir = appTestLabDir(env);
  const r = readJson(path.join(dir, "RESULTS.json"));
  const pending = readJson(path.join(dir, RUN_REQUEST));
  const base = { reported: false, pendingRun: pending ? s(pending.requestedAt, 40) : "", dir };
  if (!r || typeof r !== "object" || !Array.isArray(r.flows)) return base;
  const flows = r.flows.map((f) => {
    const name = s(f.name, 80);
    const words = FLOW_WORDS[name.slice(0, 2)] || name;
    return { name, label: words, passed: f.passed === true, seconds: n(f.seconds), failure: s(f.failure, 400), screenshots: (Array.isArray(f.screenshots) ? f.screenshots : []).map((x) => s(x, 120)).filter((x) => SAFE_NAME.test(x)) };
  });
  const missing = (Array.isArray(r.missingFlows) ? r.missingFlows : []).map((x) => s(x, 80));
  const crashes = (Array.isArray(r.crashes) ? r.crashes : []).map((x) => s(x, 300));
  const errors = (Array.isArray(r.errors) ? r.errors : []).map((x) => s(x, 300));
  const checks = (Array.isArray(r.requestChecks) ? r.requestChecks : []).map((c) => ({ name: s(c.name, 80), ok: c.ok === true, detail: s(c.detail, 300) }));
  const run = path.basename(s(r.runDir, 400)).replace(/[^A-Za-z0-9._-]/g, "");
  const all = flows.flatMap((f) => f.screenshots);
  const key = KEY_PICTURES.filter(([name]) => all.includes(name)).map(([name, caption]) => ({ name, caption }));
  const pictures = (key.length ? key : all.slice(0, 3).map((name) => ({ name, caption: name.replace(/\.png$/, "") }))).map((p) => ({ ...p, url: pictureUrl(run, p.name) }));
  const passed = flows.filter((f) => f.passed).length;
  const expected = flows.length + missing.length;
  const failed = flows.filter((f) => !f.passed);
  const error = s(r.error, 300);
  const ok = r.ok === true;
  const anr = crashes.filter((c) => /ANR in /.test(c)).length;
  const headline = error
    ? "The run did not finish"
    : ok
      ? `${passed} of ${expected} flows passed`
      : missing.length && !failed.length
        ? `${missing.length} of ${expected} flows never reported`
        : `${failed.length} of ${expected} flows failed`;
  const why = error
    ? error
    : failed.length
      ? `"${failed[0].label}": ${failed[0].failure || "the flow stopped"}. Rick stopped the flow there and kept the pictures and the log.`
      : missing.length
        ? `The run never reported ${missing.join(", ")}.`
        : crashes.length
          ? `The app crashed or froze: ${crashes[0]}`
          : errors.length
            ? `The app wrote an unexpected error line: ${errors[0]}`
            : checks.some((c) => !c.ok)
              ? `A request rule was broken: ${checks.filter((c) => !c.ok).map((c) => `${c.name} (${c.detail})`).join("; ")}`
              : "";
  const phone = r.phone && typeof r.phone === "object" ? r.phone : {};
  const accelOn = /usable/i.test(s(phone.accel, 200)) || (!phone.bootedByLab && !s(phone.accel, 200));
  return {
    ...base,
    reported: true,
    ok,
    headline,
    why,
    ranAt: s(r.ranAt, 40),
    when: whenLabel(s(r.ranAt, 40)),
    build: s(r.apk?.versionName, 20),
    apkMb: n(r.apk?.sizeBytes) ? (n(r.apk.sizeBytes) / 1048576).toFixed(1) : "",
    took: tookLabel(flows.reduce((a, f) => a + f.seconds, 0)),
    coldStart: n(r.coldStartSeconds) ? `${n(r.coldStartSeconds).toFixed(0)} s` : "",
    pictureCount: all.length,
    crashes,
    errors,
    anr,
    checks,
    flows,
    missing,
    phone: { serial: s(phone.serial, 40), android: s(phone.android, 20), bootedByLab: phone.bootedByLab === true, bootSeconds: n(phone.bootSeconds), accelOn },
    run,
    pictures,
    allPictures: flows.flatMap((f) => f.screenshots.map((name) => ({ name, caption: name.replace(/\.png$/, ""), url: pictureUrl(run, name), failed: !f.passed && /failed-step/.test(name) }))),
  };
}

export const pictureUrl = (run, name) => `/health/app-test-lab/picture?run=${encodeURIComponent(run)}&name=${encodeURIComponent(name)}`;

/** The picture file for a run and a name, or null: both must be plain names and the file must sit inside the lab's runs folder. */
export function picturePath(run, name, env = process.env) {
  if (!SAFE_NAME.test(String(run || "")) || !SAFE_NAME.test(String(name || "")) || !/\.png$/i.test(String(name))) return null;
  const root = path.join(appTestLabDir(env), "runs");
  const file = path.resolve(root, run, "pictures", name);
  if (!file.startsWith(`${path.resolve(root)}${path.sep}`)) return null;
  try {
    return statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

/** Michael asked for a run: a request file the doctor reads (step 3). Nothing runs from here. */
export function requestRun(env = process.env, now = new Date()) {
  const dir = appTestLabDir(env);
  if (!existsSync(dir)) return { ok: false, reason: "The test lab has not run on this PC yet, so there is nothing to ask." };
  writeFileSync(path.join(dir, RUN_REQUEST), JSON.stringify({ requestedAt: now.toISOString(), by: "michael", flows: "all" }, null, 1));
  return { ok: true };
}

const pill = (kind, text) => `<span class="lab-pill lab-${kind}">${escapeHtml(text)}</span>`;
const hidden = (csrf) => `<input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>`;

export function renderAppTestLabHtml(v, csrf = "") {
  const lede = `Rick installs an app on a virtual phone, taps through it like a person, takes pictures of every screen and reads the crash log. Nothing here touches your real phone, accounts or money.`;
  if (!v.reported) {
    return `<section class="panel lab" aria-labelledby="lab-h"><h2 id="lab-h">App Test Lab <small>display and one safe button</small></h2>
      <p class="spend-note">${escapeHtml(lede)}</p><p class="empty">No run yet on this PC. The first run is started by hand: <code>npx tsx scripts/rick-app-test-lab.mts</code>.</p></section>`;
  }
  const crashPill = v.crashes.length ? pill("r", `${v.crashes.length} crash line${v.crashes.length > 1 ? "s" : ""}`) : pill("g", "crash log clean");
  const frozenPill = v.anr ? pill("r", `${v.anr} frozen screen${v.anr > 1 ? "s" : ""}`) : pill("g", "no frozen screens");
  const rows = v.flows
    .map((f) => `<tr><td>${escapeHtml(f.label)}</td><td class="${f.passed ? "lab-ok" : "lab-bad"}">${f.passed ? "passed" : "failed"}</td><td class="lab-dim">${escapeHtml(tookLabel(f.seconds))}</td></tr>`)
    .concat(v.missing.map((m) => `<tr><td>${escapeHtml(m)}</td><td class="lab-bad">never reported</td><td class="lab-dim">—</td></tr>`))
    .join("");
  const shots = v.pictures.map((p) => `<figure><a href="${escapeHtml(p.url)}" target="_blank" rel="noopener"><img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.caption)}"/></a><figcaption>${escapeHtml(p.caption)}</figcaption></figure>`).join("");
  const button = v.pendingRun
    ? `<span class="lab-tag">Run requested ${escapeHtml(whenLabel(v.pendingRun))} · waiting for Rick</span>`
    : `<form method="post" action="/health/app-test-lab/run" class="lab-run" onsubmit="return confirm('Run all flows on the virtual phone now? It takes about 3 minutes and touches nothing real.')">${hidden(csrf)}<button type="submit" class="lab-btn">Run all flows now</button></form>`;
  const phoneBig = v.phone.serial ? "Ready" : "Not seen";
  const phoneLine = `Rick phone · Android ${escapeHtml(v.phone.android || "?")}${v.phone.bootedByLab ? ` · started in ${v.phone.bootSeconds} s` : " · was already running"}`;
  return `<section class="panel lab" aria-labelledby="lab-h">
    <h2 id="lab-h">App Test Lab <small>display and one safe button</small></h2>
    <p class="spend-note">${escapeHtml(lede)}</p>
    <div class="lab-grid lab-top">
      <article class="lab-card"><h3>Last run</h3><div class="lab-big ${v.ok ? "lab-ok" : "lab-bad"}">${escapeHtml(v.headline)}</div><div class="lab-dim">${escapeHtml(v.when)} · Rick app build ${escapeHtml(v.build)} · took ${escapeHtml(v.took)}</div><p>${crashPill} ${frozenPill} ${pill("c", `${v.pictureCount} pictures`)}</p>${v.why ? `<p class="lab-why">${escapeHtml(v.why)}</p>` : ""}<p class="lab-dim"><a href="/health/app-test-lab">Open this run</a></p></article>
      <article class="lab-card"><h3>Virtual phone</h3><div class="lab-big">${phoneBig}</div><div class="lab-dim">${phoneLine}</div><p>${v.phone.accelOn ? pill("g", "fast mode on") : pill("a", "slow: no hardware acceleration")} <span class="lab-dim">on Windows</span></p></article>
      <article class="lab-card"><h3>Apps in the lab</h3><div class="lab-big">1</div><div class="lab-dim">Rick app (phone, ${escapeHtml(v.apkMb || "?")} MB, opens in ${escapeHtml(v.coldStart || "?")}). Next: Runelock app when it exists.</div><p>${pill("a", "iPhone: needs a Mac (not set up)")}</p></article>
    </div>
    <div class="lab-grid lab-bottom">
      <article class="lab-card"><h3>Test flows (the taps Rick makes)</h3>
        <table class="lab-table"><tr><th>Flow</th><th>Result</th><th>Time</th></tr>${rows}</table>
        <p class="lab-actions">${button}<span class="lab-dim">Asks you first. Runs only on the virtual phone.</span></p></article>
      <article class="lab-card"><h3>What the last run saw</h3><div class="lab-shots">${shots || `<p class="empty">No pictures in this run.</p>`}</div>
        <p class="lab-dim">Click a picture to open it full size. Crash log: <a href="/health/app-test-lab#crash">open</a> (${v.crashes.length || v.errors.length ? `${v.crashes.length + v.errors.length} line${v.crashes.length + v.errors.length > 1 ? "s" : ""}` : "empty"}).</p></article>
    </div>
    <p class="spend-note">Rick stops nothing and spends nothing because of these results. A failed run adds one quiet row to Alerts, once (step 3).</p>
  </section>`;
}

/** The run page (the mockup's "run detail"): headline, what went wrong in plain words, every picture, the filtered log. */
export function renderAppTestLabRunHtml(v) {
  if (!v.reported) return `<h1>App Test Lab</h1><p class="lede">No run yet on this PC.</p><p><a href="/health">Back to Health</a></p>`;
  const steps = v.allPictures.map((p) => `<figure class="${p.failed ? "lab-failed" : ""}"><a href="${escapeHtml(p.url)}" target="_blank" rel="noopener"><img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.caption)}"/></a><figcaption>${escapeHtml(p.caption)}${p.failed ? ": FAILED here" : ""}</figcaption></figure>`).join("");
  const log = [...v.crashes, ...v.errors];
  const checks = v.checks.map((c) => `<tr><td>${escapeHtml(c.name)}</td><td class="${c.ok ? "lab-ok" : "lab-bad"}">${c.ok ? "ok" : "broken"}</td><td class="lab-dim">${escapeHtml(c.detail)}</td></tr>`).join("");
  const failed = v.flows.filter((f) => !f.passed).length + v.missing.length;
  return `<p class="crumb"><a href="/health">Health</a> › App Test Lab › Run of ${escapeHtml(v.when)}</p>
    <h1>${escapeHtml(v.headline)}${failed === 1 ? `: "${escapeHtml((v.flows.find((f) => !f.passed) || { label: v.missing[0] || "" }).label)}"` : ""}</h1>
    <p class="lede">Rick app build ${escapeHtml(v.build)} · virtual phone Android ${escapeHtml(v.phone.android || "?")} · ${failed ? pill("r", `${failed} failed`) : ""} ${pill("g", `${v.flows.filter((f) => f.passed).length} passed`)}</p>
    ${v.why ? `<div class="lab-why-box"><b>What went wrong, in plain words:</b> ${escapeHtml(v.why)}</div>` : `<p class="lab-ok">Every flow passed. Nothing to fix.</p>`}
    <section class="panel lab"><h2>Step by step (the picture after each tap)</h2><div class="lab-shots lab-steps">${steps || `<p class="empty">No pictures.</p>`}</div></section>
    <section class="panel lab" id="crash"><h2>Crash log (filtered)</h2><pre class="lab-log">${escapeHtml(log.length ? log.join("\n") : "no crash, no ANR, no unexpected error line")}</pre></section>
    <section class="panel lab"><h2>What the stand-in PC received</h2><table class="lab-table"><tr><th>Rule</th><th>Result</th><th>Detail</th></tr>${checks}</table></section>
    <p class="spend-note">Rick stops nothing and spends nothing because of this run. Pictures and the log stay in the run folder on this PC.</p>`;
}
