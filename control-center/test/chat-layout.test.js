/**
 * The chat page as Michael approved it (screens-chat-upgrade/v3-2026-10-17/pc-chat-main.png): plain words, real times,
 * counts that match, a ... menu, full width. Real server for the page; the page scripts on a small fake page.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { chatClock, chatDayGroup } from "../lib/chat-clock.js";
import { lastInspectorGrade, renderChatStatusStrip, gradeClass } from "../lib/chat-status-strip.js";
import { withTestServer, httpRequest, login, extractCsrf, extractActiveThreadId } from "./helpers.js";

const NOW = new Date("2026-10-18T02:30:00Z"); // 10:30 PM on Oct 17 in New York

describe("message times", () => {
  it("today shows just the time, another day shows the date too, the hover text has the full date; never an ISO stamp", () => {
    assert.deepEqual(chatClock("2026-10-18T01:21:33.327Z", NOW), { text: "9:21 PM", full: "Oct 17, 2026, 9:21:33 PM" });
    assert.equal(chatClock("2026-10-16T13:05:00Z", NOW).text, "Oct 16, 9:05 AM");
    assert.deepEqual(chatClock("not a date", NOW), { text: "", full: "" });
    assert.deepEqual(chatClock("", NOW), { text: "", full: "" });
    assert.doesNotMatch(chatClock("2026-10-18T01:21:33.327Z", NOW).text, /T\d\d:|Z$|\d{4}-\d\d-\d\d/);
  });
  it("the page script uses the same rule", () => {
    const src = fs.readFileSync(new URL("../public/rick-chat-ux.js", import.meta.url), "utf8");
    const fn = /function chatClock\(iso\) \{[\s\S]*?\n  \}\n\n  function appendBubble/.exec(src)[0].replace(/\n\n  function appendBubble$/, "");
    const ctx = { Intl, Date, isNaN };
    vm.runInNewContext(`${fn}; result = chatClock(new Date().toISOString());`, ctx);
    assert.match(ctx.result.text, /^\d{1,2}:\d\d (AM|PM)$/, "now is shown as a time of day");
    vm.runInNewContext(`${fn}; result = chatClock('2020-03-05T15:04:00Z');`, ctx);
    assert.equal(ctx.result.text, "Mar 5, 10:04 AM");
    vm.runInNewContext(`${fn}; result = chatClock('x');`, ctx);
    assert.equal(ctx.result.text, "");
  });
});

describe("the chats list groups", () => {
  it("today, yesterday and earlier in Michael's time zone", () => {
    assert.equal(chatDayGroup("2026-10-18T01:00:00Z", NOW), "today");
    assert.equal(chatDayGroup("2026-10-17T01:00:00Z", NOW), "yesterday");
    assert.equal(chatDayGroup("2026-10-15T20:00:00Z", NOW), "earlier");
    assert.equal(chatDayGroup("", NOW), "earlier");
  });
});

describe("a sent message keeps a readable time when the server answers", () => {
  /** Runs the page script's own chatClock and stampSentMessage on a tiny element tree (the same code the page runs). */
  function run(iso) {
    const src = fs.readFileSync(new URL("../public/rick-chat-ux.js", import.meta.url), "utf8");
    const clock = /function chatClock\(iso\) \{[\s\S]*?\n  \}\n\n/.exec(src)[0];
    const stamp = /function stampSentMessage\(el, iso\) \{[\s\S]*?\n  \}\n\n/.exec(src)[0];
    const time = { attrs: {}, textContent: "9:00 PM", setAttribute(k, v) { this.attrs[k] = v; } };
    const note = { querySelector: (s) => (s === "time" ? time : null) };
    const el = { querySelector: (s) => (s === ".note" ? note : null) };
    const ctx = { Intl, Date, isNaN, el, iso, time };
    vm.runInNewContext(`${clock}${stamp}stampSentMessage(el, iso);`, ctx);
    return time;
  }
  it("the label and the time stay readable: no 'user · ISO' text, the hover has the full date", () => {
    const t = run("2026-10-18T01:21:33.327Z");
    assert.doesNotMatch(t.textContent, /user|T\d\d:|Z$|\d{4}-\d\d-\d\d/);
    assert.match(t.textContent, /^(\d{1,2}:\d\d (AM|PM)|[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d\d (AM|PM))$/);
    assert.equal(t.attrs.datetime, "2026-10-18T01:21:33.327Z");
    assert.match(t.attrs.title, /^Oct 17, 2026, 9:21:33 PM$/);
  });
  it("the page script no longer writes a 'user ·' stamp anywhere", () => {
    const src = fs.readFileSync(new URL("../public/rick-chat-ux.js", import.meta.url), "utf8");
    assert.doesNotMatch(src, /"user · "|"assistant · "|'user · '/);
  });
  it("without a time element or a time, nothing is changed and nothing throws", () => {
    const src = fs.readFileSync(new URL("../public/rick-chat-ux.js", import.meta.url), "utf8");
    const clock = /function chatClock\(iso\) \{[\s\S]*?\n  \}\n\n/.exec(src)[0];
    const stamp = /function stampSentMessage\(el, iso\) \{[\s\S]*?\n  \}\n\n/.exec(src)[0];
    vm.runInNewContext(`${clock}${stamp}stampSentMessage(null, "2026-10-18T01:21:33Z"); stampSentMessage({ querySelector: () => null }, "x"); stampSentMessage({ querySelector: () => ({ querySelector: () => null }) }, "2026-10-18T01:21:33Z");`, { Intl, Date, isNaN });
  });
});

