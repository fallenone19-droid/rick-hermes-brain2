/** Quick ask on the Morty page: one question to /api/morty-chat, the answer shown as plain text (never as HTML). */
(function () {
  "use strict";
  const form = document.getElementById("morty-quick-ask-form");
  if (!form) return;
  const input = document.getElementById("morty-quick-ask-input");
  const csrf = document.getElementById("morty-quick-ask-csrf");
  const button = document.getElementById("morty-quick-ask-send");
  const status = document.getElementById("morty-quick-ask-status");
  const reply = document.getElementById("morty-quick-ask-reply");

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    const message = input.value.trim();
    if (!message || button.disabled) return;
    button.disabled = true;
    status.textContent = "Asking Morty… this can take a couple of minutes.";
    reply.hidden = true;
    reply.textContent = "";
    fetch("/api/morty-chat", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ message: message, csrf: csrf.value }),
    })
      .then(function (res) {
        return res.json().catch(function () { return { ok: false, error: "The command center gave no readable answer." }; });
      })
      .then(function (body) {
        if (!body.ok) {
          status.textContent = body.error || "Morty could not answer.";
          return;
        }
        status.textContent = "Morty answered:";
        reply.textContent = body.reply;
        reply.hidden = false;
      })
      .catch(function () {
        status.textContent = "Could not reach the command center. Try again.";
      })
      .then(function () {
        button.disabled = false;
      });
  });
})();
