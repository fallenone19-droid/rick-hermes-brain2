import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { flattenOnce } from './flatten-one';

test('flattenOnce flattens exactly one level of nesting', () => {
  // Case 1: simple nested array
  assert.deepEqual(flattenOnce([1, [2, 3], 4]), [1, 2, 3, 4]);

  // Case 2: nested arrays inside nested arrays
  assert.deepEqual(flattenOnce([[1, [2]], [3]]), [1, [2], 3]);

  // Case 3: empty array
  assert.deepEqual(flattenOnce([]), []);

  // Case 4: array of empty arrays
  assert.deepEqual(flattenOnce([[], []]), []);
});
