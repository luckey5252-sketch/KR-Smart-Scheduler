const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseXer } = require('../js/parser-xer.js');

// 최소 XER: PROJECT(데이터일자) + TASK(2건) + TASKPRED(1건).
// XER은 탭구분, %T=테이블 시작, %F=필드명, %R=행, %E=끝.
const XER = [
  'ERMHDR\t19.12\t2026-03-31\tProject\tadmin',
  '%T\tPROJECT',
  '%F\tproj_id\tproj_short_name\tlast_recalc_date',
  '%R\t100\tDAEGU\t2026-03-31 00:00',
  '%T\tTASK',
  '%F\ttask_id\ttask_code\ttask_name\ttarget_start_date\ttarget_end_date\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\ttotal_float_hr_cnt\tcstr_type\tstatus_code',
  '%R\t1\t314111F100180\t노반설계_기본\t2022-12-19 00:00\t2023-07-17 00:00\t1688\t0\t0\t\tTK_Complete',
  '%R\t2\t314114X100010\t궤도부설\t2027-01-01 00:00\t2028-01-01 00:00\t2920\t2920\t240\tCS_MSO\tTK_NotStart',
  '%T\tTASKPRED',
  '%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type',
  '%R\t10\t2\t1\tPR_FS',
  '%E',
].join('\n');

test('parses data date from PROJECT.last_recalc_date', () => {
  const { dataDate } = parseXer(XER);
  assert.equal(dataDate, '2026-03-31');
});

test('parses tasks with dates, durations(hr→day), float and critical flag', () => {
  const { activities } = parseXer(XER);
  assert.equal(activities.length, 2);
  const a = activities.find(x => x.id === '314111F100180');
  assert.equal(a.name, '노반설계_기본');
  assert.equal(a.start, '2022-12-19');
  assert.equal(a.finish, '2023-07-17');
  assert.equal(a.origDur, 211);     // 1688hr / 8 = 211d
  assert.equal(a.totalFloat, 0);
  assert.equal(a.isCritical, true); // TF=0
  assert.equal(a.hasConstraint, false);
});

test('non-zero float is not critical; constraint type sets hasConstraint', () => {
  const { activities } = parseXer(XER);
  const b = activities.find(x => x.id === '314114X100010');
  assert.equal(b.totalFloat, 30);   // 240hr / 8 = 30d
  assert.equal(b.isCritical, false);
  assert.equal(b.hasConstraint, true); // cstr_type=CS_MSO
});

test('parses relationships from TASKPRED', () => {
  const { relations } = parseXer(XER);
  assert.equal(relations.length, 1);
  assert.deepEqual(relations[0], { pred: '314111F100180', succ: '314114X100010', type: 'PR_FS' });
});
