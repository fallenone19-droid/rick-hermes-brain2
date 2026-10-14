import { escapeHtml } from "./html.js";
import { SAFETY } from "./gates.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import {
  isNavActive,
  navIconSvg,
  brandMarkSvg,
  partitionNavForComingSoon,
} from "./nav.js";
import { chatConnectionStatus, RICK_CHAT_MODEL } from "./rick-chat.js";
import { labDecorHtml, referenceOverlayHtml, rickThumbSrc } from "./art.js";
import { listPermanentAgents } from "./multi-agent.js";
import { listManagedTasks } from "./task-mgmt.js";
import { buildSyncRepairView } from "./sync-components.js";
import { runtimeIdentityFooterHtml } from "./runtime-identity.js";
import { renderShellDocument } from "./modern-home.js";

/**
 * Pages already moved onto the shared Home shell (Phase 2). Everything else still uses the old shell below until
 * its turn. Add a route here when its page is checked on the new shell.
 */
export const SHARED_SHELL_PAGES = ["/approvals", "/multi-ai", "/tasks", "/health", "/workers", "/logs", "/settings"];

export function usesSharedShell(pathName) {
  return SHARED_SHELL_PAGES.some((p) => pathName === p || pathName.startsWith(`${p}/`));
}

function missionStatusHtml() {
  let systemLabel = "UNKNOWN";
  let systemKind = "warn";
  let activeAgents = 0;
  let agentTotal = 0;
  let running = 0;
  let chatStatus = "UNKNOWN";
  try {
    const chat = chatConnectionStatus();
    chatStatus = chat.status || "UNKNOWN";
    const agents = listPermanentAgents();
    agentTotal = agents.length;
    activeAgents = agents.filter((a) =>
      /WORKING|QUEUED|ACTIVE/i.test(String(a.HEALTH_STATUS || a.DURABLE_STATE || "")),
    ).length;
    const tasks = listManagedTasks({});
    running = tasks.filter((t) => t.workflowState === "WORKING").length;
    const sync = buildSyncRepairView();
    const comps = sync.components || [];
    // Never OK on NEEDS_ACTIVATION/UNKNOWN (UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY=false).
    if (comps.some((c) => c.state === "ERROR" || c.state === "STALE")) {
      systemLabel = "Needs Repair";
      systemKind = "bad";
    } else if (
      comps.some((c) => c.state === "NEEDS_ACTIVATION" || c.state === "NEEDS_HUMAN")
    ) {
      systemLabel = "Needs Attention";
      systemKind = "warn";
    } else if (comps.some((c) => c.state === "UNKNOWN")) {
      systemLabel = "UNKNOWN";
      systemKind = "warn";
    } else if (comps.length && comps.every((c) => c.state === "CURRENT")) {
      systemLabel = "All Systems Operational";
      systemKind = "ok";
    } else {
      systemLabel = String(sync.raw?.RUNTIME_STATUS || "UNKNOWN");
      systemKind = "warn";
    }
  } catch {
    /* keep UNKNOWN */
  }
  const dot =
    systemKind === "ok" ? "ok" : systemKind === "bad" ? "bad" : "warn";
  return `<div class="mission-status">
    <p class="mission-status-title">MISSION STATUS</p>
    <p class="mission-status-line"><span class="dot ${dot}"></span>${escapeHtml(systemLabel)}</p>
    <div class="mission-kv">
      <div><span>Runtime</span><strong>${escapeHtml(chatStatus)}</strong></div>
      <div><span>Active agents</span><strong>${activeAgents}<small> / ${agentTotal || "—"}</small></strong></div>
      <div><span>Running tasks</span><strong>${running}</strong></div>
      <div><span>Memory</span><strong>NO DATA</strong></div>
      <div><span>GPU</span><strong>NO DATA</strong></div>
    </div>
    <div class="mission-lab-prop" aria-hidden="true"></div>
  </div>`;
}

