/**
 * Command Center Home. One page, one stylesheet (public/home.css).
 * Layout follows the owner mockup (art/exact-reference/REFERENCE_SOURCE.png);
 * every number comes from lib/home-data.js. Missing data shows "—".
 * Name, persona, art, and colors come from the theme (lib/theme.js).
 */
import { budgetHermesHome, buildBudgetView } from "./budget-view.js";
import { escapeHtml } from "./html.js";
import { SAFETY } from "./gates.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { brandMarkSvg, isNavActive, navIconSvg, partitionNavForComingSoon } from "./nav.js";
import { runtimeIdentityFooterHtml } from "./runtime-identity.js";
import { buildHomeModel, readHomeSources } from "./home-data.js";
import { loadTheme } from "./theme.js";
import { readPause } from "./rick-pause.js";

/** Unknown system state never counts as healthy. */
export const UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY = false;

const dash = (v) => (v == null || v === "" ? "—" : String(v));

function humanState(state) {
  const s = String(state || "").replace(/_/g, " ").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function clockTime(iso) {
  const s = String(iso || "");
  return s.length >= 16 ? s.slice(11, 16) : "—";
}

/** Sparkline from real counts. No history draws a flat dashed line. */
export function sparklineSvg(values, note = "") {
  const w = 120;
  const h = 34;
  if (!Array.isArray(values) || values.length < 2) {
    return `<svg class="spark spark-empty" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="No history"><title>No history</title><line x1="0" y1="${h - 4}" x2="${w}" y2="${h - 4}"/></svg>`;
  }
  const max = Math.max(1, ...values);
  const step = w / (values.length - 1);
  const pts = values
    .map((v, i) => `${(i * step).toFixed(1)},${(h - 3 - (v / max) * (h - 8)).toFixed(1)}`)
    .join(" ");
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(note)}"><title>${escapeHtml(note)}</title><polyline points="${pts}"/></svg>`;
}

function ringSvg(pct, kind) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const filled = pct == null ? 0 : (Math.max(0, Math.min(100, pct)) / 100) * c;
  return `<svg class="ring ring-${kind}" viewBox="0 0 56 56" aria-hidden="true"><circle class="ring-track" cx="28" cy="28" r="${r}"/><circle class="ring-fill" cx="28" cy="28" r="${r}" stroke-dasharray="${filled.toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 28 28)"/></svg>`;
}

function donutSvg(rows) {
  const total = rows.reduce((s, r) => s + r.n, 0);
  const r = 46;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const segs = total
    ? rows
        .filter((row) => row.n > 0)
        .map((row) => {
          const len = (row.n / total) * c;
          const seg = `<circle class="donut-seg seg-${row.id}" cx="60" cy="60" r="${r}" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 60 60)"/>`;
          offset += len;
          return seg;
        })
        .join("")
    : "";
  return `<svg class="donut" viewBox="0 0 120 120" aria-hidden="true"><circle class="donut-track" cx="60" cy="60" r="${r}"/>${segs}</svg>`;
}

const KPI_ICONS = {
  "michael-time": '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  agents: '<rect x="6" y="8" width="12" height="10" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M3 13h3M18 13h3"/>',
  running: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  completed: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  uptime: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  memory: '<path d="M4 7l8-4 8 4-8 4z"/><path d="M4 12l8 4 8-4M4 17l8 4 8-4"/>',
  health: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
};

