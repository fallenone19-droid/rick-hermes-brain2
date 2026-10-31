export function runLengthEncode(text: string): string {
  if (text.length === 0) return '';

  let result = '';
  let count = 1;
  for (let i = 1; i < text.length; i++) {
    if (text[i] === text[i - 1]) {
      count++;
    } else {
      result += count.toString() + text[i - 1];
      count = 1;
    }
  }
  // append the last run
  result += count.toString() + text[text.length - 1];
  return result;
}
