import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenView } from '../../src/client/dashboard.js';
import { remainingPercentOf } from '../../src/client/page-helpers.js';

test('missing quota cannot imply 100% remaining', () => {
  for (const value of [null, undefined, NaN, '0']) {
    assert.equal(remainingPercentOf({ creditUsagePercent: value }), null);
  }
  assert.equal(remainingPercentOf({ creditUsagePercent: 0 }), 100);
  assert.equal(remainingPercentOf({ creditUsagePercent: 150 }), 0);
});

test('the chart only sums reported days in range and never counts cached input twice', () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({ day: String(i) }));
  Object.assign(rows[1], { input: 80, output: 30 });
  Object.assign(rows[9], { input: 32, output: 6, cached: 20 });
  Object.assign(rows[12], { input: 17, output: 8, cached: 8 });
  const week = tokenView(rows, 7);
  assert.equal(week.days.length, 7);
  assert.equal(week.days.at(-1).input, undefined);
  assert.deepEqual(week.totals, { input: 49, cached: 28, output: 14 });
  assert.ok(week.ceiling >= 38);
  assert.deepEqual(tokenView(rows, 14).totals, { input: 129, cached: null, output: 44 });
  assert.equal(tokenView(null, 7).hasData, false);
});