function icon(paths) {
  return `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

function kpiTile(k) {
  const side =
    k.ring !== undefined
      ? ringSvg(k.ring, k.kind || "neutral")
      : sparklineSvg(k.spark, k.sparkNote || "");
  return `<article class="kpi kpi-${k.id}" data-kpi="${k.id}">
    ${icon(KPI_ICONS[k.id] || KPI_ICONS.health)}
    <div class="kpi-body">
      <p class="kpi-label">${escapeHtml(k.label)}</p>
      <p class="kpi-value">${escapeHtml(dash(k.value))}${k.unit ? `<small> ${escapeHtml(k.unit)}</small>` : ""}</p>
      <p class="kpi-sub${k.kind ? ` tone-${k.kind}` : ""}">${escapeHtml(dash(k.sub))}</p>
    </div>
    <div class="kpi-side">${side}</div>
  </article>`;
}

function agentCard(a) {
  const art = a.art
    ? `<img src="${escapeHtml(a.art)}" alt="" width="150" height="130" loading="lazy" decoding="async"/>`
    : `<span class="agent-art-empty" aria-hidden="true"></span>`;
  return `<a class="agent-card${a.status === "Working" ? " agent-working" : ""}" href="/multi-ai/agents/${encodeURIComponent(a.id)}" data-agent="${escapeHtml(a.id)}">
    <div class="agent-art">${art}</div>
    <p class="agent-name">${escapeHtml(a.name)}</p>
    <p class="agent-role">${escapeHtml(a.role || "—")}</p>
    <p class="agent-status tone-${escapeHtml(a.statusKind)}"><i class="dot"></i>${escapeHtml(a.status)}</p>
    <p class="agent-task">${a.task ? escapeHtml(a.task) : "No active task"}</p>
    <p class="agent-foot"><span>${escapeHtml(String(a.done))} done</span><span>${escapeHtml(a.model || "—")}</span></p>
  </a>`;
}

function taskRow(t) {
  return `<li class="task" data-task="${escapeHtml(t.id)}">
    <span class="task-ico tone-${t.tone} stage-${t.stage}" aria-hidden="true">${t.stepNumber == null ? (t.tone === "escalated" ? "!" : "…") : t.stepNumber}</span>
    <div class="task-main">
      <a class="task-title" href="/roadmap#${escapeHtml(t.id)}">${escapeHtml(t.title)}</a>
      <p class="task-meta"><span class="tag">${escapeHtml(t.agent || "Unassigned")}</span>${escapeHtml(t.roadmapItem || "")}${t.pr ? ` · PR ${escapeHtml(String(t.pr))}` : ""}</p>
      <svg class="bar bar-${t.tone}" viewBox="0 0 100 4" preserveAspectRatio="none" role="progressbar" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${t.stage}" aria-label="Pipeline stage"><rect class="bar-track" width="100" height="4" rx="2"/><rect class="bar-fill" width="${Math.max(2, t.stagePct)}" height="4" rx="2"/></svg>
    </div>
    <div class="task-stage"><strong>${escapeHtml(t.stageLabel)}</strong><span>${escapeHtml(humanState(t.state))}</span></div>
  </li>`;
}

function feedRow(f) {
  return `<li class="feed-row feed-${escapeHtml(f.kind)}">
    <time datetime="${escapeHtml(f.at)}">${escapeHtml(clockTime(f.at))}</time>
    <i class="feed-dot" aria-hidden="true"></i>
    <div><strong>${escapeHtml(f.source)}</strong> <span>${escapeHtml(f.text)}</span></div>
  </li>`;
}

function hidden(csrf) {
  return `<input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>`;
}

/** The Budget tile (display only): each plan and pay-as-you-go service with its bars, the date of the last reading and a one-tap "update reading" form. Rick stops nothing because of these numbers. */
export function spendPanel(env = process.env, csrf = "") {
  const view = buildBudgetView(budgetHermesHome(env), new Date(), env);
  // The PC mockup's own row labels (the phone's differ a little), and which bars are the "main usage" bars (cyan).
  const pcLabel = { openai: "Left of what you loaded", cursor_ondemand: "Cursor limit", research: "This week" };
  const mainBar = (s, i) => (s.id === "claude" && i === 0) || s.id === "openai";
  const card = (s) => {
    const rows = s.rows
      .map((r, i) => {
        const label = pcLabel[s.id] || r.label;
        return `<div class="budget-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(r.text)}</strong>${r.pct == null ? "" : `<progress class="budget-${r.level}${mainBar(s, i) && r.level === "ok" ? " budget-main" : ""}" value="${r.pct}" max="100" aria-label="${escapeHtml(s.title)} ${escapeHtml(label)}"></progress>`}</div>`;
      })
      .join("");
    const pill = s.reading ? `<small class="budget-pill${s.reading.live ? " live" : ""}">${s.reading.live ? "live" : `last reading &middot; ${escapeHtml(s.reading.label)}`}</small>` : `<small class="budget-pill">no reading yet</small>`;
    const form = !s.canUpdate
      ? `<span class="budget-tag">Counted by Rick</span>`
      : `<details class="budget-update"><summary>Update reading</summary><form method="post" action="/budget/reading">${hidden(csrf)}<input type="hidden" name="service" value="${escapeHtml(s.id)}"/>${s.fields
          .map((f) => `<label>${escapeHtml(f.label)} (${f.unit === "%" ? "%" : "$"}) <input name="${escapeHtml(f.key)}" inputmode="decimal" autocomplete="off"/></label>`)
          .join("")}<button type="submit">Save reading</button></form></details>`;
    return `<article class="budget-card budget-${s.level}"><h3>${escapeHtml(s.title)} ${pill}</h3>${rows}<p class="spend-note">${escapeHtml(s.note)}</p>${form}</article>`;
  };
  return `<section class="panel spend" aria-labelledby="spend-h">
    <h2 id="spend-h">Budget <small>display only${view.pill ? ` &middot; ${escapeHtml(view.pill)}` : ""}</small></h2>
    <div class="budget-grid">${view.services.map(card).join("")}</div>
    <p class="spend-note">${escapeHtml(view.footer)} The services' own limits stay as they are.</p>
  </section>`;
}

