export function difference(a: number[], b: number[]): number[] {
  const bSet = new Set(b);
  const seen = new Set<number>();
  const result: number[] = [];
  for (const num of a) {
    if (!bSet.has(num) && !seen.has(num)) {
      seen.add(num);
      result.push(num);
    }
  }
  return result;
}
