/** A local time in H:mm or HH:mm format. */
export type LocalTime = string;
export type DiaryEntryType = 1 | 2;
export const DEFAULT_DIARY_ENTRY_TYPE: DiaryEntryType = 1;
export const ACTIVITY_DIARY_ENTRY_TYPE: DiaryEntryType = 2;

export interface BloodGlucoseMeasurement {
  time: LocalTime;
  meal: string;
  mealRelation: string;
  glucoseLevel: number;
}

export interface InsulinAdministration {
  time: LocalTime;
}

export interface DiaryEntry {
  time: LocalTime;
  description: string;
  type?: DiaryEntryType;
}

export interface Medicine {
  time: LocalTime;
  description: string;
}

export type SleepQuality = 'low' | 'medium' | 'high';

export interface SleepPeriod {
  wakeUpTime?: LocalTime | null;
  bedTime?: LocalTime | null;
  quality?: SleepQuality | null;
}

export interface DailyRecord {
  /** Calendar date in YYYY-MM-DD format. */
  date: string;
  needleReplaced: boolean;
  insulinReplaced: boolean;
  bloodGlucoseMeasurements: BloodGlucoseMeasurement[];
  insulinAdministrations: InsulinAdministration[];
  diaryEntries: DiaryEntry[];
  medicines: Medicine[];
  sleep?: SleepPeriod | null;
}

export interface MeasurementSelection {
  record: DailyRecord;
  measurement: BloodGlucoseMeasurement;
  index: number;
}

export interface MeasurementChange {
  selection: MeasurementSelection;
  measurement: BloodGlucoseMeasurement | null;
}

export interface InsulinSelection {
  record: DailyRecord;
  administration: InsulinAdministration;
  index: number;
}

export interface DiaryEntrySelection {
  record: DailyRecord;
  diaryEntry: DiaryEntry;
  index: number;
}

export interface DiaryEntryChange {
  selection: DiaryEntrySelection;
  diaryEntry: DiaryEntry | null;
}

export interface MedicineSelection {
  record: DailyRecord;
  medicine: Medicine;
  index: number;
}

export interface MedicineChange {
  selection: MedicineSelection;
  medicine: Medicine | null;
}

export type SleepKind = 'wakeUpTime' | 'bedTime';

export interface SleepSelection {
  record: DailyRecord;
  kind: SleepKind;
  time: LocalTime;
}

export interface SleepChange {
  selection: SleepSelection;
  sleep: { kind: SleepKind; time: LocalTime; quality?: SleepQuality } | null;
}

export interface NeedleReplacementChange {
  record: DailyRecord;
  needleReplaced: boolean;
  insulinReplaced: boolean;
}