export function renderModernHome(_counts, extras = {}) {
  const m = extras.model || buildHomeModel(readHomeSources());
  const csrf = extras.csrf || "";
  const t = m.theme;

  const kpis = m.kpis.map(kpiTile).join("");
  const agents = m.orchestration.length
    ? m.orchestration.map(agentCard).join(`<span class="agent-link" aria-hidden="true"></span>`)
    : `<p class="empty">Agent registry not loaded.</p>`;
  const tasks = m.activeTasks.length
    ? `<ul class="tasks">${m.activeTasks.map(taskRow).join("")}</ul>`
    : `<p class="empty">No active task in the ledger.</p>`;
  const feed = m.feed.length
    ? `<ul class="feed" data-home-feed="1">${m.feed.map(feedRow).join("")}</ul>`
    : `<p class="empty">No doctor, land, or gate event on disk.</p>`;
  const flow = m.workflow;
  const running = flow.find((r) => r.id === "running")?.n ?? 0;
  const perf = m.performance;
  const perfMax = Math.max(1, ...perf.bars);
  const perfBars = perf.bars
    .map((n, i) => {
      const h = Math.round(4 + (n / perfMax) * 32);
      return `<rect x="${i * 10}" y="${36 - h}" width="6" height="${h}" rx="1"><title>${n} finished</title></rect>`;
    })
    .join("");
  const models = m.rick.models
    .map((x) => `<li><span>${escapeHtml(x.role)}</span><strong>${escapeHtml(dash(x.name))}</strong><em>${escapeHtml(x.provider)}</em></li>`)
    .join("");
  const rickState = m.rick.paused ? "Paused" : m.rick.online ? "Online" : "Offline";
  const rickKind = m.rick.paused ? "warn" : m.rick.online ? "ok" : "bad";
  const launch = `<form method="post" action="/loop/launch-next">${hidden(csrf)}<button class="qa" type="submit"${m.canLaunch ? "" : ` disabled title="${escapeHtml(m.launchBlockedReason || "")}"`}>${icon('<path d="M7 4l12 8-12 8z"/>')}Launch next task</button></form>`;
  const pause = `<form method="post" action="/kill-switch" data-kill-switch="1">${hidden(csrf)}<input type="hidden" name="enabled" value="${m.killSwitch ? "0" : "1"}"/><button class="qa${m.killSwitch ? " qa-go" : " qa-stop"}" type="submit">${icon(m.killSwitch ? '<path d="M7 4l12 8-12 8z"/>' : '<path d="M8 5v14M16 5v14"/>')}${m.killSwitch ? "Resume loop" : "Pause loop"}</button></form>`;

  return `<div class="home" data-home="1" data-theme-id="${escapeHtml(t.id)}">
  <section class="kpis" aria-label="Key numbers">${kpis}</section>

  <section class="panel orch" aria-labelledby="orch-h">
    <header class="panel-head">
      <div><h2 id="orch-h">Agent Orchestration</h2><p class="panel-sub">${escapeHtml(t.teamLine || "")}${t.teamLine ? " · " : ""}${m.agentCount} specialists in ${m.teamCount} teams</p></div>
      <div class="panel-actions"><a class="btn" href="/multi-ai?view=live">View workflow map</a><a class="btn" href="/multi-ai">All agents</a></div>
    </header>
    <div class="agents">${agents}</div>
  </section>

  <section class="panel tasks-panel" aria-labelledby="tasks-h">
    <header class="panel-head"><h2 id="tasks-h">Active Tasks</h2><a class="btn" href="/roadmap">View all tasks</a></header>
    ${tasks}
  </section>

  <section class="panel feed-panel" aria-labelledby="feed-h">
    <header class="panel-head"><h2 id="feed-h">Live Activity Feed</h2><a class="btn" href="/logs">Logs</a></header>
    ${feed}
    <a class="more" href="/activity">See full activity feed →</a>
  </section>

  <section class="panel rick" aria-labelledby="rick-h">
    <div class="rick-copy">
      <h2 id="rick-h">${escapeHtml(t.name)} <span>| ${escapeHtml(t.orchestratorLabel)}</span></h2>
      <p class="state tone-${rickKind}"><i class="dot"></i>${rickState}</p>
      ${t.quote ? `<blockquote>“${escapeHtml(t.quote)}” <cite>— ${escapeHtml(t.name)}</cite></blockquote>` : ""}
      <p class="label">Primary model</p>
      <p class="model">${escapeHtml(dash(m.rick.chatModel))} <small>chat ${escapeHtml(m.rick.chatStatus)}</small></p>
      <p class="label">Models in the loop</p>
      <ul class="models">${models}</ul>
      <p class="label">Working on</p>
      <p class="current">${escapeHtml(m.rick.currentTask || "No worker is running")}</p>
      <a class="btn btn-primary" href="/chat">Chat with ${escapeHtml(t.name.charAt(0) + t.name.slice(1).toLowerCase())}</a>
    </div>
    ${t.art.avatar ? `<img class="rick-art" src="${escapeHtml(t.art.avatar)}" alt="" width="195" height="255" decoding="async"/>` : ""}
  </section>

  ${spendPanel(process.env, csrf)}

  <section class="panel perf" aria-labelledby="perf-h">
    <h2 id="perf-h">Performance (24h)</h2>
    <div class="perf-grid">
      <div><span>Tasks completed</span><strong>${perf.completed24}</strong></div>
      <div><span>Worker success</span><strong>${perf.successRate == null ? "—" : `${perf.successRate}%`}</strong></div>
      <div><span>Avg. worker time</span><strong>${perf.avgMinutes == null ? "—" : `${perf.avgMinutes}m`}</strong></div>
      <svg class="perf-bars" viewBox="0 0 56 36" role="img" aria-label="Worker jobs finished, 4-hour buckets">${perfBars}</svg>
    </div>
  </section>

  <section class="panel flow" aria-labelledby="flow-h">
    <h2 id="flow-h">Workflow Overview</h2>
    <div class="flow-body">
      <div class="donut-wrap">${donutSvg(flow)}<p class="donut-center"><strong>${running}</strong><span>Running</span></p></div>
      <ul class="legend">${flow.map((r) => `<li><i class="sw seg-${r.id}"></i><strong>${r.n}</strong>${escapeHtml(r.label)}</li>`).join("")}</ul>
    </div>
  </section>

  <section class="panel qa-panel" aria-labelledby="qa-h">
    <h2 id="qa-h">Quick Actions</h2>
    <div class="qa-grid">
      <a class="qa qa-primary" href="/approvals">${icon('<path d="M9 12l2 2 4-4"/><rect x="3" y="4" width="18" height="16" rx="2"/>')}Approvals${m.approvalsPending ? ` <b class="count">${m.approvalsPending}</b>` : ""}</a>
      ${launch}
      ${pause}
      <a class="qa" href="/opportunities">${icon('<path d="M12 3l2.2 4.5 4.8.7-3.5 3.4.8 4.9L12 14.8l-4.3 1.7.8-4.9L5 8.2l4.8-.7z"/>')}Opportunities</a>
    </div>
  </section>
</div>`;
}

