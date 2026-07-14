const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { buildBarModel, barChartSVG, formatDelta } = require('../js/render.js');

const STD = require('../config/standard.js');

function act(p) {
  return { id: 'X', name: '', discipline: '', disciplineName: '기타', start: '2025-01-01',
    finish: '2025-12-31', origDur: 10, remDur: 10, isCritical: false, totalFloat: null,
    isMilestone: false, hasConstraint: false, completion: null, status: null, ...p };
}

test('formatDelta phrases delay/early/normal/unmatched', () => {
  assert.match(formatDelta(182, 'delay'), /지연/);
  assert.match(formatDelta(-30, 'early'), /빠름/);
  assert.match(formatDelta(5, 'normal'), /정상/);
  assert.match(formatDelta(null, 'unmatched'), /대응 공종 없음/);
});

test('buildBarModel groups disciplines into min-start/max-finish spans', () => {
  const acts = [
    act({ disciplineName: '노반설계', start: '2023-01-01', finish: '2024-06-30' }),
    act({ disciplineName: '노반설계', start: '2022-06-01', finish: '2025-01-31' }),
    act({ disciplineName: '궤도', start: '2026-01-01', finish: '2028-12-31' }),
  ];
  const model = buildBarModel(acts, STD, '2031-12-30', []);
  const roadbed = model.disciplines.find(d => d.name === '노반설계');
  assert.equal(roadbed.start, '2022-06-01');
  assert.equal(roadbed.finish, '2025-01-31');
  assert.equal(model.completionLineDate, '2031-03-30'); // 개통 9개월 전
  assert.ok(model.timeline.minYear <= 2022 && model.timeline.maxYear >= 2031);
});

test('barChartSVG returns svg markup with year labels and completion line', () => {
  const acts = [act({ disciplineName: '노반설계', start: '2023-01-01', finish: '2029-12-31' })];
  const model = buildBarModel(acts, STD, '2031-12-30', []);
  const svg = barChartSVG(model);
  assert.match(svg, /<svg/);
  assert.match(svg, /노반설계/);
  assert.match(svg, /2031/);              // 타임라인 연도 라벨
  assert.match(svg, /completion-line/);   // 개통 9개월 전 완료선
});

test('buildBarModel: 분야별 기간가중 진척률 + 데이터일자선', () => {
  const acts = [
    act({ disciplineName: '노반', start: '2023-01-01', finish: '2024-12-31', origDur: 10, completion: 100 }),
    act({ disciplineName: '노반', start: '2024-01-01', finish: '2025-12-31', origDur: 30, completion: 0 }),
  ];
  const model = buildBarModel(acts, STD, '2031-12-30', [], '2024-06-30');
  const roadbed = model.disciplines.find(d => d.name === '노반');
  assert.equal(roadbed.completion, 25); // (10*100 + 30*0)/40
  assert.equal(model.dataDate, '2024-06-30');
  const svg = barChartSVG(model);
  assert.match(svg, /bar-progress/);     // 진척 채움 막대
  assert.match(svg, /data-date-line/);   // 데이터일자 수직선
});

test('buildBarModel: 진척 없으면 완료선만, 진척률 null', () => {
  const model = buildBarModel([act({ disciplineName: '노반', completion: null })], STD, '2031-12-30', []);
  assert.equal(model.disciplines[0].completion, null);
  assert.equal(model.dataDate, null);
});
