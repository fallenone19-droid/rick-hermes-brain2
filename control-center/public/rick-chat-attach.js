/**
 * Rick Chat: attach files (button, drag-in, paste), shown as chips above the box, sent as [[file:id|name]] after the text.
 * The drop zone only appears while a file is being dragged over the page.
 * Everything is checked again on the server (type, content, owner, size); this only helps the person.
 */
(function () {
  "use strict";
  const form = document.getElementById("rick-chat-form");
  const input = document.getElementById("chat-input");
  const csrfEl = document.getElementById("rick-chat-csrf");
  const chipsEl = document.getElementById("chat-attach-chips");
  const fileInput = document.getElementById("chat-file-input");
  const attachBtn = document.getElementById("chat-attach-btn");
  const drop = document.getElementById("chat-drop");
  if (!form || !input || !csrfEl || !chipsEl) return;

  const MAX_FILES = 5;
  const MAX_BYTES = 25 * 1024 * 1024;
  const ALLOWED = /\.(png|jpe?g|gif|webp|pdf|txt|md|csv|json|log|mp3|m4a|wav|ogg|mp4|webm)$/i;
  const REASON = {
    CHAT_FILE_TYPE_NOT_ALLOWED: "that kind of file is not allowed (use images, PDF, audio, video or text)",
    CHAT_FILE_CONTENT_MISMATCH: "the file does not look like its name says",
    CHAT_FILE_TOO_BIG: "the file is over 25 MB",
    CHAT_FILE_EMPTY: "the file is empty",
    CHAT_FILE_QUOTA: "the file store is full",
  };

  /** Files ready to send: {id, name, kind} ; and uploads still running. */
  let ready = [];
  let busy = 0;
  let notice = "";

  function render() {
    // The box is `required`, which would stop a send of only files before our submit handler runs.
    input.required = ready.length === 0;
    chipsEl.textContent = "";
    ready.forEach(function (f, i) {
      const chip = document.createElement("span");
      chip.className = "chip chat-attach-chip";
      chip.textContent = (f.kind === "image" ? "🖼 " : f.kind === "pdf" ? "📄 " : f.kind === "audio" ? "🎵 " : f.kind === "video" ? "🎬 " : "📃 ") + f.name + " ";
      const x = document.createElement("button");
      x.type = "button";
      x.className = "chat-attach-x";
      x.setAttribute("aria-label", "Remove " + f.name);
      x.textContent = "✕";
      x.addEventListener("click", function () {
        ready.splice(i, 1);
        render();
      });
      chip.appendChild(x);
      chipsEl.appendChild(chip);
    });
    if (busy) {
      const b = document.createElement("span");
      b.className = "chat-attach-busy note";
      b.textContent = "Uploading " + busy + " file" + (busy === 1 ? "" : "s") + "…";
      chipsEl.appendChild(b);
    }
    if (notice) {
      const n = document.createElement("span");
      n.className = "chat-attach-notice bad";
      n.textContent = notice;
      chipsEl.appendChild(n);
    }
  }

  function upload(file) {
    notice = "";
    if (ready.length + busy >= MAX_FILES) {
      notice = "At most " + MAX_FILES + " files per message.";
      render();
      return;
    }
    if (!ALLOWED.test(file.name || "")) {
      notice = (file.name || "That file") + ": " + REASON.CHAT_FILE_TYPE_NOT_ALLOWED + ".";
      render();
      return;
    }
    if (file.size > MAX_BYTES) {
      notice = file.name + ": " + REASON.CHAT_FILE_TOO_BIG + ".";
      render();
      return;
    }
    busy += 1;
    render();
    fetch("/api/chat/files?name=" + encodeURIComponent(file.name), {
      method: "POST",
      credentials: "same-origin",
      headers: { "X-CSRF-Token": csrfEl.value, "Content-Type": "application/octet-stream" },
      body: file,
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { res: res, data: data };
        });
      })
      .then(function (r) {
        if (r.res.ok && r.data && r.data.ok) {
          ready.push({ id: r.data.file.id, name: r.data.file.name, kind: r.data.file.kind });
        } else {
          const code = r.data && r.data.error;
          notice = file.name + ": " + (REASON[code] || "could not be attached (" + (code || r.res.status) + ")") + ".";
        }
      })
      .catch(function () {
        notice = file.name + ": the upload failed. Check the connection and try again.";
      })
      .then(function () {
        busy -= 1;
        render();
      });
  }

  function addFiles(list) {
    Array.prototype.slice.call(list || []).forEach(upload);
  }

  if (attachBtn && fileInput) {
    attachBtn.addEventListener("click", function () {
      fileInput.click();
    });
    fileInput.addEventListener("change", function () {
      addFiles(fileInput.files);
      fileInput.value = "";
    });
  }

  // Pasting a screenshot attaches it.
  input.addEventListener("paste", function (e) {
    const items = (e.clipboardData && e.clipboardData.files) || [];
    if (items.length) {
      e.preventDefault();
      addFiles(items);
    }
  });

  // The drop zone shows only while a file is being dragged over the page.
  let depth = 0;
  function hasFiles(e) {
    const t = e.dataTransfer && e.dataTransfer.types;
    return !!t && Array.prototype.indexOf.call(t, "Files") >= 0;
  }
  function showDrop(on) {
    if (drop) drop.hidden = !on;
  }
  document.addEventListener("dragenter", function (e) {
    if (!hasFiles(e)) return;
    depth += 1;
    showDrop(true);
  });
  document.addEventListener("dragleave", function (e) {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) showDrop(false);
  });
  document.addEventListener("dragover", function (e) {
    if (hasFiles(e)) e.preventDefault();
  });
  document.addEventListener("drop", function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    showDrop(false);
    addFiles(e.dataTransfer.files);
  });

  // On send (before the chat script reads the box): add the references, then empty the chips.
  form.addEventListener(
    "submit",
    function (e) {
      if (busy) {
        e.preventDefault();
        e.stopImmediatePropagation();
        notice = "Wait for the upload to finish, then send.";
        render();
        return;
      }
      if (!ready.length) return;
      const tokens = ready.map(function (f) {
        return "[[file:" + f.id + "|" + f.name + "]]";
      });
      input.value = (input.value.trim() ? input.value.replace(/\s+$/, "") + "\n" : "") + tokens.join("\n");
      ready = [];
      notice = "";
      render();
    },
    true,
  );

  window.RickChatAttach = { count: function () { return ready.length; } };
})();
