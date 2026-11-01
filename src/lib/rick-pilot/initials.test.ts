import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { initials } from './initials.js';

test('initials: empty string returns empty', () => {
  assert.equal(initials(''), '');
});

test('initials: single word', () => {
  assert.equal(initials('single'), 'S');
});

test('initials: two words', () => {
  assert.equal(initials('ada lovelace'), 'AL');
});

test('initials: multiple words', () => {
  assert.equal(initials('Grace Brewster Murray Hopper'), 'GBMH');
});
