const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseDate, toISO, addMonths, diffDays, maxISO, minISO } = require('../js/dates.js');

test('parseDate/toISO round-trip (UTC, no TZ drift)', () => {
  assert.equal(toISO(parseDate('2026-03-31')), '2026-03-31');
  assert.equal(toISO(parseDate('2029-07-11')), '2029-07-11');
});

test('addMonths subtracts with negative n (개통 N개월 전)', () => {
  // 개통 2031-12-30 기준 24개월 전 = 2029-12-30
  assert.equal(toISO(addMonths(parseDate('2031-12-30'), -24)), '2029-12-30');
  // 9개월 전
  assert.equal(toISO(addMonths(parseDate('2031-12-30'), -9)), '2031-03-30');
});

test('addMonths clamps end-of-month overflow', () => {
  // 2026-03-31 에서 -1개월 → 2월은 28일까지이므로 2026-02-28
  assert.equal(toISO(addMonths(parseDate('2026-03-31'), -1)), '2026-02-28');
});

test('diffDays(a,b) = a - b in whole days', () => {
  assert.equal(diffDays(parseDate('2026-01-10'), parseDate('2026-01-01')), 9);
  assert.equal(diffDays(parseDate('2026-01-01'), parseDate('2026-01-10')), -9);
  assert.equal(diffDays(parseDate('2026-03-31'), parseDate('2026-03-31')), 0);
});

test('maxISO / minISO over iso strings', () => {
  assert.equal(maxISO(['2023-02-04', '2031-12-30', '2029-07-11']), '2031-12-30');
  assert.equal(minISO(['2023-02-04', '2031-12-30', '2022-12-19']), '2022-12-19');
  assert.equal(maxISO([]), null);
});
