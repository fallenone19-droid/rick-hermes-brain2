import { escapeHtml } from "./html.js";
import { SAFETY } from "./gates.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";
import { NAV_GROUPS, isNavActive, navIconSvg } from "./nav.js";

export function layout({
  title,
  body,
  csrf = "",
  authed = false,
  flash = "",
  pathName = "/",
  refreshSeconds = 0,
}) {
  const sidebar = authed
    ? `<aside class="sidebar" id="sidebar" aria-label="Primary">
        <div class="sidebar-brand">
          <div class="brand-mark" aria-hidden="true"></div>
          <div>
            <p class="brand">Rick</p>
            <p class="tag">Command Center</p>
          </div>
        </div>
        ${NAV_GROUPS.map(
          (g) => `<div class="nav-group">
            <p class="nav-group-label">${escapeHtml(g.label)}</p>
            ${g.items
              .map((item) => {
                const active = isNavActive(pathName, item.href);
                const locked = item.locked
                  ? ` <span class="nav-lock">${escapeHtml(item.note || "Locked")}</span>`
                  : item.note && item.href === "/multi-ai"
                    ? ` <span class="nav-note">${escapeHtml(item.note)}</span>`
                    : "";
                const icon = navIconSvg(item.icon || "system");
                return `<a href="${item.href}" class="nav-link${active ? " active" : ""}${item.locked ? " locked" : ""}">${icon}<span class="nav-link-text">${escapeHtml(item.label)}${locked}</span></a>`;
              })
              .join("")}
          </div>`,
        ).join("")}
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
        attentionHtml = `<aside class="attention" role="alert">
          <strong>HUMAN ATTENTION REQUIRED</strong>
          <p>${escapeHtml(why)}</p>
          <p class="note"><a href="/ops">Open Live Ops</a> · <a href="/approvals">Approvals</a></p>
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

  const topBar = authed
    ? `<header class="topbar">
        <button type="button" class="nav-toggle" id="nav-toggle" aria-label="Menu" aria-controls="sidebar">☰</button>
        <div class="topbar-title">
          <span class="topbar-page">${escapeHtml(title)}</span>
          <span class="tag">UI Stage 1 · mission control · development only</span>
        </div>
        <div class="meta">
          <span class="pill pill-wall">SPEND ${escapeHtml(SAFETY.spend)}</span>
          <span class="pill pill-wall">PUBLISH ${escapeHtml(SAFETY.publish)}</span>
          <span class="pill pill-wall">DEPLOY ${escapeHtml(SAFETY.deploy)}</span>
        </div>
      </header>`
    : `<header class="top">
        <div class="brand-block">
          <p class="brand">Rick Control Center</p>
          <p class="tag">Stage 3 · task command live execution · development only</p>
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
  <meta name="theme-color" content="#070d18"/>
  <meta name="apple-mobile-web-app-capable" content="yes"/>
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"/>
  ${refreshMeta}
  <title>${escapeHtml(title)} · Rick Control Center</title>
  <link rel="manifest" href="/manifest.webmanifest"/>
  <link rel="icon" href="/icons/icon.svg"/>
  <link rel="apple-touch-icon" href="/icons/icon.svg"/>
  <link rel="stylesheet" href="/styles.css"/>
  <script src="/pwa-register.js" defer></script>
  ${liveScript}
</head>
<body class="${authed ? "app-shell" : "auth-shell"}">
  ${sidebar}
  <div class="app-main">
    ${topBar}
    ${attentionHtml}
    ${flashHtml}
    <main class="main">
      ${body}
    </main>
  </div>
  ${
    authed
      ? `<script>
  (function(){
    var t=document.getElementById('nav-toggle');
    var s=document.getElementById('sidebar');
    if(t&&s){t.addEventListener('click',function(){s.classList.toggle('open');document.body.classList.toggle('sidebar-open');});}
  })();
</script>`
      : ""
  }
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
