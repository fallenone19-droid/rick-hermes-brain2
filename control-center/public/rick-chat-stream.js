/**
 * Rick Chat: live typing and readable formatting.
 * Display only. POST /api/chat (rick-chat-ux.js) stays the one real send path;
 * this file watches the thread, shows the reply as it is typed (GET /api/chat/stream/<id>),
 * and formats finished replies (code blocks with Copy, lists, bold, links).
 * Text is only ever added with textContent, never innerHTML.
 */
(function () {
  "use strict";

  /** Split reply text into blocks: {type:"code",lang,text} | {type:"p"|"h"|"ul"|"ol", ...}. */
  function parseBlocks(src) {
    const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    let para = [];
    let list = null;
    const flushPara = function () {
      if (para.length) out.push({ type: "p", text: para.join("\n") });
      para = [];
    };
    const flushList = function () {
      if (list) out.push(list);
      list = null;
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const fence = /^```\s*([\w+-]*)\s*$/.exec(line);
      if (fence) {
        flushPara();
        flushList();
        const code = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) code.push(lines[i++]);
        out.push({ type: "code", lang: fence[1] || "", text: code.join("\n") });
        continue;
      }
      const h = /^(#{1,3})\s+(.*)$/.exec(line);
      if (h) {
        flushPara();
        flushList();
        out.push({ type: "h", text: h[2] });
        continue;
      }
      const ul = /^\s*[-*]\s+(.*)$/.exec(line);
      const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
      if (ul || ol) {
        flushPara();
        const kind = ul ? "ul" : "ol";
        if (!list || list.type !== kind) {
          flushList();
          list = { type: kind, items: [] };
        }
        list.items.push((ul || ol)[1]);
        continue;
      }
      if (!line.trim()) {
        flushPara();
        flushList();
        continue;
      }
      flushList();
      para.push(line);
    }
    flushPara();
    flushList();
    return out;
  }

  /**
   * Inline pieces: `code`, **bold**, ![alt](http-image-url), [text](http-url).
   * Returns [{t:"text"|"code"|"b"|"img"|"a", text, href?, src?}].
   * Images (added 2026-12-25, "there is no picture morty"): a markdown image with an
   * http(s) source renders as a real picture; anything else stays plain text.
   */
  function parseInline(src) {
    const parts = [];
    const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
    let last = 0;
    let m;
    const s = String(src || "");
    while ((m = re.exec(s))) {
      if (m.index > last) parts.push({ t: "text", text: s.slice(last, m.index) });
      if (m[1] != null) parts.push({ t: "code", text: m[1] });
      else if (m[2] != null) parts.push({ t: "b", text: m[2] });
      else if (m[4] != null) parts.push({ t: "img", text: m[3] || "picture", src: m[4] });
      else parts.push({ t: "a", text: m[5], href: m[6] });
      last = re.lastIndex;
    }
    if (last < s.length) parts.push({ t: "text", text: s.slice(last) });
    return parts;
  }

  function fillInline(el, src) {
    parseInline(src).forEach(function (p) {
      if (p.t === "text") {
        el.appendChild(document.createTextNode(p.text));
        return;
      }
      if (p.t === "img") {
        // A picture in the reply: shown inline, opens full size in a new tab. No referrer leaves
        // the Command Center; a broken link falls back to its alt text instead of a blank box.
        const link = document.createElement("a");
        link.href = p.src;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.className = "chat-img-link";
        const img = document.createElement("img");
        img.className = "chat-img";
        img.alt = p.text;
        img.title = p.text;
        img.loading = "lazy";
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.src = p.src;
        img.addEventListener("error", function () {
          link.textContent = "[picture did not load: " + p.text + "] " + p.src;
        });
        link.appendChild(img);
        el.appendChild(link);
        return;
      }
      const node = document.createElement(p.t === "code" ? "code" : p.t === "b" ? "strong" : "a");
      node.textContent = p.text;
      if (p.t === "a") {
        node.href = p.href;
        node.target = "_blank";
        node.rel = "noopener noreferrer";
      }
      el.appendChild(node);
    });
  }

  /**
   * navigator.clipboard needs a secure context (https, or localhost) — Rick's Control Center is
   * plain http (including over Tailscale), so navigator.clipboard is undefined there and the
   * modern path never runs. document.execCommand("copy") has no such restriction, so it is the
   * real copy path on http; the modern API is only a nicer-if-available first try.
   */
  function legacyCopy(text) {
    if (typeof document === "undefined") return false;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_e) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text, btn) {
    const done = function (ok) {
      const was = btn.getAttribute("data-label") || btn.textContent;
      btn.setAttribute("data-label", was);
      btn.textContent = ok ? "Copied" : "Copy failed";
      setTimeout(function () {
        btn.textContent = was;
      }, 1500);
    };
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(
        function () {
          done(true);
        },
        function () {
          done(legacyCopy(text));
        },
      );
      return;
    }
    done(legacyCopy(text));
  }

  function copyButton(getText, label) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chat-copy";
    b.textContent = label || "Copy";
    b.addEventListener("click", function () {
      copyText(getText(), b);
    });
    return b;
  }

  function renderInto(body, src) {
    body.textContent = "";
    body.classList.add("chat-md");
    parseBlocks(src).forEach(function (b) {
      if (b.type === "code") {
        const wrap = document.createElement("div");
        wrap.className = "chat-code";
        const bar = document.createElement("div");
        bar.className = "chat-code-bar";
        const lang = document.createElement("span");
        lang.textContent = b.lang || "code";
        bar.appendChild(lang);
        bar.appendChild(copyButton(function () { return b.text; }));
        const pre = document.createElement("pre");
        const code = document.createElement("code");
        code.textContent = b.text;
        pre.appendChild(code);
        wrap.appendChild(bar);
        wrap.appendChild(pre);
        body.appendChild(wrap);
      } else if (b.type === "ul" || b.type === "ol") {
        const list = document.createElement(b.type);
        b.items.forEach(function (it) {
          const li = document.createElement("li");
          fillInline(li, it);
          list.appendChild(li);
        });
        body.appendChild(list);
      } else {
        const el = document.createElement(b.type === "h" ? "h4" : "p");
        fillInline(el, b.text);
        body.appendChild(el);
      }
    });
  }

  function formatFinished(bubble) {
    if (bubble.getAttribute("data-md") === "1") return;
    if (bubble.classList.contains("chat-error") || bubble.classList.contains("hint")) return;
    if (bubble.getAttribute("data-role") !== "assistant") return;
    const body = bubble.querySelector(".chat-bubble-body");
    if (!body) return;
    const raw = body.textContent || "";
    // A build result or any other Rick message can carry a file token too — strip it to plain chips before
    // markdown rendering, the same as a user message's attachments, so it never shows as raw [[file:...]] text.
    const parsed = parseAttachments(raw);
    const src = parsed.text;
    bubble.setAttribute("data-md", "1");
    renderInto(body, src);
    const attBox = buildAttachmentsBox(parsed.files);
    if (attBox) bubble.appendChild(attBox);
    const tools = document.createElement("div");
    tools.className = "chat-bubble-tools";
    tools.appendChild(copyButton(function () { return src; }, "Copy reply"));
    bubble.appendChild(tools);
  }

  const FILE_TOKEN = /\[\[file:(cf_[0-9a-f]{24})\|([^\[\]|\n]{1,120})\]\]/g;

  /** Split a message into its text and its attached files (pure; used by the page and the tests). */
  function parseAttachments(src) {
    const files = [];
    const text = String(src || "").replace(FILE_TOKEN, function (_m, id, name) {
      files.push({ id: id, name: name });
      return "";
    });
    return { text: text.replace(/\n{3,}/g, "\n\n").trim(), files: files };
  }

  function kindOf(name) {
    const ext = (/\.([A-Za-z0-9]{1,5})$/.exec(name) || [])[1];
    const e = (ext || "").toLowerCase();
    if (/^(png|jpe?g|gif|webp)$/.test(e)) return "image";
    if (/^(mp3|m4a|wav|ogg)$/.test(e)) return "audio";
    if (/^(mp4|webm)$/.test(e)) return "video";
    if (e === "pdf") return "pdf";
    if (e === "zip") return "archive";
    return "text";
  }

  /** The chips for a message's attached files (image previews, audio/video players, links for the rest) — or null if there are none. Shared by user and assistant bubbles alike. */
  function buildAttachmentsBox(files) {
    if (!files || !files.length) return null;
    const box = document.createElement("div");
    box.className = "chat-atts";
    files.forEach(function (f) {
      const url = "/api/chat/files/" + encodeURIComponent(f.id);
      const kind = kindOf(f.name);
      const wrap = document.createElement("div");
      wrap.className = "chat-att chat-att-" + kind;
      if (kind === "image") {
        const a = document.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        const img = document.createElement("img");
        img.src = url;
        img.alt = f.name;
        img.className = "chat-att-img";
        img.loading = "lazy";
        a.appendChild(img);
        wrap.appendChild(a);
      } else if (kind === "audio" || kind === "video") {
        const m = document.createElement(kind);
        m.controls = true;
        m.preload = "metadata";
        m.src = url;
        m.className = "chat-att-media";
        wrap.appendChild(m);
      }
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "chat-att-link";
      link.textContent = (kind === "pdf" ? "📄 " : kind === "archive" ? "📦 " : kind === "text" ? "📃 " : "") + f.name + (kind === "image" || kind === "audio" || kind === "video" ? "" : " · Download ⬇");
      wrap.appendChild(link);
      box.appendChild(wrap);
    });
    return box;
  }

  /** Show attached files under a user message: image previews, audio and video players, links for the rest. */
  function formatUser(bubble) {
    if (bubble.getAttribute("data-att") === "1") return;
    const body = bubble.querySelector(".chat-bubble-body");
    if (!body || (body.textContent || "").indexOf("[[file:") < 0) return;
    const parsed = parseAttachments(body.textContent);
    if (!parsed.files.length) return;
    bubble.setAttribute("data-att", "1");
    body.textContent = parsed.text;
    const box = buildAttachmentsBox(parsed.files);
    if (box) bubble.appendChild(box);
  }

  /**
   * Split the live stream into tool-step lines and prose. The server marks each
   * step as its own "[...]" line ("[running run_shell({...})]", "[done check: ...]").
   * Those used to fill the whole screen; now they fold under one "Task running" line.
   * @param {string} text
   * @returns {{ steps: string[], prose: string }}
   */
  function splitLiveSteps(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const steps = [];
    const prose = [];
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      const m = /^\[(.*)\]$/.exec(t);
      if (m && m[1].trim()) steps.push(m[1].trim());
      else prose.push(lines[i]);
    }
    return { steps: steps, prose: prose.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
  }

  /** One-line label for the folded step list. */
  function stepsSummaryLabel(steps, done) {
    const n = steps.length;
    const last = n ? steps[n - 1] : "";
    const short = last.length > 90 ? last.slice(0, 87) + "…" : last;
    const head = done ? "Task finished" : "Task running";
    return head + " · " + n + (n === 1 ? " step" : " steps") + (short ? " · " + short : "") + " — click to see what Rick is doing";
  }

  /**
   * Render live text into the bubble body: a folded <details> of steps (kept across
   * updates so an open panel stays open) and the prose beneath it. textContent only.
   */
  function renderLive(body, text) {
    if (!body) return;
    const parts = splitLiveSteps(text);
    let details = body.querySelector("details.chat-steps");
    if (parts.steps.length) {
      if (!details) {
        details = document.createElement("details");
        details.className = "chat-steps";
        const summary = document.createElement("summary");
        summary.className = "chat-steps-summary";
        details.appendChild(summary);
        const list = document.createElement("ol");
        list.className = "chat-steps-list";
        details.appendChild(list);
        body.insertBefore(details, body.firstChild);
      }
      const summary = details.querySelector("summary");
      if (summary) summary.textContent = stepsSummaryLabel(parts.steps, false);
      const list = details.querySelector("ol");
      if (list) {
        while (list.childNodes.length > parts.steps.length) list.removeChild(list.lastChild);
        for (let i = 0; i < parts.steps.length; i++) {
          let li = list.childNodes[i];
          if (!li) {
            li = document.createElement("li");
            list.appendChild(li);
          }
          if (li.textContent !== parts.steps[i]) li.textContent = parts.steps[i];
        }
      }
    }
    let prose = body.querySelector(".chat-live-prose");
    if (!prose) {
      prose = document.createElement("div");
      prose.className = "chat-live-prose";
      body.appendChild(prose);
    }
    prose.textContent = parts.prose || (parts.steps.length ? "" : "Rick is typing…");
  }

  function boot() {
    const thread = document.getElementById("chat-thread");
    if (!thread) return;
    const seen = new Set();
    let live = null;
    let liveText = "";
    let source = null;
    let safety = null;
    let reconnects = 0;
    let liveId = "";

    function dropLive() {
      if (source) {
        source.close();
        source = null;
      }
      if (safety) clearTimeout(safety);
      safety = null;
      if (live && live.parentNode) live.parentNode.removeChild(live);
      live = null;
      liveText = "";
      reconnects = 0;
    }

    function openSource(requestId) {
      source = new EventSource("/api/chat/stream/" + encodeURIComponent(requestId));
      source.onmessage = onEvent;
      source.onerror = function () {
        if (source) source.close();
        source = null;
      };
    }

    function onEvent(e) {
      let ev = null;
      try {
        ev = JSON.parse(e.data);
      } catch (_e) {
        void _e;
        return;
      }
      if (!live) return;
      const body = live.querySelector(".chat-bubble-body");
      if (ev.type === "snapshot") liveText = ev.text || "";
      else if (ev.type === "delta") liveText += ev.delta || "";
      else if (ev.type === "end") {
        if (source) source.close();
        source = null;
        // A second try after a timeout opens a new channel: look again. The finished reply
        // replaces this bubble; if it never comes, tidy up.
        if (!ev.aborted && reconnects < 2) {
          reconnects += 1;
          const again = liveId;
          setTimeout(function () {
            if (live && !source) openSource(again);
          }, 1500);
        }
        if (safety) clearTimeout(safety);
        safety = setTimeout(dropLive, 20000);
        return;
      }
      renderLive(body, liveText);
      thread.scrollTop = thread.scrollHeight;
    }

    function startLive(requestId) {
      dropLive();
      if (typeof EventSource === "undefined") return;
      liveId = requestId;
      live = document.createElement("div");
      live.className = "chat-bubble rick chat-streaming";
      live.setAttribute("data-role", "assistant");
      live.setAttribute("data-live", "1");
      const body = document.createElement("div");
      body.className = "chat-bubble-body";
      live.appendChild(body);
      renderLive(body, "");
      thread.appendChild(live);
      openSource(requestId);
    }

    function scan() {
      thread.querySelectorAll(".chat-bubble").forEach(function (b) {
        if (b.getAttribute("data-live") === "1") return;
        const role = b.getAttribute("data-role");
        const rid = b.getAttribute("data-client-request-id");
        if (role === "user") formatUser(b);
        if (role === "user" && b.classList.contains("chat-pending") && rid && !seen.has(rid)) {
          seen.add(rid);
          startLive(rid);
        } else if (role === "assistant") {
          if (live && !b.hasAttribute("data-md") && !b.classList.contains("hint")) dropLive();
          formatFinished(b);
        }
      });
    }

    new MutationObserver(scan).observe(thread, { childList: true });
    scan();
  }

  if (typeof window !== "undefined") window.RickChatFormat = { parseBlocks: parseBlocks, parseInline: parseInline, parseAttachments: parseAttachments, kindOf: kindOf, copyText: copyText, legacyCopy: legacyCopy, splitLiveSteps: splitLiveSteps, stepsSummaryLabel: stepsSummaryLabel };
  if (typeof document !== "undefined" && document.getElementById) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
