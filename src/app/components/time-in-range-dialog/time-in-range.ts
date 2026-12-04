export interface TimeInRangeResult {
  inRange: number;
  total: number;
  percentage: number;
}

export function timeInRange(levels: number[], lower: number, upper: number): TimeInRangeResult | null {
  if (!levels.length) return null;
  const inRange = levels.filter((level) => level >= lower && level <= upper).length;
  return { inRange, total: levels.length, percentage: inRange / levels.length * 100 };
}
