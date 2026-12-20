// "One command center, two chats" (Michael, 2026-12-20): a Rick-side page for Morty. Morty's own
// server sends X-Frame-Options: DENY (a real clickjacking defense — intentionally not weakened,
// per "don't touch Morty"), so his full chat UI can't be embedded in an iframe here; this page
// links out to his real, unmodified chat (full feature parity, since it IS his real UI) and also
// offers a quick one-shot ask box for fast questions without leaving Rick's view.
import { escapeHtml } from "./html.js";

const MORTY_CHAT_URL = process.env.MORTY_CHAT_URL || "http://127.0.0.1:8790/chat";

export function mortyChatPageHtml({ csrf }) {
  return `
  <section class="panel" aria-label="Morty">
    <h1>Morty</h1>
    <p class="muted">Morty is Rick's own worker — a separate AI on the 3090, with his own tools (pentest kit, Android
      emulator). You can talk to him directly here, or ask Rick to use him mid-conversation with the ask_morty tool.</p>

    <div class="card" style="margin: 16px 0;">
      <h2 style="margin-top:0;">Full chat with Morty</h2>
      <p class="muted">Opens Morty's own chat in a new tab — same page, same tools, same history as his own command center.</p>
      <a class="btn btn-primary" href="${escapeHtml(MORTY_CHAT_URL)}" target="_blank" rel="noopener">Open Morty's chat &rarr;</a>
    </div>

    <div class="card">
      <h2 style="margin-top:0;">Quick ask</h2>
      <p class="muted">One-shot — no memory between asks. For a real back-and-forth, use the full chat above.</p>
      <form id="morty-quick-ask-form">
        <input type="hidden" name="csrf" value="${escapeHtml(csrf)}" />
        <textarea id="morty-quick-ask-input" name="message" rows="3" style="width:100%;" placeholder="Ask Morty something..." required></textarea>
        <button type="submit" class="btn" style="margin-top:8px;">Ask Morty</button>
      </form>
      <div id="morty-quick-ask-status" class="muted" style="margin-top:8px;"></div>
      <pre id="morty-quick-ask-reply" style="white-space:pre-wrap;margin-top:8px;"></pre>
    </div>
  </section>
  <script>
    (function () {
      const form = document.getElementById("morty-quick-ask-form");
      const status = document.getElementById("morty-quick-ask-status");
      const reply = document.getElementById("morty-quick-ask-reply");
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        const message = document.getElementById("morty-quick-ask-input").value.trim();
        if (!message) return;
        status.textContent = "Asking Morty...";
        reply.textContent = "";
        try {
          const r = await fetch("/api/morty-chat", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ message, csrf: form.csrf.value }),
          });
          const body = await r.json();
          if (!r.ok || !body.ok) {
            status.textContent = "Error: " + (body.error || r.status);
            return;
          }
          status.textContent = "";
          reply.textContent = body.reply || "(no reply)";
        } catch (err) {
          status.textContent = "Error: " + err.message;
        }
      });
    })();
  </script>`;
}
