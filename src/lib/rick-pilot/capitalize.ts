export function capitalize(text: string): string {
  if (text.length === 0) return "";
  const first = text[0].toUpperCase();
  const rest = text.slice(1);
  return first + rest;
}
