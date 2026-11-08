import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { formatPercent } from './percent';

test('formatPercent: basic cases', () => {
  assert.equal(formatPercent(1, 4), '25.0%');
  assert.equal(formatPercent(1, 3, 2), '33.33%');
  assert.equal(formatPercent(0, 5), '0.0%');
  assert.equal(formatPercent(5, 5, 0), '100%');
  assert.equal(formatPercent(2, 3), '66.7%');
});

test('formatPercent: throws on zero whole', () => {
  assert.throws(() => formatPercent(1, 0), /zero/);
});
