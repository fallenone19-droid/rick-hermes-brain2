import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { average } from './average';

test('average of multiple numbers', () => {
  assert.equal(average([1, 2, 3, 4]), 2.5);
});

test('average of a single number', () => {
  assert.equal(average([5]), 5);
});

test('average of an empty array returns null', () => {
  assert.equal(average([]), null);
});

test('average of two numbers', () => {
  assert.equal(average([2, 4]), 3);
});
