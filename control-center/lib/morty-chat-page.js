// "One command center, two chats" (Michael, 2026-12-20): Morty's page inside Rick's command center.
// Morty's own server forbids being framed (a clickjacking defence that stays as it is), so this page links to his real
// chat and offers a quick one-question box. The script is /morty-chat.js: this page's content policy allows no inline script or style.
import { escapeHtml } from "./html.js";
import { mortyChatUrl } from "./morty-client.js";

export function mortyChatPageHtml({ csrf }) {
  return `
  <section class="morty-page" aria-label="Morty">
    <h1>Morty</h1>
    <p class="lede">Morty is a separate AI on the 3090 with his own tools. His model runs on your own hardware.</p>
    <div class="card morty-card">
      <h2>Full chat with Morty</h2>
      <p class="note">Opens Morty's own chat in a new tab: his page, his tools, his history. The link works on this PC only, not on your phone.</p>
      <a class="btn" href="${escapeHtml(mortyChatUrl())}" target="_blank" rel="noopener noreferrer">Open Morty's chat</a>
    </div>
    <div class="card morty-card">
      <h2>Quick ask</h2>
      <p class="note">One question, one answer. He does not remember the last quick ask; use the full chat for a conversation.</p>
      <form id="morty-quick-ask-form" class="morty-form">
        <input type="hidden" id="morty-quick-ask-csrf" value="${escapeHtml(csrf)}" />
        <label for="morty-quick-ask-input">Your question for Morty</label>
        <textarea id="morty-quick-ask-input" name="message" rows="3" maxlength="20000" required></textarea>
        <button type="submit" class="btn" id="morty-quick-ask-send">Ask Morty</button>
      </form>
      <p id="morty-quick-ask-status" class="note" role="status" aria-live="polite"></p>
      <pre id="morty-quick-ask-reply" class="morty-reply" hidden></pre>
    </div>
  </section>`;
}
