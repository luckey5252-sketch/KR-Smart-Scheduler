const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  inferCommissioningDate, computeDelays, computeCP, checkErrors,
  predictCommissioning, analyzeAll, standardCommissioning, summarizeProgress,
} = require('../js/analyze.js');
const { pctComplete } = require('../js/parser-xer.js');

const STD = require('../config/standard.js');

function act(p) {
  return {
    id: 'X', name: '', discipline: '', disciplineName: '', start: '2025-01-01',
    finish: '2025-01-01', origDur: 10, remDur: 10, isCritical: false, totalFloat: null,
    isMilestone: false, hasConstraint: false, completion: null, status: null, ...p,
  };
}

test('inferCommissioningDate prefers 개통/사용개시, else max finish', () => {
  const acts = [act({ finish: '2031-12-30' }), act({ name: '개통', finish: '2031-06-30' })];
  assert.equal(inferCommissioningDate(acts), '2031-06-30');
  const acts2 = [act({ finish: '2031-12-30' }), act({ finish: '2029-07-11' })];
  assert.equal(inferCommissioningDate(acts2), '2031-12-30');
});

test('computeDelays: matched activity later than baseline → delay (positive days)', () => {
  // 개통 2031-12-30 → 노반인계 기준일 = 2029-12-30. IPS 인계가 2030-06-30 이면 +182일 지연.
  const acts = [act({ name: '노반 후속공정 인계', finish: '2030-06-30' })];
  const rows = computeDelays(acts, '2031-12-30', STD);
  const roadbed = rows.find(r => r.key === 'roadbed_handover');
  assert.equal(roadbed.baselineDate, '2029-12-30');
  assert.equal(roadbed.matched, true);
  assert.equal(roadbed.ipsDate, '2030-06-30');
  assert.ok(roadbed.diffDays > 150 && roadbed.diffDays < 200);
  assert.equal(roadbed.verdict, 'delay');
});

test('computeDelays: within tolerance → normal; earlier → early; no match → unmatched', () => {
  const early = computeDelays([act({ name: '노반 인계', finish: '2029-01-01' })], '2031-12-30', STD)
    .find(r => r.key === 'roadbed_handover');
  assert.equal(early.verdict, 'early');

  const none = computeDelays([], '2031-12-30', STD).find(r => r.key === 'roadbed_handover');
  assert.equal(none.verdict, 'unmatched');
  assert.equal(none.matched, false);

  // tolerance: 노반인계 tolerance_months=2 → 60일. 기준일 2029-12-30 ±60일 내 → normal
  const normal = computeDelays([act({ name: '노반 인계', finish: '2030-01-15' })], '2031-12-30', STD)
    .find(r => r.key === 'roadbed_handover');
  assert.equal(normal.verdict, 'normal');
});

test('computeCP: TF=0 액티비티를 분야별 대표 구간으로 요약', () => {
  const acts = [
    // 노반 분야: 임계 2건 → 한 구간(가장 이른 시작 ~ 가장 늦은 종료)으로 묶임
    act({ id: 'A', discipline: 'RB', disciplineName: '노반', totalFloat: 0, start: '2025-01-01', finish: '2025-03-01' }),
    act({ id: 'A2', discipline: 'RB', disciplineName: '노반', totalFloat: 0, start: '2025-02-01', finish: '2025-06-01' }),
    // 비임계: 제외
    act({ id: 'B', discipline: 'TR', disciplineName: '궤도', totalFloat: 5, start: '2025-02-01' }),
    // 마일스톤: 임계여도 대표 구간에서 제외
    act({ id: 'M', discipline: 'RB', disciplineName: '노반', totalFloat: 0, isMilestone: true, start: '2025-06-01' }),
  ];
  const cp = computeCP(acts, 'xer', []);
  assert.equal(cp.method, 'tf0');
  assert.equal(cp.rawCount, 3); // TF=0 원본 3건(마일스톤 포함)
  assert.equal(cp.items.length, 1); // 노반 대표 구간 1개
  const seg = cp.items[0];
  assert.equal(seg.disciplineName, '노반');
  assert.equal(seg.start, '2025-01-01');
  assert.equal(seg.finish, '2025-06-01');
  assert.equal(seg.count, 2); // 마일스톤 제외, 임계 2건만 묶임
  assert.equal(seg.spanDays, 151);
  // 묶인 액티비티 상세(클릭 시 펼칠 내용)를 시작일순으로 보관
  assert.equal(seg.members.length, 2);
  assert.deepEqual(seg.members.map(m => m.id), ['A', 'A2']);
  assert.equal(seg.members[0].finish, '2025-03-01');

  const pdfNone = computeCP([act({ isCritical: false })], 'pdf', []);
  assert.equal(pdfNone.method, 'none');
  assert.equal(pdfNone.items.length, 0);
  assert.ok(pdfNone.note.includes('추출'));
});

