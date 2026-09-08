/**
 * HTML layout helpers — mobile-first, escaped output.
 */
import { escapeHtml } from "./html.js";
import { isRickIntegrationEnabled } from "./rick-adapter.js";
import { dataMode } from "./seed.js";
import { licenseStatus } from "./auth.js";
import { anyLiveVerified } from "./oauth-store.js";

export function layout({ title, body, csrf = "", authed = false, flash = "", pathName = "/" }) {
  const rickOn = isRickIntegrationEnabled();
  const mode = dataMode();
  const lic = licenseStatus();
  const live = anyLiveVerified();
  const sampleBanner = live
    ? `<div class="banner flash" role="status">DATA MODE: includes <strong>LIVE</strong> platform data (separated from SAMPLE / FIXTURE / MANUAL / IMPORT). Totals never silently mix sources.</div>`
    : /SAMPLE|FIXTURE/i.test(mode)
      ? `<div class="banner sample" role="status">DATA MODE: <strong>${escapeHtml(mode)}</strong> — not live platform data. Totals are labeled and never mixed silently with LIVE.</div>`
      : "";

  const nav = authed
    ? `<nav class="nav">
        <a href="/" class="${pathName === "/" ? "active" : ""}">Overview</a>
        <a href="/revenue" class="${pathName === "/revenue" ? "active" : ""}">Revenue</a>
        <a href="/ads" class="${pathName === "/ads" ? "active" : ""}">Ads</a>
        <a href="/connections" class="${pathName === "/connections" ? "active" : ""}">Connections</a>
        <a href="/data-health" class="${pathName === "/data-health" ? "active" : ""}">Data health</a>
        <a href="/alerts" class="${pathName === "/alerts" ? "active" : ""}">Alerts</a>
        ${
          rickOn
            ? `<a href="/rick" class="${pathName.startsWith("/rick") ? "active" : ""}">Rick</a>`
            : ""
        }
        <a href="/activity" class="${pathName === "/activity" ? "active" : ""}">Activity</a>
        <a href="/diagnostics" class="${pathName === "/diagnostics" ? "active" : ""}">Diagnostics</a>
        <a href="/security" class="${pathName === "/security" ? "active" : ""}">Security</a>
        <form method="post" action="/logout" class="inline"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/><button type="submit" class="linkish">Logout</button></form>
      </nav>`
    : "";

  const rickSub =
    authed && rickOn && pathName.startsWith("/rick")
      ? `<nav class="subnav">
          <a href="/rick">Overview</a>
          <a href="/rick/tasks">Tasks</a>
          <a href="/rick/projects">Projects</a>
          <a href="/rick/workers">Workers</a>
          <a href="/rick/research">Research</a>
          <a href="/rick/trends">Trends</a>
          <a href="/rick/opportunities">Opportunities</a>
          <a href="/rick/books">Books</a>
          <a href="/rick/development">Development</a>
          <a href="/rick/analytics">Analytics</a>
          <a href="/rick/approvals">Approvals</a>
          <a href="/rick/activity">Activity</a>
          <a href="/rick/security">Security</a>
          <a href="/rick/system">System</a>
        </nav>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="theme-color" content="#1c2a24"/>
  <title>${escapeHtml(title)} · Control Deck</title>
  <link rel="manifest" href="/manifest.webmanifest"/>
  <link rel="icon" href="/icons/icon.svg"/>
  <link rel="stylesheet" href="/styles.css"/>
  <script src="/pwa-register.js" defer></script>
</head>
<body>
  <header class="top">
    <div class="brand-block">
      <p class="brand">Control Deck</p>
      <p class="tag">Business dashboard${rickOn ? " + Rick Command Center" : ""}</p>
    </div>
    <div class="meta">
      <span class="pill">${escapeHtml(lic.status)}</span>
      <span class="pill muted">${escapeHtml(mode)}</span>
    </div>
  </header>
  ${sampleBanner}
  ${flash ? `<div class="banner flash">${escapeHtml(flash)}</div>` : ""}
  ${nav}
  ${rickSub}
  <main class="main">
    ${body}
  </main>
  <footer class="foot">
    <span>Control Deck v1.0.0 · Stage 1 rebuild</span>
    <span>PLATFORM WRITES DISABLED</span>
  </footer>
</body>
</html>`;
}

export function metricCard(label, value, opts = {}) {
  const unknown = value == null || value === "UNKNOWN";
  const display = unknown ? "UNKNOWN" : escapeHtml(String(value));
  const cls = unknown ? "metric unknown" : "metric";
  const source = opts.source ? `<span class="src">${escapeHtml(opts.source)}</span>` : "";
  return `<div class="${cls}"><div class="label">${escapeHtml(label)}</div><div class="value">${display}</div>${source}</div>`;
}

export function emptyState(title, detail) {
  return `<div class="empty"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(detail)}</p></div>`;
}

export function table(headers, rows) {
  if (!rows.length) return emptyState("No data", "NOT CONNECTED / NO DATA");
  const head = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
  const body = rows
    .map(
      (r) =>
        `<tr>${r.map((c) => `<td>${c == null || c === "" ? "—" : escapeHtml(String(c))}</td>`).join("")}</tr>`,
    )
    .join("");
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
