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
      color: `hsl(${(index * 137.508) % 360} 75% 35%)`,
      measurements: measurements.sort((a, b) => timeInHours(a.time) - timeInHours(b.time)),
    }));
}
