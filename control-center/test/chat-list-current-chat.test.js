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

test("an older chat locks the box, says why, and the current chat or the Back button brings it back", async () => {
  for (const back of ["list", "button"]) {
    const { ux } = page();
    ux.clickChatInList("cc_thr_old"); await settle();
    assert.equal(ux.input.disabled, true); assert.match(ux.input.placeholder, /older chat/);
    assert.equal(ux.viewBanner.hidden, false); assert.match(ux.viewBanner.textContent, /older chat/);
    const btn = ux.viewBanner.children.find((c) => c.getAttribute("data-rick-chat-back"));
    assert.ok(btn, "a Back button"); assert.equal(ux.reloaded, false);
    if (back === "list") { ux.clickChatInList("cc_thr_now"); assert.equal(ux.reloaded, true); }
  }
});
