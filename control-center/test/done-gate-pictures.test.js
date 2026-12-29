/**
 * 2026-12-25: "show me a cat" → Morty answered with a made-up unsplash link (twice, copying his own earlier
 * answer). A picture whose link no tool of this message touched is never final: one nudge to check/attach it,
 * and the closing note says so if it is still there.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDoneGate, urlsIn } from "../lib/done-gate.js";

const env = { CHAT_DONE_INSPECTOR: "0", CHAT_CONCEPTS: "0" }; // the concepts rule has its own test file
const FAKE = "https://images.unsplash.com/photo-1514888286974-6c03e54b2874?ixlib=rb-4.0.3&auto=format&fit=crop&w=600&q=80";

test("a picture from a link no tool touched: one nudge, then the note says it was never checked", async () => {
  const g = createDoneGate({ env });
  const answer = `Here is a cat:\n\n![Cat](${FAKE})\n\nLovely tabby.`;
  const n1 = await g.nextStep("show me a picture of a cat", answer);
  assert.ok(n1, "nudged even though no code was written");
  assert.match(n1.label, /picture link not verified/);
  assert.match(n1.message, /curl -sIL/);
  assert.match(n1.message, /attach_file_to_chat/);
  assert.ok(n1.message.includes(FAKE));
  assert.equal(await g.nextStep("show me a picture of a cat", answer), null, "asked once only");
  assert.match(g.closingNote(answer), /DONE CHECK: NOT VERIFIED: the picture link in this answer was never checked/);
});

test("a link that went through a tool (curl, fetch_url, or came back from web_search) is fine; no note at all", async () => {
  const g = createDoneGate({ env });
  const real = "https://cdn2.thecatapi.com/images/dsn.jpg";
  g.note("run_shell", { command: `curl -sIL ${real}` }, "HTTP/2 200\ncontent-type: image/jpeg");
  const answer = `![A cute cat](${real})\n\nHere you go.`;
  assert.equal(await g.nextStep("show me a cat", answer), null);
  assert.equal(g.closingNote(answer), "");
  const g2 = createDoneGate({ env });
  g2.note("web_search", { query: "cat photo" }, `1. Cat — https://upload.wikimedia.org/wikipedia/commons/4/47/American_Cat.jpg\nSources: ok`);
  assert.equal(await g2.nextStep("cat", "![cat](https://upload.wikimedia.org/wikipedia/commons/4/47/American_Cat.jpg)"), null);
});

test("an attached chat file is not a picture link; a plain [text](url) link is not a picture; code work is still gated as before", async () => {
  const g = createDoneGate({ env });
  assert.equal(await g.nextStep("cat", "[[file:cf_272a6c255e2f8eb8988f3862|cat.jpg]] and see [docs](https://example.com/x)"), null);
  assert.equal(g.closingNote("[[file:cf_272a6c255e2f8eb8988f3862|cat.jpg]]"), "");
  assert.deepEqual(g.unverifiedPictures("no pictures here"), []);
});

test("code written AND an unchecked picture: the picture nudge comes first, the tests nudge after; both show in the note", async () => {
  const g = createDoneGate({ env });
  g.note("write_file", { path: "/tmp/gate-pic-proj/index.js" }, "ok");
  const answer = `![x](${FAKE})`;
  assert.match((await g.nextStep("build it", answer)).label, /picture/);
  assert.match((await g.nextStep("build it", answer)).label, /tests missing/);
  const note = g.closingNote(answer);
  assert.match(note, /picture link never checked by a tool/);
  assert.match(note, /run_tests not done for/);
});

test("urlsIn finds URLs in JSON args and prose and trims trailing punctuation", () => {
  assert.deepEqual(urlsIn('{"command":"curl -o /tmp/c.jpg \\"https://a.b/c.jpg?x=1\\""} see https://d.e/f, done.'), ["https://a.b/c.jpg?x=1", "https://d.e/f"]);
});
