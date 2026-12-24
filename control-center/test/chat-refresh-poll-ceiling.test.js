/**
 * 2026-12-24: the chat page gave up on long Rick jobs after 15 minutes of
 * wall time even while the server kept saying RUNNING (twice bit Michael:
 * Scout eyes 12-23, Forge 12-24). The ceiling now counts time since the
 * server LAST ANSWERED about the request, and a Refresh button rechecks the
 * same request id without a POST.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const UX = fs.readFileSync(new URL("../public/rick-chat-ux.js", import.meta.url), "utf8");
const PAGES = fs.readFileSync(new URL("../lib/stage-a-pages.js", import.meta.url), "utf8");

test("poll ceiling measures time since the last verified server answer, not wall time", () => {
  assert.equal((UX.match(/Date\.now\(\) - lastGoodStatusAt > POLL_MAX_MS/g) || []).length, 2,
    "active + detached poll loops both use lastGoodStatusAt");
  assert.equal((UX.match(/Date\.now\(\) - started > POLL_MAX_MS/g) || []).length, 0,
    "no wall-clock ceiling remains");
  assert.equal((UX.match(/lastGoodStatusAt = Date\.now\(\);/g) || []).length, 2,
    "both loops stamp lastGoodStatusAt after a verified status payload");
  // Stamp happens only after identity verification, never on a transport error.
  const active = UX.slice(UX.indexOf("function pollUntilTerminal("), UX.indexOf("function pollDetachedUntilSettled("));
  const stampAt = active.indexOf("lastGoodStatusAt = Date.now();");
  assert.ok(stampAt > active.indexOf("verifyStatusObservationIdentity("), "stamp after identity check");
  assert.ok(stampAt > active.indexOf("if (!v.ok) {"), "stamp after the !v.ok early return");
});

test("UNKNOWN ceiling bubble carries a Refresh action and never auto-retries", () => {
  assert.match(UX, /attachRefreshAction\(ceilingBubble\)/);
  assert.match(UX, /Rick will not automatically repeat this action/);
  assert.doesNotMatch(UX.slice(UX.indexOf("function attachRefreshAction")), /method: "POST"[\s\S]{0,400}attachRefreshAction/);
});

test("Refresh button exists in the composer and rechecks the same request id (GET only)", () => {
  assert.match(PAGES, /id="chat-refresh-btn"[^>]*data-rick-chat-refresh="1"/);
  assert.match(UX, /getElementById\("chat-refresh-btn"\)/);
  const recheck = UX.slice(UX.indexOf("function recheckActiveRequest("), UX.indexOf("function refreshChat("));
  assert.match(recheck, /method: "GET"/);
  assert.doesNotMatch(recheck, /method: "POST"/);
  assert.doesNotMatch(recheck, /mintClientRequestId\(/, "never mints a new request id");
  assert.match(recheck, /pollUntilTerminal\(key, null, csrf\)/, "resumes polling when still running");
  assert.match(recheck, /renderTerminalFromData\(/, "renders the reply when terminal");
  // On-load recheck path reuses the same function (one implementation).
  assert.match(UX, /resume\.action === "recheck_status"\) \{[\s\S]{0,200}recheckActiveRequest\(key, csrf\)/);
});
