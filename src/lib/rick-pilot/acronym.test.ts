import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { acronym } from './acronym.js';

test('acronym: basic cases', () => {
  assert.equal(acronym('Portable Network Graphics'), 'PNG');
  assert.equal(acronym('as-soon-as-possible'), 'ASAP');
  assert.equal(acronym(''), '');
  assert.equal(acronym(' hello world '), 'HW');
  assert.equal(acronym('one'), 'O');
  assert.equal(acronym('Rest in-peace'), 'RIP');
});