export function layout({
  title,
  body,
  csrf = "",
  authed = false,
  flash = "",
  pathName = "/",
  refreshSeconds = 0,
  referenceOverlay = false,
}) {
  if (authed && usesSharedShell(pathName)) {
    return renderShellDocument({ title, body, csrf, flash, pathName, refreshSeconds, inner: true });
  }
  let chatStatus = "UNKNOWN";
  let modelLabel = RICK_CHAT_MODEL || "UNKNOWN";
  try {
    chatStatus = chatConnectionStatus().status || "UNKNOWN";
  } catch {
    chatStatus = "UNKNOWN";
  }

  const { primaryGroups, comingSoonItems } = partitionNavForComingSoon();
  const renderNavLink = (item, { comingSoon = false } = {}) => {
    const active = isNavActive(pathName, item.href);
    const locked = item.locked
      ? ` <span class="nav-lock">${escapeHtml(item.note || "Locked")}</span>`
      : item.note && item.href === "/multi-ai"
        ? ` <span class="nav-note">${escapeHtml(item.note)}</span>`
        : comingSoon && item.readiness?.kind
          ? ` <span class="nav-coming-soon-reason">${escapeHtml(
              item.readiness.kind === "NOT_CONNECTED"
                ? "NOT CONNECTED"
                : "NO DATA",
            )}</span>`
          : "";
    const icon = navIconSvg(item.icon || "system");
    return `<a href="${item.href}" class="nav-link${active ? " active" : ""}${item.locked ? " locked" : ""}${comingSoon ? " coming-soon" : ""}">${icon}<span class="nav-link-text">${escapeHtml(item.label)}${locked}</span></a>`;
  };
  const comingSoonOpen = comingSoonItems.some((item) =>
    isNavActive(pathName, item.href),
  );
  const comingSoonHtml =
    comingSoonItems.length > 0
      ? `<details class="nav-group nav-coming-soon" data-id="coming-soon"${comingSoonOpen ? " open" : ""}>
            <summary class="nav-group-label nav-coming-soon-summary">Coming soon <span class="nav-coming-soon-count">${comingSoonItems.length}</span></summary>
            ${comingSoonItems.map((item) => renderNavLink(item, { comingSoon: true })).join("")}
          </details>`
      : "";

  const sidebar = authed
    ? `<aside class="sidebar" id="sidebar" aria-label="Primary">
        <div class="sidebar-brand">
          ${brandMarkSvg()}
          <div>
            <p class="brand">RICK</p>
            <p class="tag">AI COMMAND CENTER</p>
          </div>
        </div>
        ${primaryGroups
          .map(
            (g) => `<div class="nav-group" data-id="${escapeHtml(g.id)}">
            <p class="nav-group-label">${escapeHtml(g.label)}</p>
            ${g.items.map((item) => renderNavLink(item)).join("")}
          </div>`,
          )
          .join("")}
        ${comingSoonHtml}
        ${missionStatusHtml()}
        ${runtimeIdentityFooterHtml(escapeHtml)}
        <form method="post" action="/logout" class="sidebar-signout">
          <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
          <button type="submit" class="linkish">Sign out</button>
        </form>
      </aside>`
    : "";

  const flashHtml = flash
    ? `<div class="banner" role="status">${escapeHtml(flash)}</div>`
    : "";

  let attentionHtml = "";
  if (authed) {
    try {
      const snap = loadDevelopmentSnapshot();
      if (snap.humanAttentionRequired) {
        const why =
          snap.controller?.interruption?.detail ||
          snap.escalation?.why ||
          snap.escalation?.whatStopped ||
          `Controller phase ${snap.controller?.phase || "unknown"}`;
        attentionHtml = `<aside class="attention attention-v11" role="alert">
          <strong>HUMAN ATTENTION REQUIRED</strong>
          <span class="attention-detail">${escapeHtml(why)}</span>
          <span class="attention-links"><a href="/ops">Live Ops</a> · <a href="/approvals">Approvals</a></span>
        </aside>`;
      }
    } catch {
      /* never break page render for banner */
    }
  }

  const refreshMeta =
    refreshSeconds > 0
      ? `<meta http-equiv="refresh" content="${Number(refreshSeconds)}"/>`
      : "";
  const liveScript =
    pathName === "/ops" || pathName.startsWith("/ops")
      ? `<script src="/live-refresh.js" defer></script>`
      : "";
  const chatUxScript =
    pathName === "/chat"
      ? `<script src="/rick-chat-ux-lifecycle.js" defer></script>
         <script src="/rick-chat-ux.js" defer></script>`
      : "";

  /* Home keeps cinematic one-viewport composition; all other routes scroll. */
  const layoutMode = pathName === "/" ? "cc-layout-home" : "cc-layout-inner";

  const chatKind =
    chatStatus === "READY" ? "ok" : chatStatus === "UNKNOWN" ? "warn" : "warn";

  const topBar = authed
    ? `<header class="topbar lab-topbar lab-header-shell lab-header-v5 lab-header-v7 lab-header-v8 lab-header-v9 lab-header-v10 lab-header-v11">
        <div class="lab-header-art-plane" aria-hidden="true"></div>
        <div class="lab-header-portal-plane" aria-hidden="true"></div>
        <div class="lab-header-pipe-plane" aria-hidden="true"></div>
        <div class="lab-header-text-scrim" aria-hidden="true"></div>
        <button type="button" class="nav-toggle" id="nav-toggle" aria-label="Menu" aria-controls="sidebar">☰</button>
        <div class="lab-header-left lab-mount">
          <span class="lab-portal-mark" aria-hidden="true"></span>
          ${brandMarkSvg()}
          <div>
            <p class="lab-header-brand">RICK</p>
            <p class="lab-header-sub">AI COMMAND CENTER</p>
          </div>
        </div>
        <div class="lab-header-monitor" aria-hidden="true">
          <span class="lab-monitor-led"></span>
          <span class="lab-monitor-led"></span>
          <span class="lab-monitor-led"></span>
        </div>
        <div class="lab-sign lab-mount" aria-hidden="true">
          <span class="lab-sign-glow"></span>
          <span class="lab-sign-text">AUTOMATE THE BORING STUFF. INVENT WEIRDER STUFF. — RICK</span>
        </div>
        <div class="lab-header-right">
          <div class="topbar-lab-select lab-mount" title="Lab profile">
            <span class="lab-pin">◎</span>
            <div>
              <strong>Garage Lab</strong>
              <span class="badge ${chatKind === "ok" ? "ok" : "warn"}">${chatStatus === "READY" ? "Online" : escapeHtml(chatStatus)}</span>
            </div>
          </div>
          <div class="topbar-profile lab-mount">
            <img class="topbar-rick-thumb" src="${rickThumbSrc()}" alt="" width="44" height="44"/>
            <div>
              <strong>RICK</strong>
              <span>Chief Science Officer (Probably)</span>
            </div>
          </div>
          <div class="meta meta-walls lab-mount" title="Permanent safety walls">
            <span class="pill pill-wall">SPEND ${escapeHtml(SAFETY.spend)}</span>
            <span class="pill pill-wall">PUBLISH ${escapeHtml(SAFETY.publish)}</span>
            <span class="pill pill-wall">DEPLOY ${escapeHtml(SAFETY.deploy)}</span>
          </div>
        </div>
      </header>`
    : `<header class="top">
        <div class="brand-block">
          <p class="brand">Rick Control Center</p>
          <p class="tag">AI Command Center · development only</p>
        </div>
        <div class="meta">
          <span class="pill">SPEND ${escapeHtml(SAFETY.spend)}</span>
          <span class="pill">PUBLISH ${escapeHtml(SAFETY.publish)}</span>
          <span class="pill">DEPLOY ${escapeHtml(SAFETY.deploy)}</span>
        </div>
      </header>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
  <meta name="theme-color" content="#02080d"/>
  <meta name="apple-mobile-web-app-capable" content="yes"/>
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"/>
  ${refreshMeta}
  <title>${escapeHtml(title)} · Rick AI Command Center</title>
  <link rel="manifest" href="/manifest.webmanifest"/>
  <link rel="icon" href="/icons/icon.svg"/>
  <link rel="apple-touch-icon" href="/icons/icon.svg"/>
  <link rel="preconnect" href="https://fonts.googleapis.com"/>
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
  <link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@500;700;800&family=Share+Tech+Mono&family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
  <link rel="stylesheet" href="/styles.css"/>
  <script src="/pwa-register.js" defer></script>
  <script src="/cc-reconnect.js" defer></script>
  ${liveScript}
  ${chatUxScript}
</head>
<body class="${authed ? `app-shell exact-ref exact-ref-v5 exact-ref-v7 exact-ref-v8 exact-ref-v9 exact-ref-v10 exact-ref-v11 control-center-scene ${layoutMode}${referenceOverlay ? " ref-overlay-on" : ""}` : "auth-shell"}">
  ${authed ? labDecorHtml() : ""}
  ${sidebar}
  <div class="app-main">
    ${topBar}
    ${attentionHtml}
    ${flashHtml}
    <main class="main">
      ${body}
    </main>
    ${
      authed
        ? `<footer class="lab-footer" aria-label="Build identity">
      ${runtimeIdentityFooterHtml(escapeHtml)}
    </footer>`
        : ""
    }
  </div>
  ${authed ? referenceOverlayHtml(referenceOverlay) : ""}
  ${authed ? `<script src="/nav-toggle.js" defer></script>` : ""}
</body>
</html>`;
}

export function emptyState(text) {
  return `<p class="empty">${escapeHtml(text)}</p>`;
}

export function kvTable(rows) {
  return `<table class="kv"><tbody>${rows
    .map(
      ([k, v]) =>
        `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v ?? "—")}</td></tr>`,
    )
    .join("")}</tbody></table>`;
}
