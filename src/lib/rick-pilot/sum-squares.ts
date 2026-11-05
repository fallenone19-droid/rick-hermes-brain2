export function sumOfSquares(values: number[]): number {
  return values.reduce((sum, v) => sum + v * v, 0);
}
