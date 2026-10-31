// src/lib/rick-pilot/balanced.ts
/**
 * Checks whether all opening brackets in the input string are properly closed
 * with the matching closing bracket in the correct order.
 *
 * Only the characters '(', ')', '[', ']', '{', '}' are considered.
 * All other characters are ignored.
 *
 * @param text The string to check.
 * @returns true if the brackets are balanced, false otherwise.
 */
export function isBalanced(text: string): boolean {
  const stack: string[] = [];
  const pairs: Record<string, string> = {
    ')': '(',
    ']': '[',
    '}': '{',
  };

  for (const char of text) {
    if (char === '(' || char === '[' || char === '{') {
      stack.push(char);
    } else if (char === ')' || char === ']' || char === '}') {
      if (stack.length === 0) return false;
      const last = stack.pop();
      if (last !== pairs[char]) return false;
    }
    // ignore all other characters
  }

  return stack.length === 0;
}
