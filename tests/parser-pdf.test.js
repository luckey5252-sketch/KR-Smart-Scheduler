const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parsePdfText } = require('../js/parser-pdf.js');

const DISC = { '110': '설계총괄', '111': '노반설계', '114': '궤도' };

test('parses a normal P6 row into an Activity', () => {
  const text = '314111F100180 노반설계_기본_1공구(T/K)_기본설계 22-12-19 23-07-17 211 211 4,609,910,000';
  const { activities } = parsePdfText(text, { dataDate: '2026-03-31', disciplines: DISC });
  assert.equal(activities.length, 1);
  const a = activities[0];
  assert.equal(a.id, '314111F100180');
  assert.equal(a.name, '노반설계_기본_1공구(T/K)_기본설계');
  assert.equal(a.start, '2022-12-19');
  assert.equal(a.finish, '2023-07-17');
  assert.equal(a.origDur, 211);
  assert.equal(a.remDur, 211);
  assert.equal(a.discipline, '111');
  assert.equal(a.disciplineName, '노반설계');
  assert.equal(a.hasConstraint, false);
  assert.equal(a.totalFloat, null);
  assert.equal(a.isCritical, false);
});

test('captures start constraint marker (*) as hasConstraint', () => {
  const text = '314111F100185 노반설계_T/K(1공구)_착수계 제출 23-09-12* 23-09-12 1 1 255,081,800';
  const { activities } = parsePdfText(text, { dataDate: '2026-03-31', disciplines: DISC });
  assert.equal(activities[0].hasConstraint, true);
  assert.equal(activities[0].isMilestone, true); // start===finish
});

test('dedups on full tuple (id+name+start+finish), not id alone', () => {
  // P6 repeats the same work-package id on detail rows. Same id, different rows must NOT collapse.
  const text = [
    '314311C20E300 시공_노반_A 24-01-01 24-06-30 180 180 1,000',
    '314311C20E300 시공_노반_A 24-01-01 24-06-30 180 180 1,000', // exact dup → drop
    '314311C20E300 시공_노반_B 24-07-01 24-12-31 180 180 2,000', // same id, diff name → keep
  ].join('\n');
  const { activities } = parsePdfText(text, { dataDate: '2026-03-31', disciplines: DISC });
  assert.equal(activities.length, 2);
});

test('strips trailing OBS/company tokens from name', () => {
  const text = '314111F200255 노반설계_T/K(2공구)_착수계 제출 남광토건(주)(다온기술) 23-09-03 23-09-03 1 1 500,000';
  const { activities } = parsePdfText(text, { dataDate: '2026-03-31', disciplines: DISC });
  assert.equal(activities[0].name, '노반설계_T/K(2공구)_착수계 제출');
});

test('ignores non-activity lines (headers, page numbers)', () => {
  const text = [
    '대구산업선 IPS 통합공정표',
    'Activity ID  Activity Name  Start  Finish  OD  RD  Cost',
    '314110A100010 설계공통 23-02-04 29-07-11 2350 2350 18,805,783,964',
    'Page 1 of 42',
  ].join('\n');
  const { activities } = parsePdfText(text, { dataDate: '2026-03-31', disciplines: DISC });
  assert.equal(activities.length, 1);
  assert.equal(activities[0].id, '314110A100010');
});

test('status derived from dataDate; completion null (PDF has no actual %)', () => {
  const text = [
    '314111F100180 done 22-12-19 23-07-17 211 211 1,000',   // finish < dataDate → COMPLETED
    '314110A100010 running 23-02-04 29-07-11 2350 2350 1,000', // spans dataDate → STARTED
    '314114X100010 future 27-01-01 28-01-01 365 365 1,000',  // start > dataDate → NOTSTARTED
  ].join('\n');
  const { activities } = parsePdfText(text, { dataDate: '2026-03-31', disciplines: DISC });
  const byId = Object.fromEntries(activities.map(a => [a.id, a]));
  assert.equal(byId['314111F100180'].status, 'COMPLETED');
  assert.equal(byId['314110A100010'].status, 'STARTED');
  assert.equal(byId['314114X100010'].status, 'NOTSTARTED');
  assert.equal(byId['314111F100180'].completion, null);
});