function navHtml(pathName) {
  const { primaryGroups, comingSoonItems } = partitionNavForComingSoon();
  const link = (item) =>
    `<a href="${item.href}" class="nav-link${isNavActive(pathName, item.href) ? " active" : ""}">${navIconSvg(item.icon || "system")}<span>${escapeHtml(item.label)}</span></a>`;
  const groups = primaryGroups
    .map((g) => `<div class="nav-group" data-id="${escapeHtml(g.id)}"><p class="nav-label">${escapeHtml(g.label)}</p>${g.items.map(link).join("")}</div>`)
    .join("");
  const soon = comingSoonItems.length
    ? `<details class="nav-group nav-soon nav-coming-soon" data-id="coming-soon"><summary class="nav-label">Coming soon <b>${comingSoonItems.length}</b></summary>${comingSoonItems.map(link).join("")}</details>`
    : "";
  return groups + soon;
}

function statusHtml(s) {
  const pct = (v) => (v == null ? "—" : `${v}%`);
  return `<section class="status" aria-label="System status">
    <p class="status-title">Mission status</p>
    <p class="status-line tone-${s.kind}"><i class="dot"></i>${escapeHtml(s.label)}</p>${s.detail ? `\n    <p class="status-detail">${escapeHtml(s.detail)}</p>` : ""}
    <dl>
      <div><dt>Loop uptime</dt><dd>${pct(s.uptimePct)}</dd></div>
      <div><dt>Active agents</dt><dd>${s.agentTotal ? `${s.activeAgents} / ${s.agentTotal}` : "—"}</dd></div>
      <div><dt>Running tasks</dt><dd>${s.running}</dd></div>
      <div><dt>Memory usage</dt><dd>${pct(s.memoryPct)}</dd></div>
      <div><dt>GPU usage</dt><dd>${pct(s.gpuPct)}</dd></div>
    </dl>
    ${sparklineSvg(s.spark, "Doctor passes per hour, 24h")}
  </section>`;
}

