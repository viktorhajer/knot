import { BloodGlucoseMeasurement } from './daily-record.model';

export const MEASUREMENT_COLUMNS = [
  { title: 'Éhgyomri', meal: 'r', relation: 'AC' },
  { title: 'Reggeli után', meal: 'r', relation: 'PC' },
  { title: 'Ebéd előtt', meal: 'e', relation: 'AC' },
  { title: 'Ebéd után', meal: 'e', relation: 'PC' },
  { title: 'Vacsora előtt', meal: 'v', relation: 'AC' },
  { title: 'Vacsora után', meal: 'v', relation: 'PC' },
  { title: 'Lefekvés előtt', meal: 'l', relation: null },
] as const;

export function measurementColumnIndex(measurement: BloodGlucoseMeasurement): number {
  if (!['', 'AC', 'PC'].includes(measurement.mealRelation)) {
    return -1;
  }
  return MEASUREMENT_COLUMNS.findIndex((column) =>
    column.meal === measurement.meal &&
    (column.relation === null || column.relation === measurement.mealRelation),
  );
}
