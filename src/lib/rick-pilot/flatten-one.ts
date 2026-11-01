export function flattenOnce(items: unknown[]): unknown[] {
  const result: unknown[] = [];
  for (const item of items) {
    if (Array.isArray(item)) {
      result.push(...item);
    } else {
      result.push(item);
    }
  }
  return result;
}
