export function isPalindrome(text: string): boolean {
  // Normalize the text: keep only alphanumeric characters and convert to lowercase
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

  // An empty string is considered a palindrome
  if (cleaned.length === 0) {
    return true;
  }

  // Compare the cleaned string with its reverse
  const reversed = cleaned.split('').reverse().join('');
  return cleaned === reversed;
}
