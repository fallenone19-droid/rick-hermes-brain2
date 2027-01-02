/**
 * Load production public Rick Chat UX lifecycle (+ optional ux.js) in a Node VM
 * with fake sessionStorage / minimal DOM. Behavioral parity — not regex-only.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import * as Lib from "../lib/rick-chat-ux-lifecycle.js";

const PUBLIC = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../public",
);

/** Node-only writers removed from browser allowlist (Repair-10). */
export const NODE_ONLY_LIFECYCLE_WRITERS = Object.freeze([
  "persistDetachedObservations",
  "upsertDetachedObservation",
  "removeDetachedObservation",
  "commitStagedDetachedOnNewChatSuccess",
  "reconcileStagedDetachedOnNewChatFailure",
  "applyNewChatSuccessToClientStorage",
  "clearPersistedActiveRequest",
]);

/**
 * Attach Node ESM writers onto a browser Life object for test seeding /
 * mutation matrices. Production browser global does NOT expose these.
 * @param {object} Life
 */
export function attachNodeOnlyLifecycleWriters(Life) {
  if (!Life || typeof Life !== "object") return Life;
  for (const name of NODE_ONLY_LIFECYCLE_WRITERS) {
    if (typeof Lib[name] === "function") {
      Life[name] = Lib[name];
    }
  }
  return Life;
}

export function memoryStorage(initial) {
  const map = new Map(initial || []);
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(String(k), String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    _map: map,
  };
}

/**
 * @param {{
 *   activeThreadId?: string,
 *   fetchImpl?: Function,
 *   storage?: object,
 *   loadUx?: boolean,
 *   attachNodeWriters?: boolean,
 * }} [opts]
 */