/** The banner's title is the pause reason itself, without a trailing "(who, when)" (a bracket that holds a date or number), first letter capitalised ("workers paused until the 3090s (Michael, 10-19)" reads "Workers paused until the 3090s"). Michael, 2026-10-20. */
export function pauseBannerTitle(reason) {
  const text = String(reason || "").replace(/\s*\([^)]*\d[^)]*\)\s*$/, "").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Rick is paused";
}

/** Shown on every page (Home and Roadmap included) while Michael's pause switch is on. */
export function pauseBannerHtml(env = process.env) {
  try {
    const p = readPause(env);
    const isPaused = p.paused === true;
    if (!isPaused) return "";
    return `<aside class="attention" role="status" data-rick-paused="1"><strong>${escapeHtml(pauseBannerTitle(p.reason))}</strong> <span>Rick starts no new work; jobs already running finish, and approved changes still land.</span></aside>`;
  } catch {
    return "";
  }
}

function attentionHtml() {
  try {
    const snap = loadDevelopmentSnapshot();
    if (!snap.humanAttentionRequired) return "";
    const why =
      snap.controller?.interruption?.detail ||
      snap.escalation?.why ||
      snap.escalation?.whatStopped ||
      `Controller phase ${snap.controller?.phase || "unknown"}`;
    return `<aside class="attention" role="alert"><strong>HUMAN ATTENTION REQUIRED</strong> <span>${escapeHtml(why)}</span> <a href="/ops">Live Ops</a> · <a href="/approvals">Approvals</a></aside>`;
  } catch {
    return "";
  }
}

/**
 * The one shared document shell: left nav, top bar, Mission status, footer. Home and every migrated inner page
 * use it, so they read the same data (buildHomeModel) and look the same. Home loads home.css + theme.css;
 * inner pages also load inner.css (page content styles).
 */
