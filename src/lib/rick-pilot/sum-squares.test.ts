import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { sumOfSquares } from './sum-squares';

test('sumOfSquares returns 0 for an empty array', () => {
  assert.strictEqual(sumOfSquares([]), 0);
});

test('sumOfSquares returns the sum of squares of the values', () => {
  assert.strictEqual(sumOfSquares([1, 2, 3]), 14);
});

test('sumOfSquares handles negative numbers correctly', () => {
  assert.strictEqual(sumOfSquares([-2]), 4);
});
