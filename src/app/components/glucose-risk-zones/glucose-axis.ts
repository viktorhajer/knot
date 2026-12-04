export function glucoseAxisBounds(measurements: Iterable<{ glucoseLevel: number }>): { min: number; max: number } {
  let maximum = -Infinity;
  for (const measurement of measurements) {
    maximum = Math.max(maximum, measurement.glucoseLevel);
  }
  // Keep the scale valid if every measurement is at or below 1 mmol/L.
  return { min: 3, max: Math.max(3.1, maximum + 2) };
}
