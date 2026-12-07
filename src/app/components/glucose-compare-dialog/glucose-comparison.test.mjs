import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { comparisonDays, timeInHours } from './glucose-comparison.ts';
import { glucoseAxisBounds } from '../glucose-risk-zones/glucose-axis.ts';

const measurement = (time, glucoseLevel) => ({ time, glucoseLevel, meal: '', mealRelation: '' });
const record = (date, bloodGlucoseMeasurements) => ({
  date, bloodGlucoseMeasurements, insulinAdministrations: [], diaryEntries: [], medicines: [],
});

test('combines duplicate dates and sorts measurements numerically by time', () => {
  const records = [
    record('2026-03-02', [measurement('9:30', 5), measurement('23:59', 9)]),
    record('2026-03-01', [measurement('12:00', 7)]),
    record('2026-03-02', [measurement('08:15', 6)]),
    record('2026-03-03', []),
  ];
  const days = comparisonDays(records);
  assert.deepEqual(days.map((day) => day.date), ['2026-03-01', '2026-03-02']);
  assert.deepEqual(days[1].measurements.map((item) => item.time), ['08:15', '9:30', '23:59']);
  assert.notEqual(days[0].color, days[1].color);
  assert.deepEqual(records[0].bloodGlucoseMeasurements.map((item) => item.time), ['9:30', '23:59']);
});

test('handles empty days and converts times precisely', () => {
  assert.deepEqual(comparisonDays([record('2026-03-01', [])]), []);
  assert.equal(timeInHours('00:00'), 0);
  assert.equal(timeInHours('9:30'), 9.5);
  assert.equal(timeInHours('23:59'), 23 + 59 / 60);
});

test('sets the upper axis bound two units above the highest measurement', () => {
  const days = comparisonDays([
    record('2026-03-01', [measurement('08:00', 12.4)]),
    record('2026-03-02', [measurement('10:00', 7), measurement('11:00', 15.6)]),
  ]);
  assert.deepEqual(glucoseAxisBounds(days.flatMap((day) => day.measurements)), { min: 3, max: 17.6 });
  assert.deepEqual(glucoseAxisBounds([measurement('08:00', 0.5)]), { min: 3, max: 3.1 });
});
