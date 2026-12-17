import assert from "node:assert/strict";
import { test } from "node:test";
import { ALLOWED_PATH, isRequestAllowed, pinModel } from "./cloud-relay";

test("isRequestAllowed accepts only POST to the one chat/completions path", () => {
  assert.equal(isRequestAllowed("POST", ALLOWED_PATH), true);
});

test("isRequestAllowed refuses a different method on the right path", () => {
  assert.equal(isRequestAllowed("GET", ALLOWED_PATH), false);
});

test("isRequestAllowed refuses a different path (no way to reach /api/pull, /api/delete, etc.)", () => {
  assert.equal(isRequestAllowed("POST", "/api/pull"), false);
  assert.equal(isRequestAllowed("POST", "/v1/models"), false);
});

test("isRequestAllowed ignores a query string when matching the path", () => {
  assert.equal(isRequestAllowed("POST", `${ALLOWED_PATH}?x=1`), true);
});

test("isRequestAllowed refuses an empty/undefined method or url", () => {
  assert.equal(isRequestAllowed(undefined, undefined), false);
});

test("pinModel overwrites whatever model the box asked for", () => {
  const out = JSON.parse(pinModel(JSON.stringify({ model: "something-else", messages: [] }), "gpt-oss:120b"));
  assert.equal(out.model, "gpt-oss:120b");
});

test("pinModel preserves the rest of the body", () => {
  const out = JSON.parse(pinModel(JSON.stringify({ model: "x", messages: [{ role: "user", content: "hi" }], stream: true }), "gpt-oss:120b"));
  assert.deepEqual(out.messages, [{ role: "user", content: "hi" }]);
  assert.equal(out.stream, true);
});

test("pinModel throws on invalid JSON rather than forwarding it", () => {
  assert.throws(() => pinModel("not json", "gpt-oss:120b"));
});
