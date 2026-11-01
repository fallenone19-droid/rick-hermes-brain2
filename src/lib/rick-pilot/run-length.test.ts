import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { runLengthEncode } from './run-length';

test('runLengthEncode handles empty string', () => {
  assert.strictEqual(runLengthEncode(''), '');
});

test('runLengthEncode handles single character', () => {
  assert.strictEqual(runLengthEncode('a'), '1a');
});

test('runLengthEncode handles multiple runs', () => {
  assert.strictEqual(runLengthEncode('aaabcc'), '3a1b2c');
});

test('runLengthEncode handles long run', () => {
  assert.strictEqual(runLengthEncode('zzzzzzzzzzzz'), '12z');
});

test('runLengthEncode handles alternating characters', () => {
  assert.strictEqual(runLengthEncode('abab'), '1a1b1a1b');
});
