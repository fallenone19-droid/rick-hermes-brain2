export function acronym(text: string): string {
  if (!text) return '';
  // Split on spaces or hyphens, filter out empty parts
  const parts = text.split(/[ -]+/).filter(Boolean);
  const initials = parts.map(part => part[0].toUpperCase());
  return initials.join('');
}
