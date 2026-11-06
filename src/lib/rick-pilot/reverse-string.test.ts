import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { reverseString } from './reverse-string';

test('reverseString: basic cases', () => {
  assert.equal(reverseString('abc'), 'cba');
  assert.equal(reverseString(''), '');
  assert.equal(reverseString('a'), 'a');
  assert.equal(reverseString('hello world'), 'dlrow olleh');
  assert.equal(reverseString('ab ba'), 'ab ba');
});
