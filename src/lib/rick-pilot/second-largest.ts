export function secondLargest(values: number[]): number | null {
  // Use a Set to keep distinct values
  const distinct = Array.from(new Set(values));
  if (distinct.length < 2) {
    return null;
  }
  // Sort descending and return the second element
  distinct.sort((a, b) => b - a);
  return distinct[1];
}
