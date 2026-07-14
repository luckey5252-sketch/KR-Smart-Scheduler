// XER(Primavera P6 내보내기) 파서. 탭구분 텍스트.
// 구조: %T <테이블명> / %F <필드명들> / %R <행값들> / %E(끝).
// TASK에서 Activity·Total Float·제약을, TASKPRED에서 선후행을 읽는다.
// XER은 선후행·Float를 직접 담아 CP·오류 분석 정확도가 가장 높다(1순위 입력).

const HOURS_PER_DAY = 8; // P6 기본 영업시간/일. 시간단위 기간을 일로 환산.

function toISODate(s) {
  if (!s) return null;
  // "2022-12-19 00:00" 또는 "2022-12-19"
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function hrToDay(s) {
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round(n / HOURS_PER_DAY);
}

// 진척률(0~100). P6 phys_complete_pct 우선(0~1 비율이면 ×100), 없으면 원기간/잔여기간으로 환산.
// 완료(COMPLETED)는 100, 둘 다 불가하면 null.
function pctComplete(physPct, origDur, remDur, status) {
  if (physPct != null && physPct !== '') {
    const n = Number(physPct);
    if (Number.isFinite(n)) {
      const pct = n <= 1 ? n * 100 : n;
      return Math.max(0, Math.min(100, Math.round(pct)));
    }
  }
  if (status === 'COMPLETED') return 100;
  if (origDur != null && origDur > 0 && remDur != null) {
    return Math.max(0, Math.min(100, Math.round((origDur - remDur) / origDur * 100)));
  }
  return null;
}

// XER 텍스트를 테이블별 {fields, rows} 로 분해
function splitTables(text) {
  const tables = {};
  let cur = null;
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line) continue;
    const cells = line.split('\t');
    const tag = cells[0];
    if (tag === '%T') {
      cur = cells[1];
      tables[cur] = { fields: [], rows: [] };
    } else if (tag === '%F' && cur) {
      tables[cur].fields = cells.slice(1);
    } else if (tag === '%R' && cur) {
      const obj = {};
      tables[cur].fields.forEach((f, i) => { obj[f] = cells[i + 1]; });
      tables[cur].rows.push(obj);
    }
  }
  return tables;
}

function parseXer(text, opts = {}) {
  const { disciplines = {} } = opts;
  const tables = splitTables(text);

  // 데이터일자
  let dataDate = null;
  const proj = tables.PROJECT;
  if (proj && proj.rows.length) {
    dataDate = toISODate(proj.rows[0].last_recalc_date) || toISODate(proj.rows[0].plan_end_date);
  }

  // task_id → activity code 매핑(선후행 변환용)
  const idToCode = {};
  const activities = [];
  const task = tables.TASK;
  if (task) {
    for (const r of task.rows) {
      const code = r.task_code || r.task_id;
      idToCode[r.task_id] = code;
      // 실적 우선: 실제 시작/종료일이 있으면 그것을, 없으면 계획(target)·조기(early)일을 쓴다.
      const actEnd = toISODate(r.act_end_date);
      const start = toISODate(r.act_start_date) || toISODate(r.target_start_date) || toISODate(r.early_start_date);
      const finish = actEnd || toISODate(r.target_end_date) || toISODate(r.early_end_date);
      const tf = r.total_float_hr_cnt != null && r.total_float_hr_cnt !== ''
        ? hrToDay(r.total_float_hr_cnt) : null;
      const origDur = hrToDay(r.target_drtn_hr_cnt);
      const remDur = r.remain_drtn_hr_cnt != null && r.remain_drtn_hr_cnt !== ''
        ? hrToDay(r.remain_drtn_hr_cnt) : origDur;
      const discCode = (code && code.length >= 6) ? code.slice(3, 6) : '';
      const status = r.status_code === 'TK_Complete' ? 'COMPLETED'
        : r.status_code === 'TK_Active' ? 'STARTED'
        : r.status_code === 'TK_NotStart' ? 'NOTSTARTED' : null;
      activities.push({
        id: code,
        name: r.task_name || '',
        discipline: discCode,
        disciplineName: disciplines[discCode] || discCode || '기타',
        start,
        finish,
        origDur,
        remDur,
        isCritical: tf === 0,
        totalFloat: tf,
        isMilestone: origDur === 0 || (r.task_type || '').includes('Mile'),
        hasConstraint: !!(r.cstr_type && r.cstr_type.trim()),
        completion: pctComplete(r.phys_complete_pct, origDur, remDur, status),
        isActualFinish: !!actEnd,
        status,
      });
    }
  }

  // 선후행 (task_id 기준 → activity code 로 변환)
  const relations = [];
  const pred = tables.TASKPRED;
  if (pred) {
    for (const r of pred.rows) {
      const succ = idToCode[r.task_id];
      const p = idToCode[r.pred_task_id];
      if (succ && p) relations.push({ pred: p, succ, type: r.pred_type || '' });
    }
  }

  return { activities, relations, dataDate };
}

if (typeof module === "object" && module.exports) module.exports = { parseXer, pctComplete };
