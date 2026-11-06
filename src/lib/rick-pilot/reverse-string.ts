export function reverseString(text: string): string {
  // Reverse the string by splitting into characters, reversing, and joining back
  return text.split('').reverse().join('');
}