describe("the status strip", () => {
  it("grades are coloured as in the mockup and the strip shows only what exists", () => {
    assert.equal(gradeClass("A"), "g-b");
    assert.equal(gradeClass("B"), "g-b");
    assert.equal(gradeClass("C"), "g-c");
    assert.equal(gradeClass("D"), "g-f");
    assert.equal(gradeClass("F"), "g-f");
    const html = renderChatStatusStrip({ working: true, task: "michael-skills-etsy", spend: { usd: 27.4, cap: 45 }, grade: "C", level: 1 });
    assert.match(html, /● Working/);
    assert.match(html, /Worker: skills-etsy/);
    assert.match(html, /\$27<\/b> \/ \$45 <small>\(estimate\)/);
    assert.match(html, /gr g-c">C</);
    assert.match(html, /Trust ladder: Level 1/);
    const bare = renderChatStatusStrip({ working: false, task: "", spend: null, grade: null, level: null });
    assert.match(bare, /● Idle/);
    assert.doesNotMatch(bare, /spend|Inspector|Trust/);
    assert.equal(lastInspectorGrade({ HERMES_HOME: "/nonexistent-hermes" }), null);
  });
});

describe("the real chat page", () => {
  it("is plain: no developer labels, no ISO times, counts match the list, a ... menu on finished chats, full width; Details are in Settings", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const get = (u) => httpRequest(base, "GET", u, { headers: { cookie } });
      const page = await get("/chat");
      const csrf = extractCsrf(page.body);
      const first = extractActiveThreadId(page.body);
      const post = (u, body) => httpRequest(base, "POST", u, { headers: { cookie, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ csrf, ...body }) });
      // a message in the first chat, then New Chat finishes it, then a message in the second
      await post("/api/chat", { expectedThreadId: first, clientRequestId: `creq_lay_${Date.now().toString(36)}a`, message: "what needs approval" });
      const made = await post("/api/chat/new", { expectedThreadId: first });
      assert.equal(made.status, 200);
      const second = made.json.threadId;
      await post("/api/chat", { expectedThreadId: second, clientRequestId: `creq_lay_${Date.now().toString(36)}b`, message: "what needs approval" });

      const chat = (await get("/chat")).body;
      for (const dev of [/LEGACY_SHARED_UNSCOPED/, /NS Off/i, /PARKED_HUMAN/, /authority from chat/i, /USER conversations only/, /OPS diagnostics/, /isolation/i, /RICK CONNECTION UNAVAILABLE/, /ARCHIVED · read-only/, /New Chat never deletes history/]) {
        assert.doesNotMatch(chat, dev, String(dev));
      }
      assert.doesNotMatch(chat.replace(/datetime="[^"]*"/g, ""), />\s*(user|assistant) · /, "no 'user · timestamp' notes");
      assert.doesNotMatch(chat.replace(/datetime="[^"]*"/g, "").replace(/title="[^"]*"/g, ""), /\d{4}-\d\d-\d\dT\d\d:\d\d/, "no raw ISO times shown");
      assert.match(chat, /<time datetime="[^"]+" title="[^"]+">\d{1,2}:\d\d (AM|PM)<\/time>/);
      assert.match(chat, /<span class="who">You<\/span>/);
      assert.doesNotMatch(chat.split('class="chat-session-snippet">').slice(1).map((x) => x.split("</div>")[0]).join("|"), /\*\*|`/, "previews have no markdown marks");
      assert.match(chat, /<button type="button" class="primary chat-new-in-list" data-rick-chat-new="1">/);
      assert.match(chat, /<li class="chat-session-group">Today<\/li>/);
      assert.match(chat, /<span class="who">Rick<\/span>/);

      // counts match what is listed
      const listed = (chat.match(/data-rick-chat-open-thread="1"/g) || []).length;
      const count = Number(/Chats <span class="chat-view-count">(\d+)<\/span>/.exec(chat)?.[1]);
      assert.ok(listed >= 2);
      assert.equal(count, listed, "Chats (n) is the number of chats listed");
      assert.match(chat, /Archived <span class="chat-view-count">0<\/span>/);

      // the finished chat has a ... menu with Archive and Delete; the open chat has none
      const rows = chat.split('<li class="chat-session-item').slice(1);
      const open = rows.find((r) => /chat-session-active/.test(r) || r.startsWith(" chat-session-active"));
      const finished = rows.find((r) => /data-writable="0"/.test(r));
      assert.ok(finished, "a finished chat is listed");
      assert.match(finished, /<details class="chat-menu">[\s\S]*data-thread-action="archive"[\s\S]*data-thread-action="delete"/);
      assert.doesNotMatch(finished, /<button[^>]*class="[^"]*secondary chat-session-act/, "no cramped Archive/Delete buttons in the row");
      assert.ok(!/chat-menu/.test(open ?? ""), "the open chat has no menu");
      assert.match(chat, /<span class="chat-session-title" title="[^"]*">/);
      assert.match(chat, /<time class="chat-session-time" title="[^"]+">/);

      // full width, the status strip, the right panel
      assert.match(chat, /<main class="content inner inner-wide">/);
      assert.match(chat, /<div class="chat-status" id="chat-status"/);
      assert.match(chat, /<aside class="chat-side" id="chat-panel" aria-label="Rick status">/);
      const css = (await get("/inner.css")).body;
      assert.match(css, /\.inner\.inner-wide \{\s*max-width: none;/);
      // narrower rails since 2026-12-17 (b740b049: the conversation gets most of the screen); the preview pane widens the right column while open
      assert.match(css, /grid-template-columns: 240px minmax\(0, 1fr\) 280px;/);
      assert.match(css, /\.chat-flagship\.chat-preview-open \{ grid-template-columns: 200px minmax\(0, 1fr\) minmax\(380px, 1\.15fr\); \}/);

      // the technical facts moved to Settings > Details
      const settings = (await get("/settings")).body;
      assert.match(settings, /<h2 id="details">Details<\/h2>/);
      assert.match(settings, /Chat model/);
      assert.match(settings, /Chat connection[\s\S]*?UNAVAILABLE \(RICK CONNECTION UNAVAILABLE[^)]*OLLAMA_API_KEY/, "the technical reason the chat page points to is shown");
      assert.match(settings, /Conversation isolation/);
      assert.match(settings, /Conversation isolation/);
      assert.match(settings, /Chat can approve or spend/);
    });
  });
});

describe("the ... menu script", () => {
  it("opening the menu does not open the chat; clicking elsewhere closes it", () => {
    const listeners = {};
    const menus = [];
    const mk = (open) => {
      const d = { open, removeAttribute: () => (d.open = false), parentNode: null };
      menus.push(d);
      return d;
    };
    const a = mk(true);
    const b = mk(true);
    const doc = {
      getElementById: () => ({ value: "c" }),
      addEventListener: (t, fn) => (listeners[t] = [...(listeners[t] || []), fn]),
      querySelectorAll: () => menus.filter((m) => m.open),
    };
    vm.runInNewContext(fs.readFileSync(new URL("../public/rick-chat-sidebar.js", import.meta.url), "utf8"), { document: doc, window: {}, fetch: async () => ({}), encodeURIComponent, JSON });
    let stopped = 0;
    const summary = { parentNode: b };
    const clickOnSummary = { target: { closest: (sel) => (sel === ".chat-menu > summary" ? summary : null) }, stopPropagation: () => stopped++ };
    listeners.click.forEach((fn) => fn(clickOnSummary));
    assert.ok(stopped >= 1, "the click on the menu button is not passed on to the row");
    assert.equal(a.open, false, "another open menu closed");
    assert.equal(b.open, true, "this one stays open");
    const clickElsewhere = { target: { closest: () => null }, stopPropagation() {} };
    listeners.click.forEach((fn) => fn(clickElsewhere));
    assert.equal(b.open, false, "a click elsewhere closes it");
  });
});
