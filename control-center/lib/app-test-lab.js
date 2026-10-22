/**
 * Health > App Test Lab: what the last run of the Rick App Test Lab saw (scripts/rick-app-test-lab.mts writes
 * <hermes>/rick-app-test-lab/RESULTS.json and a dated run folder with the pictures). Display, plus one safe button that only asks
 * for a run (a request file the doctor picks up in step 3). Nothing here stops Rick or spends anything; no secrets are read.
 */
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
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
/** A picture's file name in words: "02-home" -> "Home shows Working, Needs you and Budget: home"; a failed step says so. */
export function pictureWords(name) {
  const stem = String(name).replace(/\.png$/i, "");
  const flow = FLOW_WORDS[stem.slice(0, 2)];
  const rest = stem.replace(/^\d\d-?/, "").replace(/failed-step-step-\d+-?/, "FAILED here: ").replace(/-/g, " ").replace(/_/g, " ").trim();
  return flow ? `${flow}${rest ? `: ${rest}` : ""}` : rest || stem;
}

/** The three pictures the panel shows (the mockup: Home, Stop confirm, Budget), by file name. */
const KEY_PICTURES = [["02-home.png", "Home"], ["04-stop-sheet.png", "Stop confirm"], ["05-budget.png", "Budget"]];

/** null when the file is not there; { unreadable: true } when it is there but not JSON (said on the page, never hidden). */
function readJson(file) {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
  } catch {
    return { unreadable: true };
  }
}

/** A field key from the lab's request log in words: cursor_models_pct -> "Cursor Models". */
const fieldWords = (key) => String(key).replace(/_pct$/, "").replace(/_usd$/, "").split("_").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");

/** The request rules' details in plain words; the reading rule's detail carries JSON from the runner, which is turned into a sentence. */
export function plainDetail(name, detail) {
  const m = /^(\d+) reading\(s\): (\[.*\])$/.exec(String(detail || ""));
  if (!m) return String(detail || "");
  try {
    const readings = JSON.parse(m[2]);
    const words = readings.map((r) => `${String(r.service || "?")[0].toUpperCase()}${String(r.service || "?").slice(1)}: ${Object.entries(r.values || {}).map(([k, v]) => `${fieldWords(k)} ${v}${/_pct$/.test(k) ? "%" : /_usd$/.test(k) ? " dollars" : ""}`).join(", ")}`);
    return `${m[1]} reading${m[1] === "1" ? "" : "s"} reached the PC (${words.join("; ")})`;
  } catch {
    return `${m[1]} reading(s) reached the PC`;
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
  const base = { reported: false, unreadable: false, pendingRun: pending && !pending.unreadable ? s(pending.requestedAt, 40) : "", pendingFlow: pending && !pending.unreadable ? s(pending.flow, 80) : "", dir };
  if (r && r.unreadable) return { ...base, unreadable: true };
  if (!r || typeof r !== "object" || !Array.isArray(r.flows)) return base;
  const flows = r.flows.map((f) => {
    const name = s(f.name, 80);
    const words = FLOW_WORDS[name.slice(0, 2)] || name;
    return { name, label: words, passed: f.passed === true, seconds: n(f.seconds), failure: s(f.failure, 400), screenshots: (Array.isArray(f.screenshots) ? f.screenshots : []).map((x) => s(x, 120)).filter((x) => SAFE_NAME.test(x)) };
  });
  const missing = (Array.isArray(r.missingFlows) ? r.missingFlows : []).map((x) => s(x, 80)).map((x) => FLOW_WORDS[x.slice(0, 2)] || x);
  const crashes = (Array.isArray(r.crashes) ? r.crashes : []).map((x) => s(x, 300));
  const errors = (Array.isArray(r.errors) ? r.errors : []).map((x) => s(x, 300));
  const checks = (Array.isArray(r.requestChecks) ? r.requestChecks : []).map((c) => ({ name: s(c.name, 80), ok: c.ok === true, detail: plainDetail(s(c.name, 80), s(c.detail, 400)) }));
  const run = path.basename(s(r.runDir, 400)).replace(/[^A-Za-z0-9._-]/g, "");
  const all = flows.flatMap((f) => f.screenshots);
  const key = KEY_PICTURES.filter(([name]) => all.includes(name)).map(([name, caption]) => ({ name, caption }));
  const pictures = (key.length ? key : all.slice(0, 3).map((name) => ({ name, caption: pictureWords(name) }))).map((p) => ({ ...p, url: pictureUrl(run, p.name) }));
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
  // Said only from the acceleration check the Windows half records; "unknown" when the run has none, never a guess.
  const accelText = s(phone.accel, 200);
  const accel = /usable/i.test(accelText) ? "on" : accelText ? "off" : "unknown";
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
    phone: { serial: s(phone.serial, 40), android: s(phone.android, 20), bootedByLab: phone.bootedByLab === true, bootSeconds: n(phone.bootSeconds), accel },
    run,
    pictures,
    allPictures: flows.flatMap((f) => f.screenshots.map((name) => ({ name, caption: pictureWords(name), url: pictureUrl(run, name), failed: !f.passed && /failed-step/.test(name) }))),
  };
}

