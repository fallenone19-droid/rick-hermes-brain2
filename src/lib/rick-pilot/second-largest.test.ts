import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { secondLargest } from './second-largest';

test('secondLargest returns the second largest distinct value', () => {
  assert.strictEqual(secondLargest([1, 2, 3]), 2);
  assert.strictEqual(secondLargest([3, 3, 2]), 2);
  assert.strictEqual(secondLargest([5, 5]), null);
  assert.strictEqual(secondLargest([7]), null);
});
