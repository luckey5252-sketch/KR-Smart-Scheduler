const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rowsToActivities } = require('../js/parser-xlsx.js');

const DISC = { '111': '노반설계', '114': '궤도' };

// SheetJS sheet_to_json 결과를 흉내낸 행 객체 배열. 헤더는 P6 XLSX에서 흔한 표기.
const ROWS = [
  {
    'Activity ID': '314111F100180', 'Activity Name': '노반설계_기본',
    'Start': '2022-12-19', 'Finish': '2023-07-17',
    'Original Duration': 211, 'Remaining Duration': 0,
    'Total Float': 0, 'Activity % Complete': 100,
  },
  {
    'Activity ID': '314114X100010', 'Activity Name': '궤도부설',
    'Start': '2027-01-01', 'Finish': '2028-01-01',
    'Original Duration': 365, 'Remaining Duration': 365,
    'Total Float': 30, 'Activity % Complete': 0,
  },
];

test('maps header columns to Activity fields', () => {
  const acts = rowsToActivities(ROWS, { disciplines: DISC });
  assert.equal(acts.length, 2);
  const a = acts[0];
  assert.equal(a.id, '314111F100180');
  assert.equal(a.name, '노반설계_기본');
  assert.equal(a.start, '2022-12-19');
  assert.equal(a.finish, '2023-07-17');
  assert.equal(a.origDur, 211);
  assert.equal(a.totalFloat, 0);
  assert.equal(a.isCritical, true);
  assert.equal(a.disciplineName, '노반설계');
  assert.equal(a.completion, 100);
});

test('non-zero float not critical', () => {
  const acts = rowsToActivities(ROWS, { disciplines: DISC });
  assert.equal(acts[1].isCritical, false);
  assert.equal(acts[1].totalFloat, 30);
});

test('tolerates alternate header names and Excel date serials', () => {
  const rows = [{
    'ID': '314111F100180', 'Name': '노반',
    'Start Date': 44914, 'Finish Date': '2023-07-17', // 44914 = 2022-12-19 (Excel serial)
    'OD': 211, 'TF': 0,
  }];
  const acts = rowsToActivities(rows, { disciplines: DISC });
  assert.equal(acts[0].id, '314111F100180');
  assert.equal(acts[0].start, '2022-12-19');
  assert.equal(acts[0].finish, '2023-07-17');
});

test('skips rows without id or dates', () => {
  const rows = [{ 'Activity ID': '', 'Activity Name': 'blank' }, ...ROWS];
  const acts = rowsToActivities(rows, { disciplines: DISC });
  assert.equal(acts.length, 2);
});
