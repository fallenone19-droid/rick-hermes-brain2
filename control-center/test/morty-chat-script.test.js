/**
 * public/morty-chat.js itself, run as the browser runs it (the real file, a small stand-in page): the click on "Ask Morty".
 * The answer must be put on the page as text, the button must be off while waiting, and an error must be a sentence on the status line.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "morty-chat.js"), "utf8");

/** A page with the five elements the script uses. innerHTML is a trap: the script must never set it. */
function pageWith(fetchImpl) {
  const el = (extra = {}) => {
    const e = { textContent: "", hidden: false, disabled: false, value: "", listeners: {}, addEventListener(t, f) { this.listeners[t] = f; }, ...extra };
    Object.defineProperty(e, "innerHTML", { set() { throw new Error("the script set innerHTML"); }, get() { return ""; } });
    return e;
  };
  const els = {
    "morty-quick-ask-form": el(),
    "morty-quick-ask-input": el(),
    "morty-quick-ask-csrf": el({ value: "csrf_tok" }),
    "morty-quick-ask-send": el(),
    "morty-quick-ask-status": el(),
    "morty-quick-ask-reply": el({ hidden: true }),
  };
  const calls = [];
  const context = { document: { getElementById: (id) => els[id] || null }, fetch: (url, opts) => { calls.push({ url, opts }); return fetchImpl(url, opts); } };
  vm.runInNewContext(SCRIPT, context);
  const submit = () => els["morty-quick-ask-form"].listeners.submit({ preventDefault() {} });
  return { els, calls, submit };
}
const answer = (body) => Promise.resolve({ json: () => Promise.resolve(body) });
const settle = () => new Promise((r) => setTimeout(r, 10));

describe("the Ask Morty click (public/morty-chat.js)", () => {
  it("sends the question with the CSRF token, turns the button off while waiting, and shows the answer as text", async () => {
    let release;
    const page = pageWith(() => new Promise((r) => (release = () => r({ json: () => Promise.resolve({ ok: true, reply: "4 <b>not html</b>\nline two" }) }))));
    page.els["morty-quick-ask-input"].value = "  what is 2 + 2?  ";
    page.submit();
    assert.equal(page.els["morty-quick-ask-send"].disabled, true);
    assert.match(page.els["morty-quick-ask-status"].textContent, /Asking Morty/);
    page.submit(); // a second click while waiting sends nothing
    assert.equal(page.calls.length, 1);
    assert.equal(page.calls[0].url, "/api/morty-chat");
    assert.equal(page.calls[0].opts.method, "POST");
    assert.deepEqual(JSON.parse(page.calls[0].opts.body), { message: "what is 2 + 2?", csrf: "csrf_tok" });
    release();
    await settle();
    assert.equal(page.els["morty-quick-ask-reply"].textContent, "4 <b>not html</b>\nline two"); // textContent: the tags are shown, not run
    assert.equal(page.els["morty-quick-ask-reply"].hidden, false);
    assert.equal(page.els["morty-quick-ask-status"].textContent, "Morty answered:");
    assert.equal(page.els["morty-quick-ask-send"].disabled, false);
  });

  it("shows the error sentence, keeps the answer box hidden, and turns the button back on", async () => {
    const page = pageWith(() => answer({ ok: false, error: "Morty is not running (his token file is not there). Start him, then ask again." }));
    page.els["morty-quick-ask-input"].value = "are you there?";
    page.submit();
    await settle();
    assert.match(page.els["morty-quick-ask-status"].textContent, /Morty is not running/);
    assert.equal(page.els["morty-quick-ask-reply"].hidden, true);
    assert.equal(page.els["morty-quick-ask-send"].disabled, false);

    const offline = pageWith(() => Promise.reject(new Error("network")));
    offline.els["morty-quick-ask-input"].value = "hello";
    offline.submit();
    await settle();
    assert.match(offline.els["morty-quick-ask-status"].textContent, /Could not reach the command center/);
    assert.equal(offline.els["morty-quick-ask-send"].disabled, false);
  });

  it("sends nothing for an empty question", () => {
    const page = pageWith(() => answer({ ok: true, reply: "x" }));
    page.els["morty-quick-ask-input"].value = "   ";
    page.submit();
    assert.equal(page.calls.length, 0);
  });
});
