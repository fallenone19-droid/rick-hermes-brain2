import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { countVowels } from './count-vowels';

test('countVowels counts vowels correctly', () => {
  // Rule: counts a, e, i, o, u in either case, y is not a vowel.
  assert.equal(countVowels('hello'), 2);          // e, o
  assert.equal(countVowels(''), 0);               // empty string
  assert.equal(countVowels('AEIOU'), 5);          // all uppercase vowels
  assert.equal(countVowels('rhythm'), 0);         // no vowels
  assert.equal(countVowels('Why? Yes!'), 1);      // only 'e' is a vowel
});
