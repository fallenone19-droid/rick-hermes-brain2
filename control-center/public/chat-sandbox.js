// The Sandbox button on the chat box, and the line that says what the sandbox holds.
// Text is always set with textContent. The Send code reads this button's aria-pressed to know the mode.
(function () {
  "use strict";
  var btn = document.getElementById("chat-sandbox-btn");
  var strip = document.getElementById("chat-sandbox-strip");
  if (!btn || !strip) return;
  var text = document.getElementById("chat-sandbox-text");
  var keep = document.getElementById("chat-sandbox-keep");
  var drop = document.getElementById("chat-sandbox-drop");
  var csrfInput = document.getElementById("rick-chat-csrf");
  var who = btn.getAttribute("data-assistant-name") || "Rick";
  var KEY = "chat-sandbox-on";
  var state = { available: true, count: 0, busy: false, note: "" };

  function isOn() {
    return btn.getAttribute("aria-pressed") === "true";
  }
  function setOn(on) {
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.textContent = on ? "Sandbox: on" : "Sandbox: off";
    try {
      window.localStorage.setItem(KEY, on ? "1" : "0");
    } catch (_e) {
      void _e;
    }
    render();
  }
  function render() {
    var on = isOn();
    var parts = [];
    if (!state.available) {
      btn.disabled = true;
      parts.push("The sandbox is not installed on this PC, so the button is off.");
    } else if (on) {
      parts.push("Sandbox is on. Nothing " + who + " does changes the real PC.");
    }
    if (state.count > 0) {
      parts.push("The sandbox holds " + state.count + " changed file" + (state.count === 1 ? "" : "s") + ".");
    }
    if (state.note) parts.push(state.note);
    text.textContent = parts.join(" ");
    strip.hidden = parts.length === 0;
    var showButtons = state.count > 0;
    keep.hidden = !showButtons;
    drop.hidden = !showButtons;
    keep.disabled = state.busy;
    drop.disabled = state.busy;
  }
  function refresh() {
    return fetch("/api/chat/sandbox", { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (d) {
        if (!d || !d.ok) return;
        state.available = d.available !== false;
        state.count = Number(d.count) || 0;
        if (!state.available && isOn()) setOn(false);
        render();
      })
      .catch(function () {});
  }
  function decide(action, question, failed) {
    if (state.busy) return;
    if (!window.confirm(question)) return;
    state.busy = true;
    state.note = "";
    render();
    fetch("/api/chat/sandbox/" + action, {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ csrf: csrfInput ? csrfInput.value : "" }),
    })
      .then(function (r) {
        return r.json().catch(function () {
          return null;
        });
      })
      .then(function (d) {
        state.note = d && d.ok && d.message ? String(d.message) : d && !d.ok && typeof d.error === "string" && /\s.*\.$/.test(d.error) ? String(d.error) : failed; // a sentence from the server, never a code
      })
      .catch(function () {
        state.note = failed;
      })
      .then(function () {
        state.busy = false;
        return refresh();
      });
  }

  btn.addEventListener("click", function () {
    state.note = "";
    setOn(!isOn());
  });
  keep.addEventListener("click", function () {
    decide(
      "apply",
      "Copy the sandbox's " + state.count + " changed file" + (state.count === 1 ? "" : "s") + " onto the real PC?",
      "The changes were not copied. Try again.",
    );
  });
  drop.addEventListener("click", function () {
    decide("discard", "Throw the sandbox's changes away?", "The changes were not thrown away. Try again.");
  });

  var saved = null;
  try {
    saved = window.localStorage.getItem(KEY);
  } catch (_e) {
    void _e;
  }
  setOn(saved === "1");
  refresh();
  window.setInterval(function () {
    if (!document.hidden && !state.busy) refresh();
  }, 5000);
})();
