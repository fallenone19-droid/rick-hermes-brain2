/**
 * Counts the number of vowels (a, e, i, o, u) in the given text.
 * The count is case-insensitive and does not consider 'y' as a vowel.
 *
 * @param text - The string to count vowels in.
 * @returns The number of vowels found.
 */
export function countVowels(text: string): number {
  // Use a regular expression to match all vowels, case-insensitive.
  const matches = text.match(/[aeiou]/gi);
  return matches ? matches.length : 0;
}
