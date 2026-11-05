export function removeVowels(text: string): string {
  // Remove all occurrences of a, e, i, o, u in either case
  return text.replace(/[aeiouAEIOU]/g, '');
}
