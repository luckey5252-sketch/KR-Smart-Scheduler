const { test } = require('node:test');
const assert = require('node:assert/strict');
const { detectFormat, capabilityReport } = require('../js/detect.js');

test('detectFormat by extension', () => {
  assert.equal(detectFormat('schedule.xer', ''), 'xer');
  assert.equal(detectFormat('SCHEDULE.XLSX', ''), 'xlsx');
  assert.equal(detectFormat('gantt.pdf', ''), 'pdf');
});

test('detectFormat by content sniff when extension missing/wrong', () => {
  // XER files begin with "ERMHDR"
  assert.equal(detectFormat('export', 'ERMHDR\t19.12\t...'), 'xer');
  // PDF magic
  assert.equal(detectFormat('export', '%PDF-1.7\n...'), 'pdf');
  // XLSX (zip) magic PK
  assert.equal(detectFormat('export', 'PK'), 'xlsx');
});

test('detectFormat unknown', () => {
  assert.equal(detectFormat('notes.txt', 'hello world'), 'unknown');
});

test('capabilityReport for xer exposes relationships and float', () => {
  const r = capabilityReport('xer');
  assert.equal(r.relationships, true);
  assert.equal(r.totalFloat, true);
  assert.equal(r.criticalMethod, 'tf0');
});

test('capabilityReport for pdf marks limits', () => {
  const r = capabilityReport('pdf');
  assert.equal(r.relationships, false);
  assert.equal(r.totalFloat, false);
  assert.equal(r.criticalMethod, 'color');
  assert.equal(r.progress, false);
  assert.ok(r.notes.some(n => n.includes('CP')));
});
