/**
 * Convert an integer from 1 to 3999 into a Roman numeral.
 *
 * @param n - The integer to convert.
 * @returns The Roman numeral representation.
 * @throws {RangeError} If n is not an integer in the range [1, 3999].
 */
export function toRoman(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 3999) {
    throw new RangeError('n must be an integer between 1 and 3999 inclusive');
  }

  const values = [
    1000, 900, 500, 400,
    100, 90, 50, 40,
    10, 9, 5, 4,
    1
  ];
  const numerals = [
    'M', 'CM', 'D', 'CD',
    'C', 'XC', 'L', 'XL',
    'X', 'IX', 'V', 'IV',
    'I'
  ];

  let result = '';
  let i = 0;
  while (n > 0) {
    while (n >= values[i]) {
      n -= values[i];
      result += numerals[i];
    }
    i++;
  }
  return result;
}