export const pictureUrl = (run, name) => `/health/app-test-lab/picture?run=${encodeURIComponent(run)}&name=${encodeURIComponent(name)}`;

/** The picture file for a run and a name, or null: both must be plain names and the file must sit inside the lab's runs folder. */
export function picturePath(run, name, env = process.env) {
  if (!SAFE_NAME.test(String(run || "")) || !SAFE_NAME.test(String(name || "")) || !/\.png$/i.test(String(name))) return null;
  const root = path.join(appTestLabDir(env), "runs");
  try {
    // The REAL path (links followed) must stay inside that run's pictures folder: a planted link cannot point anywhere else.
    const pictures = realpathSync(path.resolve(root, run, "pictures"));
    const file = realpathSync(path.join(pictures, name));
    if (!file.startsWith(`${pictures}${path.sep}`)) return null;
    return statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

/** Michael asked for a run: a request file the doctor reads (step 3). Nothing runs from here. */
export function requestRun(env = process.env, now = new Date(), flow = "") {
  const dir = appTestLabDir(env);
  if (!existsSync(dir)) return { ok: false, reason: "The test lab has not run on this PC yet, so there is nothing to ask." };
  let which = "all";
  if (flow) {
    const known = readAppTestLab(env).flows.find((f) => f.name === String(flow));
    if (!known) return { ok: false, reason: "That flow is not one the lab knows." };
    which = known.name;
  }
  writeFileSync(path.join(dir, RUN_REQUEST), JSON.stringify({ requestedAt: now.toISOString(), by: "michael", flows: which === "all" ? "all" : [which], flow: which === "all" ? "" : which }, null, 1));
  return { ok: true, flow: which };
}

const pill = (kind, text) => `<span class="lab-pill lab-${kind}">${escapeHtml(text)}</span>`;
const hidden = (csrf) => `<input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>`;

export function renderAppTestLabHtml(v, csrf = "") {
  const lede = `Rick installs an app on a virtual phone, taps through it like a person, takes pictures of every screen and reads the crash log. Nothing here touches your real phone, accounts or money.`;
  if (!v.reported) {
    const line = v.unreadable
      ? "The last run's results file could not be read (it is there but it is not what the lab writes). The next run replaces it."
      : "No run yet on this PC. The first run is started by hand from Rick's Linux; after that Rick runs the lab on his own when an app change lands.";
    return `<section class="panel lab" aria-labelledby="lab-h"><h2 id="lab-h">App Test Lab <small>display and one safe button</small></h2>
      <p class="spend-note">${escapeHtml(lede)}</p><p class="${v.unreadable ? "lab-bad" : "empty"}">${escapeHtml(line)}</p></section>`;
  }
  const crashPill = v.crashes.length ? pill("r", `${v.crashes.length} crash line${v.crashes.length > 1 ? "s" : ""}`) : pill("g", "crash log clean");
  const frozenPill = v.anr ? pill("r", `${v.anr} frozen screen${v.anr > 1 ? "s" : ""}`) : pill("g", "no frozen screens");
  const rows = v.flows
    .map((f) => `<tr><td>${escapeHtml(f.label)}</td><td class="${f.passed ? "lab-ok" : "lab-bad"}">${f.passed ? "passed" : "failed"}</td><td class="lab-dim">${escapeHtml(tookLabel(f.seconds))}</td></tr>`)
    .concat(v.missing.map((m) => `<tr><td>${escapeHtml(m)}</td><td class="lab-bad">never reported</td><td class="lab-dim">—</td></tr>`))
    .join("");
  const shots = v.pictures.map((p) => `<figure><a href="${escapeHtml(p.url)}" target="_blank" rel="noopener"><img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.caption)}"/></a><figcaption>${escapeHtml(p.caption)}</figcaption></figure>`).join("");
  const one = v.flows.map((f) => `<form method="post" action="/health/app-test-lab/run" class="lab-run" onsubmit="return confirm('Run this one flow on the virtual phone now? It touches nothing real.')">${hidden(csrf)}<input type="hidden" name="flow" value="${escapeHtml(f.name)}"/><button type="submit" class="lab-link">${escapeHtml(f.label)}</button></form>`).join("");
  const button = v.pendingRun
    ? `<span class="lab-tag">${v.pendingFlow ? `One flow requested (${escapeHtml(FLOW_WORDS[v.pendingFlow.slice(0, 2)] || v.pendingFlow)})` : "Run requested"} ${escapeHtml(whenLabel(v.pendingRun))} · waiting for Rick</span>`
    : `<form method="post" action="/health/app-test-lab/run" class="lab-run" onsubmit="return confirm('Run all flows on the virtual phone now? It takes about 3 minutes and touches nothing real.')">${hidden(csrf)}<button type="submit" class="lab-btn">Run all flows now</button></form><details class="lab-one"><summary class="lab-btn lab-btn-plain">Run one flow ▾</summary><div class="lab-one-list">${one}</div></details>`;
  const phoneBig = v.phone.serial ? "Ready" : "Not seen";
  const phoneLine = `Rick phone · Android ${escapeHtml(v.phone.android || "?")}${v.phone.bootedByLab ? ` · started in ${v.phone.bootSeconds} s` : " · was already running"}`;
  return `<section class="panel lab" aria-labelledby="lab-h">
    <h2 id="lab-h">App Test Lab <small>display and one safe button</small></h2>
    <p class="spend-note">${escapeHtml(lede)}</p>
    <div class="lab-grid lab-top">
      <article class="lab-card"><h3>Last run</h3><div class="lab-big ${v.ok ? "lab-ok" : "lab-bad"}">${escapeHtml(v.headline)}</div><div class="lab-dim">${escapeHtml(v.when)} · Rick app build ${escapeHtml(v.build)} · took ${escapeHtml(v.took)}</div><p>${crashPill} ${frozenPill} ${pill("c", `${v.pictureCount} pictures`)}</p>${v.why ? `<p class="lab-why">${escapeHtml(v.why)}</p>` : ""}<p class="lab-dim"><a href="/health/app-test-lab">Open this run</a></p></article>
      <article class="lab-card"><h3>Virtual phone</h3><div class="lab-big">${phoneBig}</div><div class="lab-dim">${phoneLine}</div><p>${v.phone.accel === "on" ? pill("g", "fast mode on") : v.phone.accel === "off" ? pill("a", "slow: no hardware acceleration") : pill("c", "fast mode not checked in this run")} <span class="lab-dim">on Windows</span></p></article>
      <article class="lab-card"><h3>Apps in the lab</h3><div class="lab-big">1</div><div class="lab-dim">Rick app (phone, ${escapeHtml(v.apkMb || "?")} MB, opens in ${escapeHtml(v.coldStart || "?")}). Next: Runelock app when it exists.</div><p>${pill("a", "iPhone: needs a Mac (not set up)")}</p></article>
    </div>
    <div class="lab-grid lab-bottom">
      <article class="lab-card"><h3>Test flows (the taps Rick makes)</h3>
        <table class="lab-table"><tr><th>Flow</th><th>Result</th><th>Time</th></tr>${rows}</table>
        <p class="lab-actions">${button}<span class="lab-dim">Asks you first. Runs only on the virtual phone.</span></p></article>
      <article class="lab-card"><h3>What the last run saw</h3><div class="lab-shots">${shots || `<p class="empty">No pictures in this run.</p>`}</div>
        <p class="lab-dim">Click a picture to open it full size. Crash log: <a href="/health/app-test-lab#crash">open</a> (${v.crashes.length || v.errors.length ? `${v.crashes.length + v.errors.length} line${v.crashes.length + v.errors.length > 1 ? "s" : ""}` : "empty"}).</p></article>
    </div>
    <p class="spend-note">Rick stops nothing and spends nothing because of these results. Once Rick runs the lab on his own, a failed run adds one quiet row to Alerts, once.</p>
  </section>`;
}

/** The run page (the mockup's "run detail"): headline, what went wrong in plain words, every picture, the filtered log. */
export function renderAppTestLabRunHtml(v) {
  if (!v.reported) return `<h1>App Test Lab</h1><p class="lede">${v.unreadable ? "The last run's results file could not be read. The next run replaces it." : "No run yet on this PC."}</p><p><a href="/health">Back to Health</a></p>`;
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
