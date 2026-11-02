import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { isPalindrome } from './palindrome';

test('isPalindrome - empty string', () => {
  assert.equal(isPalindrome(''), true);
});

test('isPalindrome - simple palindrome', () => {
  assert.equal(isPalindrome('A man, a plan, a canal: Panama'), true);
});

test('isPalindrome - simple non-palindrome', () => {
  assert.equal(isPalindrome('hello'), false);
});

test('isPalindrome - another palindrome with punctuation', () => {
  assert.equal(isPalindrome("No 'x' in Nixon"), true);
});

test('isPalindrome - short non-palindrome', () => {
  assert.equal(isPalindrome('ab'), false);
});
