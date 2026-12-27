/**
 * Rick Chat: live typing and readable formatting.
 * Display only. POST /api/chat (rick-chat-ux.js) stays the one real send path;
 * this file watches the thread, shows the reply as it is typed (GET /api/chat/stream/<id>),
 * and formats finished replies (code blocks with Copy, lists, bold, links).
 * Text is only ever added with textContent, never innerHTML.
 */
(function () {
  "use strict";

  /**
   * Split reply text into blocks: {type:"code",lang,text} | {type:"p"|"h"|"ul"|"ol"|"bq"|"hr"|"table", ...}.
   * 2026-12-27 (Michael: "add the thinking blocks and markdown first"): headings keep their level,
   * quotes, rules, tables, task items and numbered-list starts are recognised. Still plain data in,
   * DOM nodes out; nothing here produces HTML text.
   */
  function parseBlocks(src) {
    const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    let para = [];
    let list = null;
    let quote = [];
    const flushPara = function () {
      if (para.length) out.push({ type: "p", text: para.join("\n") });
      para = [];
    };
    const flushList = function () {
      if (list) out.push(list);
      list = null;
    };
    const flushQuote = function () {
      if (quote.length) out.push({ type: "bq", text: quote.join("\n") });
      quote = [];
    };
    const flushAll = function () {
      flushPara();
      flushList();
      flushQuote();
    };
    const isTableRow = function (s) {
      return /^\s*\|.*\|\s*$/.test(s || "");
    };
    const isTableSep = function (s) {
      return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(s || "") && /-/.test(s || "");
    };
    const splitRow = function (s) {
      return String(s).trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); });
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const fence = /^```\s*([\w+-]*)\s*$/.exec(line);
      if (fence) {
        flushAll();
        const code = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) code.push(lines[i++]);
        out.push({ type: "code", lang: fence[1] || "", text: code.join("\n") });
        continue;
      }
      const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
      if (h) {
        flushAll();
        out.push({ type: "h", level: h[1].length, text: h[2] });
        continue;
      }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
        flushAll();
        out.push({ type: "hr" });
        continue;
      }
      if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        flushAll();
        const head = splitRow(line);
        const rows = [];
        i += 2;
        while (i < lines.length && isTableRow(lines[i])) rows.push(splitRow(lines[i++]));
        i--;
        out.push({ type: "table", head: head, rows: rows });
        continue;
      }
      const bq = /^\s*>\s?(.*)$/.exec(line);
      if (bq) {
        flushPara();
        flushList();
        quote.push(bq[1]);
        continue;
      }
      const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
      const ol = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
      if (ul || ol) {
        flushPara();
        flushQuote();
        const kind = ul ? "ul" : "ol";
        if (!list || list.type !== kind) {
          flushList();
          list = { type: kind, items: [] };
          if (ol && Number(ol[1]) > 1) list.start = Number(ol[1]);
        }
        list.items.push(ul ? ul[1] : ol[2]);
        continue;
      }
      if (!line.trim()) {
        flushAll();
        continue;
      }
      if (list && /^\s{2,}\S/.test(line)) {
        // A wrapped continuation of the previous list item.
        list.items[list.items.length - 1] += "\n" + line.trim();
        continue;
      }
      flushList();
      flushQuote();
      para.push(line);
    }
    flushAll();
    return out;
  }

  /**
   * Thinking (2026-12-27): a reasoning model's "<think>…</think>" text, whether the server tagged
   * it from the provider's reasoning field or the model wrote the tags itself. Pulled out of the
   * reply so it can fold under one line. An unclosed "<think>" (still streaming) counts too.
   * @returns {{ thinking: string, text: string, open: boolean }}
   */
  function splitThinking(src) {
    const s = String(src || "");
    const parts = [];
    let open = false;
    const text = s
      .replace(/<think>([\s\S]*?)<\/think>/g, function (_m, t) {
        if (t.trim()) parts.push(t.trim());
        return "";
      })
      .replace(/<think>([\s\S]*)$/, function (_m, t) {
        open = true;
        if (t.trim()) parts.push(t.trim());
        return "";
      });
    return { thinking: parts.join("\n\n"), text: text.replace(/\n{3,}/g, "\n\n").trim(), open: open };
  }

  function thinkSummaryLabel(thinking, open) {
    const words = thinking ? thinking.split(/\s+/).filter(Boolean).length : 0;
    if (open) return "Thinking…" + (words ? " (" + words + " words so far)" : "");
    return "Thought for " + words + (words === 1 ? " word" : " words") + " — click to read";
  }

  /** The folded thinking panel: created once per container, text updated in place (textContent only). */
  function renderThinking(container, thinking, open) {
    let details = container.querySelector("details.chat-think");
    if (!thinking) {
      if (details && !open) details.parentNode.removeChild(details);
      return;
    }
    if (!details) {
      details = document.createElement("details");
      details.className = "chat-think";
      const summary = document.createElement("summary");
      summary.className = "chat-think-summary";
      details.appendChild(summary);
      const body = document.createElement("div");
      body.className = "chat-think-body";
      details.appendChild(body);
      container.insertBefore(details, container.firstChild);
    }
    const summary = details.querySelector("summary");
    if (summary) summary.textContent = thinkSummaryLabel(thinking, open);
    const body = details.querySelector(".chat-think-body");
    if (body && body.textContent !== thinking) body.textContent = thinking;
  }

  /**
   * Inline pieces: `code`, **bold**, ![alt](http-image-url), [text](http-url).
   * Returns [{t:"text"|"code"|"b"|"img"|"a", text, href?, src?}].
   * Images (added 2026-12-25, "there is no picture morty"): a markdown image with an
   * http(s) source renders as a real picture; anything else stays plain text.
   */
  function parseInline(src) {
    const parts = [];
    // Order matters: code first (nothing inside it is markup), then bold, bold+italic, italic,
    // strikethrough, images, links, and finally bare http(s) addresses (dev server links, docs).
    const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|(?:^|(?<=[\s(]))\*([^*\s][^*\n]*?)\*(?=[\s.,;:!?)]|$)|(?:^|(?<=[\s(]))_([^_\s][^_\n]*?)_(?=[\s.,;:!?)]|$)|~~([^~\n]+)~~|!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"'`)\]]+[^\s<>"'`)\].,;:!?])/g;
    let last = 0;
    let m;
    const s = String(src || "");
    while ((m = re.exec(s))) {
      if (m.index > last) parts.push({ t: "text", text: s.slice(last, m.index) });
      if (m[1] != null) parts.push({ t: "code", text: m[1] });
      else if (m[2] != null) parts.push({ t: "b", text: m[2] });
      else if (m[3] != null) parts.push({ t: "i", text: m[3] });
      else if (m[4] != null) parts.push({ t: "i", text: m[4] });
      else if (m[5] != null) parts.push({ t: "s", text: m[5] });
      else if (m[7] != null) parts.push({ t: "img", text: m[6] || "picture", src: m[7] });
      else if (m[9] != null) parts.push({ t: "a", text: m[8], href: m[9] });
      else parts.push({ t: "a", text: m[10], href: m[10] });
      last = re.lastIndex;
    }
    if (last < s.length) parts.push({ t: "text", text: s.slice(last) });
    return parts;
  }

  const INLINE_TAG = { code: "code", b: "strong", i: "em", s: "del", a: "a" };

  function fillInline(el, src) {
    const task = /^\[([ xX])\]\s+/.exec(String(src || ""));
    if (task) {
      // "- [x] done" task item: a real (read-only) checkbox instead of raw brackets.
      const box = document.createElement("input");
      box.type = "checkbox";
      box.disabled = true;
      box.checked = task[1] !== " ";
      box.className = "chat-task";
      el.appendChild(box);
      el.appendChild(document.createTextNode(" "));
      src = String(src).slice(task[0].length);
    }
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
      const node = document.createElement(INLINE_TAG[p.t] || "span");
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
        if (b.start) list.setAttribute("start", String(b.start));
        b.items.forEach(function (it) {
          const li = document.createElement("li");
          fillInline(li, it);
          list.appendChild(li);
        });
        body.appendChild(list);
      } else if (b.type === "hr") {
        body.appendChild(document.createElement("hr"));
      } else if (b.type === "bq") {
        const q = document.createElement("blockquote");
        fillInline(q, b.text);
        body.appendChild(q);
      } else if (b.type === "table") {
        const wrap = document.createElement("div");
        wrap.className = "chat-table-wrap";
        const table = document.createElement("table");
        table.className = "chat-table";
        const thead = document.createElement("thead");
        const hr = document.createElement("tr");
        b.head.forEach(function (c) {
          const th = document.createElement("th");
          fillInline(th, c);
          hr.appendChild(th);
        });
        thead.appendChild(hr);
        table.appendChild(thead);
        const tbody = document.createElement("tbody");
        b.rows.forEach(function (r) {
          const tr = document.createElement("tr");
          for (let c = 0; c < b.head.length; c++) {
            const td = document.createElement("td");
            fillInline(td, r[c] || "");
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        wrap.appendChild(table);
        body.appendChild(wrap);
      } else {
        const tag = b.type === "h" ? (b.level <= 1 ? "h3" : b.level === 2 ? "h4" : "h5") : "p";
        const el = document.createElement(tag);
        fillInline(el, b.text);
        body.appendChild(el);
      }
    });
  }

  /** The changes saved on a bubble (data-changes, JSON from the reply's meta.changes), or []. */
  function parseChanges(json) {
    if (!json) return [];
    try {
      const list = JSON.parse(json);
      return Array.isArray(list) ? list.filter(function (c) { return c && typeof c.path === "string"; }) : [];
    } catch (e) { return []; }
  }

  function changesSummaryLabel(changes) {
    var added = 0, removed = 0;
    for (var i = 0; i < changes.length; i++) { added += Number(changes[i].added) || 0; removed += Number(changes[i].removed) || 0; }
    return "What changed · " + changes.length + (changes.length === 1 ? " file" : " files") + " · +" + added + " −" + removed + " — click to see the diff";
  }

  /** A diff's text as coloured lines: + added, − removed, @@ hunk headers, the rest context. textContent only. */
  function fillDiff(pre, text) {
    var lines = String(text || "").split("\n");
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i];
      var span = document.createElement("span");
      span.className = l.charAt(0) === "+" ? "diff-add" : l.charAt(0) === "-" ? "diff-del" : l.indexOf("@@") === 0 ? "diff-hunk" : "diff-ctx";
      span.textContent = l;
      pre.appendChild(span);
      pre.appendChild(document.createTextNode("\n"));
    }
  }

  /**
   * "What changed" (2026-12-27): a folded list of the files this reply changed, each with its own folded diff. Goes right
   * after the thinking fold (and the steps, when live), before the answer.
   */
  function renderChanges(container, changes) {
    var old = container.querySelector("details.chat-changes");
    if (old) old.parentNode.removeChild(old);
    if (!changes || !changes.length) return;
    var details = document.createElement("details");
    details.className = "chat-changes";
    var summary = document.createElement("summary");
    summary.className = "chat-changes-summary";
    summary.textContent = changesSummaryLabel(changes);
    details.appendChild(summary);
    var list = document.createElement("div");
    list.className = "chat-changes-list";
    for (var i = 0; i < changes.length; i++) {
      var c = changes[i];
      var file = document.createElement("details");
      file.className = "chat-change";
      var head = document.createElement("summary");
      head.className = "chat-change-summary";
      var name = document.createElement("code");
      name.textContent = c.path;
      head.appendChild(name);
      head.appendChild(document.createTextNode(" · " + (c.kind || "edited") + " · "));
      var plus = document.createElement("span"); plus.className = "diff-add"; plus.textContent = "+" + (Number(c.added) || 0);
      var minus = document.createElement("span"); minus.className = "diff-del"; minus.textContent = "−" + (Number(c.removed) || 0);
      head.appendChild(plus); head.appendChild(document.createTextNode(" ")); head.appendChild(minus);
      file.appendChild(head);
      if (c.diff) {
        var pre = document.createElement("pre");
        pre.className = "chat-diff";
        fillDiff(pre, c.diff);
        file.appendChild(pre);
      }
      if (c.note) {
        var note = document.createElement("p");
        note.className = "note chat-change-note";
        note.textContent = c.note;
        file.appendChild(note);
      }
      list.appendChild(file);
    }
    details.appendChild(list);
    var steps = container.querySelector("details.chat-steps");
    var think = container.querySelector("details.chat-think");
    var after = steps || think;
    container.insertBefore(details, after ? after.nextSibling : container.firstChild);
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
    // Thinking: saved by the server in the message's meta (data-think on the bubble), or written
    // inline as <think> tags by the model. Either way it folds above the answer.
    const th = splitThinking(parsed.text);
    const thinking = [bubble.getAttribute("data-think") || "", th.thinking].filter(Boolean).join("\n\n");
    const src = th.text;
    bubble.setAttribute("data-md", "1");
    renderInto(body, src);
    if (thinking) renderThinking(body, thinking, false);
    renderChanges(body, parseChanges(bubble.getAttribute("data-changes")));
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
    const th = splitThinking(text);
    renderThinking(body, th.thinking, th.open);
    const parts = splitLiveSteps(th.text);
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
        const think = body.querySelector("details.chat-think");
        body.insertBefore(details, think ? think.nextSibling : body.firstChild);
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
    prose.textContent = parts.prose || (parts.steps.length || th.open ? "" : "Rick is typing…");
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

  if (typeof window !== "undefined") window.RickChatFormat = { parseBlocks: parseBlocks, parseInline: parseInline, parseAttachments: parseAttachments, kindOf: kindOf, copyText: copyText, legacyCopy: legacyCopy, splitLiveSteps: splitLiveSteps, stepsSummaryLabel: stepsSummaryLabel, splitThinking: splitThinking, thinkSummaryLabel: thinkSummaryLabel, parseChanges: parseChanges, changesSummaryLabel: changesSummaryLabel, renderChanges: renderChanges };
  if (typeof document !== "undefined" && document.getElementById) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();
