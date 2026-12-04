import type { BloodGlucoseMeasurement, DailyRecord } from '../../models/daily-record.model';

export interface ComparisonDay {
  date: string;
  color: string;
  measurements: BloodGlucoseMeasurement[];
}

export function timeInHours(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours + minutes / 60;
}

function comparisonColor(index: number): string {
  const hue = (index * 137.508) % 360;
  const saturation = 0.75;
  const lightness = 0.35;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const secondary = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
  const offset = lightness - chroma / 2;
  const channels = hue < 60 ? [chroma, secondary, 0]
    : hue < 120 ? [secondary, chroma, 0]
    : hue < 180 ? [0, chroma, secondary]
    : hue < 240 ? [0, secondary, chroma]
    : hue < 300 ? [secondary, 0, chroma]
    : [chroma, 0, secondary];
  return `#${channels.map((channel) => Math.round((channel + offset) * 255).toString(16).padStart(2, '0')).join('')}`;
}

export function comparisonDays(records: DailyRecord[]): ComparisonDay[] {
  const byDate = new Map<string, BloodGlucoseMeasurement[]>();
  for (const record of records) {
    if (!record.bloodGlucoseMeasurements.length) continue;
    const measurements = byDate.get(record.date) ?? [];
    measurements.push(...record.bloodGlucoseMeasurements);
    byDate.set(record.date, measurements);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, measurements], index) => ({
      date,
      color: comparisonColor(index),
      measurements: measurements.sort((a, b) => timeInHours(a.time) - timeInHours(b.time)),
    }));
}
