import { SleepPeriod, SleepQuality } from './daily-record.model';

export const DEFAULT_SLEEP_QUALITY: SleepQuality = 'medium';

export interface SleepQualityOption {
  value: SleepQuality;
  label: string;
  code: string;
}

export const SLEEP_QUALITY_OPTIONS: SleepQualityOption[] = [
  { value: 'low', label: 'Alacsony', code: '0' },
  { value: 'medium', label: 'Közepes', code: '1' },
  { value: 'high', label: 'Magas', code: '2' },
];

export function normalizeSleepQuality(quality: SleepQuality | null | undefined): SleepQuality {
  return quality ?? DEFAULT_SLEEP_QUALITY;
}

export function sleepQualityLabel(quality: SleepQuality | null | undefined): string {
  const resolved = normalizeSleepQuality(quality);
  return SLEEP_QUALITY_OPTIONS.find((option) => option.value === resolved)?.label ?? 'Közepes';
}

export function sleepQualityCode(quality: SleepQuality | null | undefined): string {
  const resolved = normalizeSleepQuality(quality);
  return SLEEP_QUALITY_OPTIONS.find((option) => option.value === resolved)?.code ?? '1';
}

export function sleepQualityFromToken(token: string): SleepQuality | null {
  const normalized = normalizeToken(token);
  if (!normalized) {
    return null;
  }
  if (normalized === '0' || normalized === 'low' || normalized === 'alacsony') {
    return 'low';
  }
  if (normalized === '1' || normalized === 'medium' || normalized === 'kozepes') {
    return 'medium';
  }
  if (normalized === '2' || normalized === 'high' || normalized === 'magas') {
    return 'high';
  }
  return null;
}

export function sleepQualityForWake(sleep: SleepPeriod | null | undefined): SleepQuality | null {
  if (!sleep?.wakeUpTime) {
    return null;
  }
  return normalizeSleepQuality(sleep.quality);
}

function normalizeToken(token: string): string {
  return token
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
