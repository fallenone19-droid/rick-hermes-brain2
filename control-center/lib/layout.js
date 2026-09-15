import { escapeHtml } from "./html.js";
import { SAFETY } from "./gates.js";

const NAV = [
  ["/", "Home"],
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

export function layout({ title, body, csrf = "", authed = false, flash = "", pathName = "/" }) {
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

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="theme-color" content="#0b1220"/>
  <meta name="apple-mobile-web-app-capable" content="yes"/>
  <title>${escapeHtml(title)} · Rick Control Center</title>
  <link rel="manifest" href="/manifest.webmanifest"/>
  <link rel="icon" href="/icons/icon.svg"/>
  <link rel="apple-touch-icon" href="/icons/icon.svg"/>
  <link rel="stylesheet" href="/styles.css"/>
  <script src="/pwa-register.js" defer></script>
</head>
<body>
  <header class="top">
    <div class="brand-block">
      <p class="brand">Rick Control Center</p>
      <p class="tag">Stage 1 · desktop + phone/PWA · development only</p>
    </div>
    <div class="meta">
      <span class="pill">SPEND ${escapeHtml(SAFETY.spend)}</span>
      <span class="pill">PUBLISH ${escapeHtml(SAFETY.publish)}</span>
      <span class="pill">DEPLOY ${escapeHtml(SAFETY.deploy)}</span>
    </div>
  </header>
  ${nav}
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
