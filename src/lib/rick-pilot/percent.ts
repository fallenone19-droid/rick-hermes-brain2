export function formatPercent(part: number, whole: number, digits: number = 1): string {
  if (whole === 0) {
    throw new Error('whole cannot be zero');
  }
  const ratio = part / whole;
  const factor = Math.pow(10, digits);
  const rounded = Math.round(ratio * 100 * factor) / factor;
  const formatted = rounded.toFixed(digits);
  return `${formatted}%`;
}
