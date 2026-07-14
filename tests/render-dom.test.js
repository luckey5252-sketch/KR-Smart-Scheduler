// renderReport는 브라우저 DOM에 그린다. node에서 최소 document 스텁으로 4섹션 생성을 검증한다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { renderReport } = require('../js/render.js');
const STD = require('../config/standard.js');
const data = require('./fixtures/ips_full.json');
const { analyzeAll } = require('../js/analyze.js');

function makeDoc() {
  const created = [];
  function make(tag) {
    const node = {
      tagName: tag, className: '', children: [], _html: '',
      setAttribute() {},
      appendChild(c) { this.children.push(c); return c; },
      set innerHTML(v) { this._html = v; }, get innerHTML() { return this._html; },
    };
    created.push(node);
    return node;
  }
  return { createElement: make, _created: created };
}

test('renderReport builds 4 sections, tables and an SVG bar chart', () => {
  const doc = makeDoc();
  global.document = doc;
  try {
    const report = analyzeAll(data.tasks, { format: 'pdf', standard: STD, dataDate: data.dataDate, lineType: 'conv_new' });
    const container = doc.createElement('div');
    renderReport(container, report, data.tasks, STD);

    const sections = doc._created.filter(n => n.tagName === 'section');
    assert.equal(sections.length, 4, '보고서 4섹션');
    const tables = doc._created.filter(n => n.tagName === 'table');
    assert.ok(tables.length >= 1, '지연현황 표 존재');
    const hasSvg = doc._created.some(n => (n._html || '').includes('<svg'));
    assert.ok(hasSvg, 'SVG 바차트 존재');
    const hasBadge = doc._created.some(n => (n._html || '').includes('badge'));
    assert.ok(hasBadge, '판정 배지 존재');
  } finally {
    delete global.document;
  }
});
