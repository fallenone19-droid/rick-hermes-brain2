import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import { capitalize } from "./capitalize";

test("capitalize: empty string returns empty string", () => {
  assert.strictEqual(capitalize(""), "");
});

test("capitalize: single character string", () => {
  assert.strictEqual(capitalize("a"), "A");
  assert.strictEqual(capitalize("Z"), "Z");
});

test("capitalize: first character uppercased, rest unchanged", () => {
  assert.strictEqual(capitalize("hello"), "Hello");
  assert.strictEqual(capitalize("hELLO"), "HELLO");
  assert.strictEqual(capitalize("Hello"), "Hello");
  assert.strictEqual(capitalize("h"), "H");
});
