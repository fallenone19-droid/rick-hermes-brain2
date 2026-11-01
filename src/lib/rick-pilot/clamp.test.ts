import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { clamp } from './clamp';

test('clamp: value within range returns value', () => {
  assert.strictEqual(clamp(5, 0, 10), 5);
});

test('clamp: value below min returns min', () => {
  assert.strictEqual(clamp(-5, 0, 10), 0);
});

test('clamp: value above max returns max', () => {
  assert.strictEqual(clamp(50, 0, 10), 10);
});

test('clamp: min equals max returns that value', () => {
  assert.strictEqual(clamp(0, 0, 0), 0);
});

test('clamp: value equals min returns min', () => {
  assert.strictEqual(clamp(7, 7, 9), 7);
});

test('clamp: throws error when min > max', () => {
  assert.throws(() => clamp(5, 10, 0), /min/);
});
