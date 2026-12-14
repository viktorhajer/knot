import type { DailyRecord } from '../../models/daily-record.model';

export const ESTIMATED_HBA1C_TARGET_DAYS = 90;

export interface EstimatedHbA1cSummary {
  value: number | null;
  consideredDays: number | null;
  targetDays: number;
}

export function estimateHbA1cFromRecentRecords(
  records: DailyRecord[],
  targetDays = ESTIMATED_HBA1C_TARGET_DAYS,
): EstimatedHbA1cSummary {
  const datedRecords = records
    .map((record) => ({ record, date: parseIsoDate(record.date) }))
    .filter((entry): entry is { record: DailyRecord; date: Date } => entry.date !== null)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  if (!datedRecords.length) {
    return { value: null, consideredDays: null, targetDays };
  }

  const windowEnd = datedRecords[datedRecords.length - 1].date;
  const requestedWindowStart = addUtcDays(windowEnd, -(targetDays - 1));
  const earliestDate = datedRecords[0].date;
  const windowStart = earliestDate.getTime() > requestedWindowStart.getTime() ? earliestDate : requestedWindowStart;

  const levels = datedRecords
    .filter((entry) => entry.date.getTime() >= windowStart.getTime() && entry.date.getTime() <= windowEnd.getTime())
    .flatMap((entry) => entry.record.bloodGlucoseMeasurements)
    .map((measurement) => Number(measurement.glucoseLevel))
    .filter((level) => Number.isFinite(level));

  const consideredDays = Math.floor((windowEnd.getTime() - windowStart.getTime()) / 86_400_000) + 1;
  if (!levels.length) {
    return { value: null, consideredDays, targetDays };
  }

  const averageMmol = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  return {
    value: (averageMmol + 2.59) / 1.59,
    consideredDays,
    targetDays,
  };
}

function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    !Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) ||
    month < 1 || month > 12 || day < 1 || day > 31
  ) {
    return null;
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return parsed;
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}
