// XLSX(P6 엑셀 내보내기) 파서. SheetJS로 시트→행배열을 만든 뒤
// rowsToActivities로 공통 Activity 형식에 매핑한다.
// rowsToActivities는 순수 함수(테스트 대상), parseXlsx는 브라우저에서 SheetJS를 쓴다.

// 헤더 표기가 사업마다 달라 여러 별칭을 받아 첫 매칭을 쓴다.
const ALIASES = {
  id: ['Activity ID', 'activity id', 'ID', 'Task ID', 'Code', 'task_code'],
  name: ['Activity Name', 'activity name', 'Name', 'Task Name'],
  start: ['Start', 'Start Date', 'target_start_date', '시작'],
  finish: ['Finish', 'Finish Date', 'target_end_date', '종료'],
  origDur: ['Original Duration', 'OD', 'orig_dur', '원기간'],
  remDur: ['Remaining Duration', 'RD', 'rem_dur', '잔여기간'],
  totalFloat: ['Total Float', 'TF', 'total_float', '여유'],
  completion: ['Activity % Complete', '% Complete', 'completion', '진척률'],
};

function pick(row, keys) {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && row[k] !== '') return row[k];
  }
  return undefined;
}

// Excel 날짜 직렬값(1900 기준) → 'yyyy-mm-dd'
function excelSerialToISO(n) {
  // Excel epoch: 1899-12-30 (1900 윤년 버그 보정 포함)
  const ms = Math.round((n - 25569) * 86400000);
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function cellToISO(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') return excelSerialToISO(v);
  const s = String(v);
  const m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s) || /(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  // mm/dd/yyyy
  const us = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (us) return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
  return null;
}

function num(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

// 진척률 정규화(0~100). 0~1 비율로 들어오면 ×100.
function normPct(n) {
  if (n == null) return null;
  const pct = n <= 1 ? n * 100 : n;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

function rowsToActivities(rows, opts = {}) {
  const { disciplines = {} } = opts;
  const activities = [];
  for (const row of rows || []) {
    const id = pick(row, ALIASES.id);
    const start = cellToISO(pick(row, ALIASES.start));
    const finish = cellToISO(pick(row, ALIASES.finish));
    if (!id || !start || !finish) continue; // 식별·일정 없는 행은 건너뜀

    const tf = num(pick(row, ALIASES.totalFloat));
    const origDur = num(pick(row, ALIASES.origDur));
    const remDur = num(pick(row, ALIASES.remDur));
    const code = String(id).length >= 6 ? String(id).slice(3, 6) : '';
    const completion = normPct(num(pick(row, ALIASES.completion)));
    activities.push({
      id: String(id),
      name: String(pick(row, ALIASES.name) || ''),
      discipline: code,
      disciplineName: disciplines[code] || code || '기타',
      start,
      finish,
      origDur,
      remDur: remDur != null ? remDur : origDur,
      isCritical: tf === 0,
      totalFloat: tf,
      isMilestone: origDur === 0 || start === finish,
      hasConstraint: false, // 일반 XLSX 내보내기엔 제약유형 컬럼이 없는 경우가 많음
      completion,
      isActualFinish: false, // XLSX 내보내기는 계획/실적 종료일을 구분하기 어려워 실적 단정 안 함
      status: completion == null ? null
        : completion >= 100 ? 'COMPLETED' : completion > 0 ? 'STARTED' : 'NOTSTARTED',
    });
  }
  return activities;
}

// ─── 브라우저 전용: SheetJS로 XLSX 파싱 ───
async function parseXlsx(arrayBuffer, opts = {}) {
  const XLSX = globalThis.XLSX;
  if (!XLSX) throw new Error('SheetJS 라이브러리를 찾을 수 없습니다 (lib/xlsx.full.min.js).');
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
  return { activities: rowsToActivities(rows, opts), relations: [], dataDate: null };
}

if (typeof module === "object" && module.exports) module.exports = { rowsToActivities, parseXlsx };