export function renderShellDocument({
  title,
  body,
  csrf = "",
  flash = "",
  pathName = "/",
  env = process.env,
  inner = false,
  extraScripts = "",
  refreshSeconds = 0,
  model: givenModel = null,
} = {}) {
  const model = givenModel || buildHomeModel(readHomeSources(env));
  const t = model.theme;
  const online = model.rick.online;
  const walls = ["spend", "publish", "deploy"]
    .map((k) => `<span class="wall">${k.toUpperCase()} ${escapeHtml(String(SAFETY[k]))}</span>`)
    .join("");
  const footerSteps = t.footerSteps.map((s) => `<span>${escapeHtml(s)}</span>`).join("");
  const refreshMeta = refreshSeconds > 0 ? `\n  <meta http-equiv="refresh" content="${Number(refreshSeconds)}"/>` : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
  <meta name="theme-color" content="${escapeHtml(t.colors.bg)}"/>${refreshMeta}
  <title>${escapeHtml(title)} · ${escapeHtml(t.name)} ${escapeHtml(t.product)}</title>
  <link rel="manifest" href="/manifest.webmanifest"/>
  <link rel="icon" href="/icons/icon.svg"/>
  <link rel="stylesheet" href="/home.css"/>${inner ? '\n  <link rel="stylesheet" href="/inner.css"/>' : ""}
  <link rel="stylesheet" href="/theme.css"/>
  <script src="/pwa-register.js" defer></script>
  <script src="/cc-reconnect.js" defer></script>
  ${extraScripts}
</head>
<body class="home-shell${inner ? " inner-shell" : ""}">
  <aside class="side" id="sidebar" aria-label="Primary">
    <a class="brand" href="/">${brandMarkSvg()}<span><b>${escapeHtml(t.name)}</b><small>${escapeHtml(t.product)}</small></span></a>
    <nav>${navHtml(pathName)}</nav>
    ${statusHtml(model.status)}
    <form method="post" action="/logout" class="signout sidebar-signout">${hidden(csrf)}<button type="submit">Sign out</button></form>
  </aside>
  <div class="main">
    <header class="top">
      <button type="button" class="nav-toggle" id="nav-toggle" aria-label="Menu" aria-controls="sidebar">☰</button>
      <div class="top-brand">${brandMarkSvg()}<div><p class="top-name">${escapeHtml(t.name)}</p><p class="top-product">${escapeHtml(t.product)}</p></div>${t.tagline ? `<p class="top-tagline">${escapeHtml(t.tagline)}</p>` : ""}</div>
      ${t.sign ? `<p class="top-sign">${escapeHtml(t.sign)}</p>` : ""}
      <div class="top-right">
        <div class="top-loc"><span>${escapeHtml(t.location || "—")}</span><em class="tone-${online ? "ok" : model.rick.paused ? "warn" : "bad"}"><i class="dot"></i>${online ? "Online" : model.rick.paused ? "Paused" : "Offline"}</em></div>
        <div class="top-who">${t.art.avatarThumb ? `<img src="${escapeHtml(t.art.avatarThumb)}" alt="" width="44" height="44"/>` : ""}<div><strong>${escapeHtml(t.name)}</strong><span>${escapeHtml(t.title)}</span></div></div>
        <div class="walls" title="Permanent safety walls">${walls}</div>
      </div>
    </header>
    ${pauseBannerHtml(env)}
    ${attentionHtml()}
    ${flash ? `<div class="flash" role="status">${escapeHtml(flash)}</div>` : ""}
    <main class="content${inner ? " inner" : ""}${pathName === "/chat" ? " inner-wide" : ""}">${body}</main>
    <footer class="foot">
      <span>${escapeHtml(t.name)} ${escapeHtml(t.product)}${t.footer ? ` · ${escapeHtml(t.footer)}` : ""}</span>
      ${runtimeIdentityFooterHtml(escapeHtml)}
      <span class="steps">${footerSteps}</span>
    </footer>
  </div>
  <script src="/nav-toggle.js" defer></script>${inner ? "" : '\n  <script src="/home.js" defer></script>'}
</body>
</html>`;
}

/** Signed-out pages (sign in, setup): the same stylesheets and theme, a centred panel, no nav and no data reads. */
export function renderAuthDocument({ title, body, flash = "" } = {}) {
  const t = loadTheme();
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
  <meta name="theme-color" content="${escapeHtml(t.colors.bg)}"/>
  <title>${escapeHtml(title)} · ${escapeHtml(t.name)} ${escapeHtml(t.product)}</title>
  <link rel="manifest" href="/manifest.webmanifest"/>
  <link rel="icon" href="/icons/icon.svg"/>
  <link rel="stylesheet" href="/home.css"/>
  <link rel="stylesheet" href="/inner.css"/>
  <link rel="stylesheet" href="/theme.css"/>
  <script src="/pwa-register.js" defer></script>
</head>
<body class="home-shell inner-shell auth-shell">
  <main class="auth-card inner">
    <p class="auth-brand">${brandMarkSvg()}<span><b>${escapeHtml(t.name)}</b> ${escapeHtml(t.product)}</span></p>
    ${flash ? `<div class="flash" role="status">${escapeHtml(flash)}</div>` : ""}
    ${body}
  </main>
</body>
</html>`;
}

/** Whole Home document. Loads only home.css and theme.css. */
export function renderHomeDocument({ csrf = "", flash = "", pathName = "/", env = process.env } = {}) {
  const model = buildHomeModel(readHomeSources(env));
  const t = model.theme;
  const body = renderModernHome(null, { model, csrf });
  return renderShellDocument({ title: "Command Center", body, csrf, flash, pathName, env, model });
}
