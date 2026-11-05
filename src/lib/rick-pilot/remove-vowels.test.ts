import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { removeVowels } from './remove-vowels';

test('removeVowels removes all vowels (case-insensitive)', () => {
  assert.strictEqual(removeVowels('Hello World'), 'Hll Wrld');
  assert.strictEqual(removeVowels(''), '');
  assert.strictEqual(removeVowels('AEIOU'), '');
  assert.strictEqual(removeVowels('abcdefghijklmnopqrstuvwxyz'), 'bcdfghjklmnpqrstvwxyz');
  assert.strictEqual(removeVowels('ABCDEFGHIJKLMNOPQRSTUVWXYZ'), 'BCDFGHJKLMNPQRSTVWXYZ');
  assert.strictEqual(removeVowels('aAeEiIoOuU'), '');
  assert.strictEqual(removeVowels('The quick brown fox jumps over the lazy dog'), 'Th qck brwn fx jmps vr th lzy dg');
});
