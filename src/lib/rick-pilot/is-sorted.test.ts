import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { isSorted } from './is-sorted';

test('isSorted: empty array is sorted', () => {
  assert.strictEqual(isSorted([]), true);
});

test('isSorted: single element array is sorted', () => {
  assert.strictEqual(isSorted([1]), true);
});

test('isSorted: non-decreasing order returns true', () => {
  assert.strictEqual(isSorted([1, 2, 2, 3]), true);
});

test('isSorted: decreasing order returns false', () => {
  assert.strictEqual(isSorted([3, 1]), false);
});
