import { escapeHtml } from "./html.js";
import { renderAuthDocument, renderShellDocument } from "./modern-home.js";
import { plainPageBody } from "./plain-english.js";

/**
 * Every signed-in page uses the one shared shell (left nav, top bar, footer: lib/modern-home.js) and the one
 * stylesheet pair (home.css + inner.css). Signed-out pages (sign in, setup) use the small auth document.
 */
export function layout({
  title,
  body,
  csrf = "",
  authed = false,
  flash = "",
  pathName = "/",
  refreshSeconds = 0,
}) {
  if (!authed) return renderAuthDocument({ title, body, flash });
  const extraScripts =
    pathName === "/ops" || pathName.startsWith("/ops/")
      ? `<script src="/live-refresh.js" defer></script>`
      : pathName === "/morty-chat"
        ? `<script src="/morty-chat.js" defer></script>`
      : pathName === "/jobs-board"
        ? `<script src="/job-board.js" defer></script>`
      : pathName === "/chat"
        ? `<script src="/rick-chat-ux-lifecycle.js" defer></script>\n  <script src="/rick-chat-job-watch.js" defer></script>\n  <script src="/rick-chat-ux.js" defer></script>\n  <script src="/rick-chat-stream.js" defer></script>\n  <script src="/rick-chat-sidebar.js" defer></script>\n  <script src="/rick-chat-attach.js" defer></script>\n  <script src="/chat-sandbox.js" defer></script>\n  <script src="/chat-preview.js" defer></script>`
        : "";
  const reconnect = `<script src="/cc-reconnect.js" defer></script>`;
  return renderShellDocument({ title, body: plainPageBody(pathName, body, title), csrf, flash, pathName, refreshSeconds, inner: true, extraScripts: [extraScripts, reconnect].filter(Boolean).join("\n  ") });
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