test('standardCommissioning: 가장 늦은 관문(실적/계획일 + N개월)이 개통을 결정', () => {
  // 노반인계(24개월 전) 2027-06-30 → 개통 2029-06-30, 신호완료(9개월 전) 2030-01-31 → 2030-10-31(더 늦음)
  const acts = [
    act({ name: '노반 후속공정 인계', finish: '2027-06-30', status: 'COMPLETED', isActualFinish: true }),
    act({ name: '신호 열차제어 완료', finish: '2030-01-31' }),
  ];
  const delays = computeDelays(acts, '2031-12-30', STD);
  const sc = standardCommissioning(delays, STD);
  assert.equal(sc.date, '2030-10-31'); // 신호완료가 결정
  assert.equal(sc.drivingKey, 'signal_complete');
  assert.equal(sc.matchedCount, 2);
  assert.equal(sc.totalCount, STD.milestones.length);
});

test('standardCommissioning: 매칭 마일스톤 없으면 null', () => {
  const sc = standardCommissioning(computeDelays([], '2031-12-30', STD), STD);
  assert.equal(sc.date, null);
  assert.equal(sc.matchedCount, 0);
});

test('computeDelays: binding 액티비티의 실적(상태·진척·실적일)을 행에 싣는다', () => {
  const acts = [act({ name: '노반 인계', finish: '2029-12-30', status: 'COMPLETED', completion: 100, isActualFinish: true })];
  const row = computeDelays(acts, '2031-12-30', STD).find(r => r.key === 'roadbed_handover');
  assert.equal(row.status, 'COMPLETED');
  assert.equal(row.completion, 100);
  assert.equal(row.isActualFinish, true);
});

test('pctComplete: phys_complete_pct(0~1·0~100) 우선, 없으면 듀레이션 환산, 완료=100', () => {
  assert.equal(pctComplete('0.5', 10, 5, null), 50);   // 0~1 비율
  assert.equal(pctComplete('75', 10, 5, null), 75);    // 0~100
  assert.equal(pctComplete('', 10, 4, null), 60);      // (10-4)/10
  assert.equal(pctComplete(null, null, null, 'COMPLETED'), 100);
  assert.equal(pctComplete(null, null, null, null), null);
});

test('summarizeProgress: 기간가중 진척률 + 상태별 건수', () => {
  const acts = [
    act({ origDur: 10, completion: 100, status: 'COMPLETED' }),
    act({ origDur: 30, completion: 0, status: 'NOTSTARTED' }),
  ];
  const p = summarizeProgress(acts);
  assert.equal(p.hasProgress, true);
  assert.equal(p.overall, 25); // (10*100 + 30*0)/40
  assert.equal(p.completed, 1);
  assert.equal(p.notStarted, 1);
});

test('checkErrors: flags 진척 미입력 when origDur==remDur everywhere', () => {
  const acts = [act({ origDur: 10, remDur: 10 }), act({ origDur: 20, remDur: 20 })];
  const errs = checkErrors(acts, { dataDate: '2026-03-31', relations: [], delays: [] });
  assert.ok(errs.some(e => e.rule === 'no_progress'));
});

test('checkErrors: flags 제약일 과다 and 표준위반', () => {
  const acts = Array.from({ length: 12 }, (_, i) => act({ id: 'C' + i, hasConstraint: true }));
  const delays = [{ key: 'roadbed_handover', label: '노반 인계', verdict: 'delay', diffDays: 200, weight: 3 }];
  const errs = checkErrors(acts, { dataDate: null, relations: [], delays });
  assert.ok(errs.some(e => e.rule === 'too_many_constraints'));
  assert.ok(errs.some(e => e.rule === 'standard_violation'));
});

test('predictCommissioning = all_complete finish + 시운전일수', () => {
  // 전분야완료(사전점검) 2031-03-21, 일반신설 245일 → 2031-11-21
  const acts = [act({ name: '전 분야 완료 사전점검', finish: '2031-03-21' })];
  const pred = predictCommissioning(acts, STD, 'conv_new');
  assert.equal(pred, '2031-11-21');
});

test('analyzeAll integrates real fixture (ips_full.json) without throwing', () => {
  const data = require('./fixtures/ips_full.json');
  const report = analyzeAll(data.tasks, {
    format: 'pdf', standard: STD, dataDate: data.dataDate, lineType: 'conv_new',
  });
  assert.ok(report.commissioningDate);
  assert.equal(report.delays.length, STD.milestones.length);
  assert.ok(Array.isArray(report.cp.items));
  assert.ok(Array.isArray(report.errors));
  assert.ok(report.errors.some(e => e.rule === 'no_progress')); // baseline → 진척 미입력
});
