import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { difference } from './difference';

test('difference returns numbers from a not in b, unique and in order', () => {
  assert.deepEqual(difference([1, 2, 2, 3], [2]), [1, 3]);
  assert.deepEqual(difference([], [1]), []);
  assert.deepEqual(difference([1, 2], []), [1, 2]);
  assert.deepEqual(difference([4, 4, 4], [4]), []);
  assert.deepEqual(difference([3, 1, 3, 2], [1]), [3, 2]);
});
