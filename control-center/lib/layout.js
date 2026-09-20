import { escapeHtml } from "./html.js";
import { SAFETY } from "./gates.js";
import { loadDevelopmentSnapshot } from "./dev-state.js";

const NAV = [
  ["/", "Home"],
  ["/ops", "Live Ops"],
  ["/night-shift", "Night Shift"],
  ["/perimeter", "Perimeter"],
  ["/worker-isolation", "Worker Isolation"],
  ["/cloud-local-transport", "Cloud↔Local Transport"],
  ["/monitoring", "Monitoring"],
  ["/recovery", "Recovery"],
  ["/tenant-isolation", "Tenant Isolation"],
  ["/runtime-sync", "Runtime Sync"],
  ["/tasks/command", "Task Command"],
  ["/inbox", "Inbox"],
  ["/queue", "Queue"],
  ["/jobs", "Active Jobs"],
  ["/approvals", "Approvals"],
  ["/review", "OpenAI Review"],
  ["/audits", "Audits"],
  ["/projects", "Projects"],
  ["/status", "Status"],
  ["/logs", "Logs"],
  ["/receipts", "Receipts"],
  ["/settings", "Settings"],
];

export function layout({
  title,
  body,
  csrf = "",
  authed = false,
  flash = "",
  pathName = "/",
  refreshSeconds = 0,
}) {
  const nav = authed
    ? `<nav class="nav" aria-label="Primary">
        ${NAV.map(
          ([href, label]) =>
            `<a href="${href}" class="${pathName === href || (href !== "/" && pathName.startsWith(href)) ? "active" : ""}">${label}</a>`,
        ).join("")}
        <form method="post" action="/logout" class="inline">
          <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
          <button type="submit" class="linkish">Sign out</button>
        </form>
      </nav>`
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
          <p class="note"><a href="/ops">Open Live Ops</a> for escalation details.</p>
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

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>
  <meta name="theme-color" content="#0b1220"/>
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
<body>
  <header class="top">
    <div class="brand-block">
      <p class="brand">Rick Control Center</p>
      <p class="tag">Stage 3 · task command live execution · development only</p>
    </div>
    <div class="meta">
      <span class="pill">SPEND ${escapeHtml(SAFETY.spend)}</span>
      <span class="pill">PUBLISH ${escapeHtml(SAFETY.publish)}</span>
      <span class="pill">DEPLOY ${escapeHtml(SAFETY.deploy)}</span>
    </div>
  </header>
  ${nav}
  ${attentionHtml}
  ${flashHtml}
  <main class="main">
    ${body}
  </main>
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
