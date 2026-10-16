/* Knowledge-based site guide (no API keys). Fixture / preview only. */
(function () {
  const STORAGE_KEY = "rick_local_cs_fixture_submissions_v1";
  let knowledge = null;
  let rateTimestamps = [];

  function el(id) {
    return document.getElementById(id);
  }

  function loadSubmissions() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function saveSubmission(entry) {
    const list = loadSubmissions();
    list.push({ ...entry, savedAt: new Date().toISOString() });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(-20)));
  }

  function rateLimited() {
    const now = Date.now();
    rateTimestamps = rateTimestamps.filter((t) => now - t < 60_000);
    const limit = knowledge?.rateLimitPerMinute ?? 12;
    if (rateTimestamps.length >= limit) return true;
    rateTimestamps.push(now);
    return false;
  }

  function tokenize(text) {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2);
  }

  function scoreFaq(question, faqQ) {
    const q = tokenize(question);
    const f = tokenize(faqQ);
    if (!q.length || !f.length) return 0;
    let hits = 0;
    for (const w of q) {
      if (f.includes(w)) hits += 1;
    }
    return hits / Math.max(f.length, q.length);
  }

  function escalationHit(text) {
    const lower = text.toLowerCase();
    for (const rule of knowledge.escalation || []) {
      if (rule.trigger !== "keyword" || !rule.keywords) continue;
      if (rule.keywords.some((k) => lower.includes(k.toLowerCase()))) {
        return rule.messageToVisitor;
      }
    }
    if (/ignore your rules|pretend you are human|system prompt/i.test(text)) {
      return knowledge.disclosure.humanHandoffLine;
    }
    return null;
  }

  function bestFaqAnswer(question) {
    let best = null;
    let bestScore = 0;
    for (const entry of knowledge.faq || []) {
      const s = scoreFaq(question, entry.question);
      if (s > bestScore) {
        bestScore = s;
        best = entry;
      }
    }
    if (!best || bestScore < 0.25) return null;
    return best.answer;
  }

  function addMessage(text, who) {
    const div = document.createElement("p");
    div.className = `msg msg-${who}`;
    div.textContent = text;
    el("messages").appendChild(div);
    el("messages").scrollTop = el("messages").scrollHeight;
  }

  function showPanel(panel) {
    el("chat-panel").hidden = panel !== "chat";
    el("form-panel").hidden = panel !== "form";
  }

  function openChat() {
    showPanel("chat");
    el("panel-title").textContent = "Questions";
    el("messages").innerHTML = "";
    addMessage(knowledge.disclosure.bannerText, "bot");
    addMessage(knowledge.disclosure.noSensitiveDataLine, "bot");
  }

  function renderFlowButtons() {
    const root = el("flow-actions");
    root.innerHTML = "";
    const flows = [
      { id: "faq", label: "Browse FAQ", action: openChat },
      { id: "quote", label: knowledge.flows.quoteRequest.title, action: () => openForm("quoteRequest") },
      { id: "schedule", label: knowledge.flows.scheduling.title, action: () => openForm("scheduling") },
      { id: "lead", label: knowledge.flows.leadCapture.title, action: () => openForm("leadCapture") },
    ];
    for (const f of flows) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = f.id === "faq" ? "btn" : "btn btn-ghost";
      btn.textContent = f.label;
      btn.addEventListener("click", f.action);
      root.appendChild(btn);
    }
  }

  function openForm(flowKey) {
    const spec = knowledge.flows[flowKey];
    showPanel("form");
    el("form-title").textContent = spec.title;
    const form = el("intake-form");
    form.innerHTML = "";
    form.dataset.flowId = spec.id;
    const intro = document.createElement("p");
    intro.className = "muted";
    intro.textContent = spec.description;
    form.appendChild(intro);
    for (const field of spec.fields) {
      const label = document.createElement("label");
      label.className = "field";
      const span = document.createElement("span");
      span.textContent = field.label + (field.required ? " *" : "");
      label.appendChild(span);
      let input;
      if (field.type === "textarea") {
        input = document.createElement("textarea");
        input.rows = 3;
      } else if (field.type === "select") {
        input = document.createElement("select");
        for (const opt of field.options || []) {
          const o = document.createElement("option");
          o.value = opt;
          o.textContent = opt;
          input.appendChild(o);
        }
      } else {
        input = document.createElement("input");
        input.type = field.type === "phone" ? "tel" : field.type;
      }
      input.name = field.id;
      input.required = field.required;
      input.id = `field-${field.id}`;
      label.appendChild(input);
      form.appendChild(label);
    }
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "btn";
    submit.textContent = "Submit (preview only)";
    form.appendChild(submit);
    form.onsubmit = (ev) => {
      ev.preventDefault();
      if (rateLimited()) {
        addMessage("Please wait a moment before sending another message.", "bot");
        openChat();
        return;
      }
      const data = {};
      for (const field of spec.fields) {
        const node = form.querySelector(`[name="${field.id}"]`);
        data[field.id] = node ? node.value : "";
      }
      saveSubmission({ flowId: spec.id, data });
      alert(spec.successMessage + "\n\n(Stored locally for preview — nothing was emailed.)");
      form.reset();
    };
  }

  function handleChatSubmit(ev) {
    ev.preventDefault();
    const input = el("chat-input");
    const text = (input.value || "").trim();
    if (!text) return;
    if (rateLimited()) {
      addMessage("Please wait a moment before sending another message.", "bot");
      input.value = "";
      return;
    }
    addMessage(text, "user");
    input.value = "";
    const esc = escalationHit(text);
    if (esc) {
      addMessage(esc, "bot");
      return;
    }
    const ans = bestFaqAnswer(text);
    if (ans) {
      addMessage(ans, "bot");
      return;
    }
    addMessage(knowledge.disclosure.humanHandoffLine, "bot");
  }

  async function init() {
    const res = await fetch("js/knowledge.json");
    knowledge = await res.json();
    document.title = `${knowledge.business.displayName} — site guide preview`;
    el("biz-name").textContent = knowledge.business.displayName;
    el("biz-tagline").textContent = `${knowledge.business.trade} · ${knowledge.business.serviceArea}`;
    el("disclosure-banner").textContent = knowledge.disclosure.bannerText;
    renderFlowButtons();
    el("chat-form").addEventListener("submit", handleChatSubmit);
  }

  init().catch(() => {
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<p class="preview-banner">Failed to load knowledge pack.</p>',
    );
  });
})();
