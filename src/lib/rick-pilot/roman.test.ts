import { strict as assert } from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toRoman } from './roman';

describe('toRoman', () => {
  it('converts 1 to I', () => {
    assert.equal(toRoman(1), 'I');
  });

  it('converts 4 to IV', () => {
    assert.equal(toRoman(4), 'IV');
  });

  it('converts 9 to IX', () => {
    assert.equal(toRoman(9), 'IX');
  });

  it('converts 14 to XIV', () => {
    assert.equal(toRoman(14), 'XIV');
  });

  it('converts 1994 to MCMXCIV', () => {
    assert.equal(toRoman(1994), 'MCMXCIV');
  });

  it('converts 3999 to MMMCMXCIX', () => {
    assert.equal(toRoman(3999), 'MMMCMXCIX');
  });

  it('throws RangeError for 0', () => {
    assert.throws(() => toRoman(0), RangeError);
  });

  it('throws RangeError for 4000', () => {
    assert.throws(() => toRoman(4000), RangeError);
  });

  it('throws RangeError for non-integer', () => {
    assert.throws(() => toRoman(1.5), RangeError);
  });
});