export function loadPublicRickChatLifecycle(opts = {}) {
  const storage = opts.storage || memoryStorage();
  const activeThreadId = opts.activeThreadId || "cc_chat_primary";
  const bubbles = [];
  const notices = [];
  let reloaded = false;
  let fetchImpl = opts.fetchImpl || null;

  const listeners = {
    formSubmit: null,
    newChatClick: null,
  };

  function el(extra) {
    const node = {
      hidden: false,
      disabled: false,
      value: "",
      textContent: "",
      className: "",
      style: {},
      children: [],
      attributes: Object.create(null),
      getAttribute(name) {
        if (Object.prototype.hasOwnProperty.call(this.attributes, name)) {
          return this.attributes[name];
        }
        return null;
      },
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      },
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      querySelectorAll() {
        return [];
      },
      querySelector() {
        return null;
      },
      addEventListener() {},
      focus() {},
      scrollTop: 0,
      scrollHeight: 100,
      clientHeight: 100,
      ...extra,
    };
    return node;
  }

  const form = el({
    id: "rick-chat-form",
    attributes: {
      "data-rick-chat-async": "1",
      "data-rick-chat-endpoint": "/api/chat",
      "data-rick-chat-new": "/api/chat/new",
      "data-rick-chat-session-open": "/api/chat/session-open",
      "data-rick-chat-obs-scope": "legacy",
      "data-active-thread-id": activeThreadId,
    },
    addEventListener(type, fn) {
      if (type === "submit") listeners.formSubmit = fn;
    },
    requestSubmit() {
      if (listeners.formSubmit) listeners.formSubmit({ preventDefault() {} });
    },
    dispatchEvent(ev) {
      if (ev && ev.type === "submit" && listeners.formSubmit) {
        listeners.formSubmit({ preventDefault() {} });
      }
      return true;
    },
  });
  const thread = el({
    id: "chat-thread",
    attributes: { "data-active-thread-id": activeThreadId },
    getAttribute(name) {
      if (name === "data-active-thread-id") return activeThreadId;
      return el.prototype
        ? null
        : Object.prototype.hasOwnProperty.call(this.attributes, name)
          ? this.attributes[name]
          : null;
    },
  });
  // Fix getAttribute on thread to read active id
  thread.getAttribute = function (name) {
    if (name === "data-active-thread-id") return activeThreadId;
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  };

  const inputListeners = {};
  const input = el({ id: "chat-input", addEventListener(type, fn) { inputListeners[type] = fn; } });
  const csrf = el({ id: "rick-chat-csrf", value: "csrf_test" });
  const sendBtn = el({ id: "chat-send-btn" });
  const working = el({ id: "chat-working", hidden: true });
  const workingText = el({ id: "chat-working-text" });
  const composerStatus = el({ id: "chat-composer-status", hidden: true });

  const newChatBtn = {
    addEventListener(type, fn) {
      if (type === "click") listeners.newChatClick = fn;
    },
    click() {
      if (listeners.newChatClick) {
        listeners.newChatClick({ preventDefault() {} });
      }
    },
  };

  // The chat list on the left and the "reading an older chat" notice (both only when a test asks for them).
  const viewBanner = el({ id: "chat-view-banner", hidden: true });
  const sessions = { addEventListener(type, fn) { if (type === "click") listeners.sessionClick = fn; } };
  const formClasses = new Set();
  form.classList = { toggle: (c, on) => (on ? formClasses.add(c) : formClasses.delete(c)), add: (c) => formClasses.add(c), remove: (c) => formClasses.delete(c), contains: (c) => formClasses.has(c) };

  const document = {
    getElementById(id) {
      if (id === "chat-view-banner" && opts.chatList) return viewBanner;
      return (
        {
          "rick-chat-form": form,
          "chat-thread": thread,
          "chat-input": input,
          "rick-chat-csrf": csrf,
          "chat-send-btn": sendBtn,
          "chat-working": working,
          "chat-working-text": workingText,
          "chat-composer-status": composerStatus,
        }[id] || null
      );
    },
    querySelector(sel) {
      if (sel === "[data-active-thread-id]") return thread;
      if (sel === "[data-rick-chat-sessions]" && opts.chatList) return sessions;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === "[data-rick-chat-new]" || sel === "button[data-rick-chat-new]") return [newChatBtn];
      return [];
    },
    createElement(tag) {
      const node = el({ tagName: tag });
      const origAppend = node.appendChild.bind(node);
      node.appendChild = function (child) {
        if (child && child.className && /bubble|chat-/.test(child.className)) {
          bubbles.push(child);
        }
        return origAppend(child);
      };
      return node;
    },
  };

  // Suppress session-open once-fire before UX boot.
  storage.setItem("rick.cc.chatSessionOpenDiag.v1", "1");

  const root = {
    sessionStorage: storage,
    document,
    console,
    performance: { now: () => Date.now() },
    AbortController: class {
      constructor() {
        this.signal = {};
      }
      abort() {}
    },
    setTimeout,
    clearTimeout,
    fetch(...args) {
      if (!fetchImpl) return Promise.reject(new Error("no fetchImpl"));
      return fetchImpl(...args);
    },
    _reloaded: false,
  };
  root.globalThis = root;
  root.window = root;
  root.window.location = {
    reload() {
      root._reloaded = true;
      reloaded = true;
    },
    href: "/chat",
  };

  const ctx = vm.createContext(root);
  // Repair-6: ONE canonical browser lifecycle — no R4/R5 override chain.
  vm.runInContext(
    fs.readFileSync(path.join(PUBLIC, "rick-chat-ux-lifecycle.js"), "utf8"),
    ctx,
  );
  // Allow caller to install fetch before UX boot listeners fire network.
  if (typeof opts.fetchImpl === "function") {
    fetchImpl = opts.fetchImpl;
  }
  if (opts.loadUx !== false) {
    vm.runInContext(
      fs.readFileSync(path.join(PUBLIC, "rick-chat-ux.js"), "utf8"),
      ctx,
    );
  }

  // Default: attach Node-only writers onto a SHALLOW COPY for mutation
  // matrices. rawBrowserLife stays the true browser allowlist surface.
  // Pass attachNodeWriters:false when asserting browser export surface.
  const rawBrowserLife = root.RickChatUxLifecycle;
  const Life =
    opts.attachNodeWriters === false
      ? rawBrowserLife
      : attachNodeOnlyLifecycleWriters({ ...rawBrowserLife });

  return {
    Life,
    rawBrowserLife,
    storage,
    root,
    form,
    input,
    csrf,
    bubbles,
    notices,
    listeners,
    get reloaded() {
      return reloaded || root._reloaded;
    },
    setFetch(fn) {
      fetchImpl = fn;
    },
    setActiveThreadId(id) {
      // mutation visible via closure — recreate getAttribute
      thread.getAttribute = function (name) {
        if (name === "data-active-thread-id") return id;
        return null;
      };
      form.attributes["data-active-thread-id"] = id;
    },
    submitForm() {
      if (!listeners.formSubmit) throw new Error("no form submit listener");
      listeners.formSubmit({ preventDefault() {} });
    },
    viewBanner,
    sendBtn,
    composerStatus,
    clickMessageBox() { inputListeners.click({}); },
    clickChatInList(threadId) {
      const item = { getAttribute: (n) => (n === "data-thread-id" ? threadId : null) };
      listeners.sessionClick({ type: "click", preventDefault() {}, target: { closest: () => item } });
    },
    clickNewChat() {
      newChatBtn.click();
    },
  };
}
