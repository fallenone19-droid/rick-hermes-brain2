/**
 * Conversations sidebar: Archive, Delete (trash, kept 30 days), Restore.
 * The server decides everything (own chats only, never the open chat); this only sends the click and refreshes.
 */
(function () {
  "use strict";
  const csrfEl = document.getElementById("rick-chat-csrf");
  if (!csrfEl) return;

  const LABEL = { archive: "archive", unarchive: "move back", delete: "delete", restore: "restore" };
  const REASON = {
    CHAT_THREAD_ACTIVE_PROTECTED: "That chat is open. Start a New Chat first, then you can move it.",
    CHAT_THREAD_NOT_FOUND: "That chat no longer exists.",
  };

  // Enter or Space on a button inside a row must press the button, not open the chat.
  document.addEventListener(
    "keydown",
    function (e) {
      if (e.target && e.target.closest && e.target.closest("[data-thread-action]")) e.stopPropagation();
    },
    true,
  );

  document.addEventListener(
    "click",
    function (e) {
      const btn = e.target && e.target.closest ? e.target.closest("[data-thread-action]") : null;
      if (!btn) return;
      // The row itself opens the chat; a button inside it must not.
      e.stopPropagation();
      e.preventDefault();
      const item = btn.closest("[data-thread-id]");
      const id = item ? item.getAttribute("data-thread-id") : "";
      const action = btn.getAttribute("data-thread-action");
      if (!id || !LABEL[action]) return;
      if (action === "delete" && !window.confirm("Delete this chat? It stays in Trash for 30 days, then it is removed for good.")) return;
      btn.disabled = true;
      fetch("/api/chat/threads/" + encodeURIComponent(id) + "/" + action, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ csrf: csrfEl.value }),
      })
        .then(function (res) {
          return res.json().then(function (data) {
            return { res: res, data: data };
          });
        })
        .then(function (r) {
          if (r.res.ok && r.data && r.data.ok) {
            window.location.reload();
            return;
          }
          btn.disabled = false;
          window.alert(REASON[r.data && r.data.error] || "Could not " + LABEL[action] + " that chat (" + ((r.data && r.data.error) || r.res.status) + ").");
        })
        .catch(function () {
          btn.disabled = false;
          window.alert("Could not " + LABEL[action] + " that chat. Check the connection and try again.");
        });
    },
    true,
  );
})();
