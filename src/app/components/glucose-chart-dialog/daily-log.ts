import { ACTIVITY_DIARY_ENTRY_TYPE } from '../../models/daily-record.model';
import type { BloodGlucoseMeasurement, DiaryEntry, InsulinAdministration, Medicine } from '../../models/daily-record.model';
import { MEASUREMENT_COLUMNS, measurementColumnIndex } from '../../models/measurement-columns';

export interface DailyLogEntry {
  time: string;
  description: string;
  color?: string;
}

export const GLUCOSE_ENTRY_COLOR = '#1b668f';
export const INSULIN_AND_MEDICINE_ENTRY_COLOR = '#0b8548';

interface BuildDailyLogEntriesOptions {
  diaryDescriptionPrefix?: string;
  activityDiaryColor?: string;
}

export function timeInMinutes(time: string): number {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function describeMeasurement(measurement: BloodGlucoseMeasurement, numberFormat: Intl.NumberFormat): string {
  const index = measurementColumnIndex(measurement);
  const category = index >= 0
    ? MEASUREMENT_COLUMNS[index].title
    : `Nem besorolható (meal: "${measurement.meal}", mealRelation: "${measurement.mealRelation}")`;
  return `${numberFormat.format(measurement.glucoseLevel)} mmol/L${category ? ` (${category})` : ''}`;
}

export function sortedMeasurements(measurements: BloodGlucoseMeasurement[]): BloodGlucoseMeasurement[] {
  return [...measurements].sort((a, b) => timeInMinutes(a.time) - timeInMinutes(b.time));
}

export function buildDailyLogEntries(
  measurements: BloodGlucoseMeasurement[],
  diaryEntries: DiaryEntry[],
  insulinAdministrations: InsulinAdministration[],
  medicines: Medicine[],
  numberFormat: Intl.NumberFormat,
  options?: BuildDailyLogEntriesOptions,
): DailyLogEntry[] {
  const diaryDescriptionPrefix = options?.diaryDescriptionPrefix ?? 'Naplóbejegyzés: ';
  return [
    ...sortedMeasurements(measurements).map((measurement) => ({
      time: measurement.time,
      description: `Vércukormérés: ${describeMeasurement(measurement, numberFormat)}`,
      color: GLUCOSE_ENTRY_COLOR,
    })),
    ...diaryEntries.map((entry) => ({
      time: entry.time,
      description: `${diaryDescriptionPrefix}${entry.description}`,
      color: entry.type === ACTIVITY_DIARY_ENTRY_TYPE ? options?.activityDiaryColor : undefined,
    })),
    ...insulinAdministrations.map((insulin) => ({
      time: insulin.time,
      description: 'Inzulin beadása',
      color: INSULIN_AND_MEDICINE_ENTRY_COLOR,
    })),
    ...medicines.map((medicine) => ({
      time: medicine.time,
      description: `Gyógyszer: ${medicine.description}`,
      color: INSULIN_AND_MEDICINE_ENTRY_COLOR,
    })),
  ].sort((a, b) => timeInMinutes(a.time) - timeInMinutes(b.time));
}
