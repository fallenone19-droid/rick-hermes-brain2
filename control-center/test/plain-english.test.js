import test from "node:test";
import assert from "node:assert/strict";
import { plainEnglishHtml, plainPageBody, plainWord, plainWorkerNote, TECHNICAL_PAGES } from "../lib/plain-english.js";

test("machine codes in page text become words; setting names, code, links and folded details are left alone", () => {
  const html =
    '<p>Status NOT_AUTHORIZED and WAITING_FOR_HUMAN</p><p>BOG_CLOSED = NO</p><code>BLOCKED_DEPENDENCY</code><a href="/x?s=NOT_AUTHORIZED">NOT_AUTHORIZED</a>' +
    "<details><summary>Technical details</summary>LAUNCH_FAILURE</details><p>Set INCOME_OPPORTUNITY_WEEKLY_ENABLED=1 and GOOGLE_CLIENT_ID</p>";
  const out = plainEnglishHtml(html);
  assert.match(out, /Status Not allowed yet and Waiting for you/);
  assert.match(out, /Business actions are locked: no/);
  assert.match(out, /<code>BLOCKED_DEPENDENCY<\/code>/);
  assert.match(out, /href="\/x\?s=NOT_AUTHORIZED">NOT_AUTHORIZED<\/a>/);
  assert.match(out, /<details><summary>Technical details<\/summary>LAUNCH_FAILURE<\/details>/);
  assert.match(out, /INCOME_OPPORTUNITY_WEEKLY_ENABLED=1 and GOOGLE_CLIENT_ID/);
});

test("unknown codes are made readable instead of shown raw", () => {
  assert.equal(plainWord("SOMETHING_NEW_HAPPENED"), "Something new happened");
  assert.equal(plainWord("UNSUPPORTED"), "Not supported");
});

test("a stored worker error becomes one sentence", () => {
  assert.equal(
    plainWorkerNote('{"error_type":"HTTP_400","error_message":"Model claude-4-sonnet-thinking is not available or invalid."}'),
    "The chosen AI model was not available.",
  );
  assert.match(plainWorkerNote('{"error_message":"You need to increase your hard limit. Background Agent requires at least $2 remaining"}'), /run out of spending allowance/);
  assert.equal(plainWorkerNote(""), "—");
});

test("technical pages open with a plain card and keep the raw page under a fold", () => {
  const out = plainPageBody("/runtime-sync", "<h1>Lab</h1><p>DISCORD_CURRENT=YES</p>", "Lab Equipment");
  assert.match(out, /<h1>Lab Equipment<\/h1>/);
  assert.match(out, /What is this page\?/);
  assert.match(out, /<details class="tech-details"><summary>Technical details<\/summary>.*DISCORD_CURRENT=YES/s);
  // The repair page keeps its buttons visible.
  assert.match(plainPageBody("/system/sync", "<form></form>", "Sync"), /<details class="tech-details" open>/);
  assert.ok(Object.keys(TECHNICAL_PAGES).length >= 5);
});

test("pages that are already plain, and the chat page, are returned untouched", () => {
  const raw = "<p>NOT_AUTHORIZED</p>";
  assert.equal(plainPageBody("/approvals", raw), raw);
  assert.equal(plainPageBody("/chat", raw), raw);
  assert.equal(plainPageBody("/multi-ai/agents/x", raw), raw);
});
