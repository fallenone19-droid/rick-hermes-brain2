// src/lib/rick-pilot/balanced.test.ts
import { test } from 'node:test';
import { strict as assert } from 'node:assert/strict';
import { isBalanced } from './balanced.js';

test('isBalanced - empty string', () => {
  assert.equal(isBalanced(''), true);
});

test('isBalanced - simple balanced pairs', () => {
  assert.equal(isBalanced('()'), true);
  assert.equal(isBalanced('[]'), true);
  assert.equal(isBalanced('{}'), true);
});

test('isBalanced - nested balanced', () => {
  assert.equal(isBalanced('([{}])'), true);
});

test('isBalanced - mismatched closing', () => {
  assert.equal(isBalanced('(]'), false);
  assert.equal(isBalanced('([)]'), false);
  assert.equal(isBalanced('([}])'), false);
});

test('isBalanced - unmatched opening', () => {
  assert.equal(isBalanced('(('), false);
  assert.equal(isBalanced('[[{'), false);
});

test('isBalanced - unmatched closing', () => {
  assert.equal(isBalanced(')('), false);
  assert.equal(isBalanced(']'), false);
});

test('isBalanced - ignore non-bracket characters', () => {
  assert.equal(isBalanced('a(b)c'), true);
  assert.equal(isBalanced('a(b]c'), false);
  assert.equal(isBalanced('a{b(c)d}e'), true);
});
