import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { timeInRange } from './time-in-range.ts';

test('counts both target boundaries and computes the measurement percentage', () => {
  assert.deepEqual(timeInRange([3, 3.9, 7.8, 8], 3.9, 7.8), { inRange: 2, total: 4, percentage: 50 });
  assert.deepEqual(timeInRange([0, 3, 4], 0, 4), { inRange: 3, total: 3, percentage: 100 });
  assert.deepEqual(timeInRange([0, 3], 4, 5), { inRange: 0, total: 2, percentage: 0 });
});

test('returns no result for an empty set of measurements', () => {
  assert.equal(timeInRange([], 3.9, 7.8), null);
});
