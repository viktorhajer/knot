/** A local time in H:mm or HH:mm format. */
export type LocalTime = string;

export interface BloodGlucoseMeasurement {
  time: LocalTime;
  meal: string;
  mealRelation: string;
  glucoseLevel: number;
}

export interface InsulinAdministration {
  time: LocalTime;
}

export interface Meal {
  time: LocalTime;
  carbohydrates?: number;
  description: string;
}

export interface Medicine {
  time: LocalTime;
  description: string;
}

export interface DailyRecord {
  /** Calendar date in YYYY-MM-DD format. */
  date: string;
  bloodGlucoseMeasurements: BloodGlucoseMeasurement[];
  insulinAdministrations: InsulinAdministration[];
  meals: Meal[];
  medicines: Medicine[];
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

export interface MealSelection {
  record: DailyRecord;
  meal: Meal;
  index: number;
}

export interface MealChange {
  selection: MealSelection;
  meal: Meal | null;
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
