/**
 * Clicking a chat in the list on the left (Michael, 2027-01-01: "chat wont let me click on it"). The current chat must
 * stay writable; an older chat is for reading, says so, and has a way back.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadPublicRickChatLifecycle } from "./helpers-public-ux-vm.js";

const settle = () => new Promise((r) => setTimeout(r, 20));
function page() {
  const opened = [];
  const ux = loadPublicRickChatLifecycle({
    activeThreadId: "cc_thr_now", chatList: true,
    fetchImpl: async (url) => {
      const id = String(url).split("/").pop();
      opened.push(id);
      // What the server really answers, for every chat, the current one included.
      return { ok: true, status: 200, json: async () => ({ ok: true, readOnly: true, writable: false, activePointerUnchanged: true, archivedBanner: id !== "cc_thr_now", thread: { threadId: id, status: id === "cc_thr_now" ? "ACTIVE" : "ARCHIVED" }, messages: [{ role: "user", content: "hi", messageId: "m1" }] }) };
    },
  });
  // The small test page's elements have no class list or child removal of their own.
  const thread = ux.root.document.getElementById("chat-thread");
  Object.defineProperty(thread, "firstChild", { get() { return this.children[0]; } });
  thread.removeChild = function (c) { this.children.splice(this.children.indexOf(c), 1); };
  return { ux, opened };
}

test("clicking the current chat leaves the message box usable and puts the cursor in it", async () => {
  const { ux, opened } = page();
  let focused = 0; ux.input.focus = () => { focused += 1; };
  ux.clickChatInList("cc_thr_now"); await settle();
  assert.equal(ux.input.disabled, false); assert.equal(ux.sendBtn.disabled, false);
  assert.equal(focused, 1); assert.equal(ux.reloaded, false);
  assert.deepEqual(opened.filter((id) => id === "cc_thr_now"), []);
});

test("an older chat: typing is held back, the page says what a click does, and there is a way back", async () => {
  const { ux } = page();
  ux.clickChatInList("cc_thr_old"); await settle();
  assert.equal(ux.input.disabled, false, "a disabled box would swallow the click"); assert.equal(ux.input.readOnly, true);
  assert.equal(ux.sendBtn.disabled, true); assert.match(ux.input.placeholder, /Click here to keep talking/);
  assert.match(ux.viewBanner.textContent, /older chat/);
  assert.ok(ux.viewBanner.children.find((c) => c.getAttribute("data-rick-chat-back")), "a Back button");
  ux.clickChatInList("cc_thr_now"); assert.equal(ux.reloaded, true);
});

test("a click in the box asks the server to continue that chat, then loads it ready to type", async () => {
  const { ux } = page(); const posts = [];
  ux.clickChatInList("cc_thr_old"); await settle();
  ux.setFetch(async (url, o) => { posts.push([url, o.method, JSON.parse(o.body)]); return { ok: true, json: async () => ({ ok: true, threadId: "cc_thr_old" }) }; });
  ux.clickMessageBox(); ux.clickMessageBox(); await settle();
  assert.deepEqual(posts, [["/api/chat/threads/cc_thr_old/continue", "POST", { csrf: "csrf_test", expectedThreadId: "cc_thr_now" }]]);
  assert.equal(ux.reloaded, true); assert.equal(ux.storage.getItem("rick.cc.chatFocusAfterContinue.v1"), "1");
});

test("when the server says no, the page says why in plain words and can be tried again", async () => {
  const { ux } = page(); let n = 0;
  ux.clickChatInList("cc_thr_old"); await settle();
  ux.setFetch(async () => { n += 1; return { ok: false, json: async () => ({ ok: false, errorCode: "CHAT_CONTINUE_BUSY" }) }; });
  ux.clickMessageBox(); await settle();
  assert.match(ux.composerStatus.textContent, /still being answered/); assert.equal(ux.reloaded, false);
  ux.clickMessageBox(); await settle(); assert.equal(n, 2);
});

test("a chat opens at its newest message: the page scrolls on a phone, the conversation box on a computer", async () => {
  for (const phone of [true, false]) {
    const { ux } = page(); const thread = ux.root.document.getElementById("chat-thread"); const moved = [];
    ux.root.getComputedStyle = () => ({ position: phone ? "fixed" : "static" });
    ux.root.innerHeight = 800; ux.root.scrollBy = (_x, y) => moved.push(y);
    thread.offsetParent = {}; thread.scrollTop = 0; thread.scrollHeight = 5000;
    thread.getBoundingClientRect = () => ({ bottom: 5000 }); ux.form.getBoundingClientRect = () => ({ top: 600, bottom: 740 });
    ux.clickChatInList("cc_thr_old"); await settle();
    assert.deepEqual(moved, phone ? [4400] : []); assert.equal(thread.scrollTop, phone ? 0 : 5000);
  }
});
