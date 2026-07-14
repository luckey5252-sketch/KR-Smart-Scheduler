// 분석 핵심 로직 (순수 함수). 파싱 결과 Activity[]를 받아
// 개통일 추정 / 표준대비 지연 / CP / 오류점검 결과를 만든다. (CLAUDE.md 5장)
// 표준 수치는 인자로 받은 standard(config/standard.json)에서만 읽는다.
// node/브라우저 양용: node에선 require로 가져오고, 브라우저(file://)에선 앞서 로드된
// dates.js가 전역에 노출한 함수를 그대로 쓴다(var로 선언해 전역 함수와 충돌하지 않게 한다).
if (typeof require === 'function') { var { parseDate, toISO, addMonths, diffDays, maxISO } = require('./dates.js'); }

const OPENING_KEYWORDS = ['개통', '사용개시', '영업개시'];

function addDays(iso, n) {
  const d = parseDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

function nameHasAll(name, keywords) {
  return keywords.every(k => name.includes(k));
}

// 개통 목표일 자동추정: 개통/사용개시 액티비티 종료일, 없으면 전체 max finish. (CLAUDE.md 2.2)
function inferCommissioningDate(activities) {
  const finishes = activities.map(a => a.finish).filter(Boolean);
  const opening = activities.filter(a => OPENING_KEYWORDS.some(k => (a.name || '').includes(k)));
  if (opening.length) return maxISO(opening.map(a => a.finish).filter(Boolean));
  return maxISO(finishes);
}

// 예측 개통일 = 전분야완료(사전점검) 종료 + 노선유형 시운전일수. 사용자 입력값 교차검증용.
function predictCommissioning(activities, standard, lineType) {
  const ms = (standard.milestones || []).find(m => m.key === 'all_complete');
  if (!ms) return null;
  const matched = activities.filter(a => nameHasAll(a.name || '', ms.match_keywords));
  if (!matched.length) return null;
  const ef = maxISO(matched.map(a => a.finish).filter(Boolean));
  const cfg = (standard.commissioning_days || {})[lineType];
  if (!ef || !cfg) return null;
  return addDays(ef, cfg.days);
}

// 5.2 표준공정 대비 지연현황
function computeDelays(activities, commissioningISO, standard) {
  const defaultTol = standard.match_tolerance_days || 30;
  return (standard.milestones || []).map(m => {
    const baselineDate = toISO(addMonths(parseDate(commissioningISO), -m.months_before));
    const toleranceDays = m.tolerance_months != null ? m.tolerance_months * 30 : defaultTol;
    const matches = activities.filter(a => nameHasAll(a.name || '', m.match_keywords));
    if (!matches.length) {
      return {
        key: m.key, label: m.label, monthsBefore: m.months_before, weight: m.weight,
        baselineDate, toleranceDays, matched: false,
        activityId: null, activityName: null, ipsDate: null, diffDays: null, verdict: 'unmatched',
      };
    }
    // 인계/완료 마일스톤은 가장 늦게 끝나는(구속력 있는) 액티비티를 기준으로 비교.
    const binding = matches.reduce((mx, a) => (a.finish > mx.finish ? a : mx));
    const d = diffDays(parseDate(binding.finish), parseDate(baselineDate));
    let verdict;
    if (Math.abs(d) <= toleranceDays) verdict = 'normal';
    else if (d > 0) verdict = 'delay';
    else verdict = 'early';
    return {
      key: m.key, label: m.label, monthsBefore: m.months_before, weight: m.weight,
      baselineDate, toleranceDays, matched: true, matchCount: matches.length,
      activityId: binding.id, activityName: binding.name, ipsDate: binding.finish,
      diffDays: d, verdict,
      // 실적: 기준 액티비티의 진척 상태를 함께 싣는다.
      status: binding.status || null,
      completion: binding.completion != null ? binding.completion : null,
      isActualFinish: !!binding.isActualFinish,
    };
  });
}

// 기간가중 평균 진척률(0~100). 진척이 있는 액티비티가 없으면 null.
// origDur을 가중치로 쓰되 없으면 1로 본다.
function weightedCompletion(activities) {
  let wsum = 0, csum = 0;
  for (const a of activities) {
    if (a.completion == null) continue;
    const w = a.origDur != null && a.origDur > 0 ? a.origDur : 1;
    wsum += w; csum += w * a.completion;
  }
  return wsum ? Math.round(csum / wsum) : null;
}

// 전체 실적 요약: 기간가중 진척률 + 상태별 건수. 진척 데이터가 없으면 hasProgress=false.
function summarizeProgress(activities) {
  const withPct = activities.filter(a => a.completion != null);
  const count = (s) => activities.filter(a => a.status === s).length;
  return {
    hasProgress: withPct.length > 0 || activities.some(a => a.status),
    overall: weightedCompletion(activities),
    completed: count('COMPLETED'),
    started: count('STARTED'),
    notStarted: count('NOTSTARTED'),
  };
}

// 표준공정 개통예정일: 실적을 반영해 표준 인계간격(개통 N개월 전)을 역산한다.
// 매칭된 마일스톤마다 (기준 종료일 + N개월) = 표준대로면 가능한 개통일.
// 기준 종료일은 파서에서 실적 우선으로 채워져 있어 실적이 반영된다.
// 결과는 그중 가장 늦은 값(가장 늦은 관문이 개통을 결정).
function standardCommissioning(delays, standard) {
  const matched = (delays || []).filter(d => d.matched && d.ipsDate);
  const total = (standard.milestones || []).length;
  if (!matched.length) {
    return { date: null, drivingKey: null, drivingLabel: null, matchedCount: 0, totalCount: total };
  }
  let driver = null;
  let best = null;
  for (const d of matched) {
    const implied = toISO(addMonths(parseDate(d.ipsDate), d.monthsBefore));
    if (best == null || implied > best) { best = implied; driver = d; }
  }
  return {
    date: best,
    drivingKey: driver.key,
    drivingLabel: driver.label,
    matchedCount: matched.length,
    totalCount: total,
  };
}

// 5.3 CP (주공정선)
// 임계 액티비티를 분야 단위 대표 구간으로 요약한다(CLAUDE.md 5.3: 분야별 대표 구간만, 세부는 묶음).
// 한 분야의 임계 액티비티들을 가장 이른 시작 ~ 가장 늦은 종료의 막대 하나로 합친다.
// 마일스톤(0일)은 구간을 만들지 않으므로 대표 구간 집계에서 제외한다.
function summarizeByDiscipline(items) {
  const groups = new Map();
  for (const a of items) {
    if (a.isMilestone) continue;
    const code = a.discipline || a.disciplineName || '기타';
    let g = groups.get(code);
    if (!g) {
      g = {
        discipline: a.discipline,
        disciplineName: a.disciplineName || a.discipline || '기타',
        start: a.start || null, finish: a.finish || null,
        count: 0, members: [],
      };
      groups.set(code, g);
    }
    if (a.start && (!g.start || a.start < g.start)) g.start = a.start;
    if (a.finish && (!g.finish || a.finish > g.finish)) g.finish = a.finish;
    g.count += 1;
    g.members.push({
      id: a.id, name: a.name, start: a.start, finish: a.finish, totalFloat: a.totalFloat,
      origDur: a.origDur, completion: a.completion, status: a.status, isActualFinish: !!a.isActualFinish,
    });
  }
  return [...groups.values()]
    .map(g => ({
      ...g,
      members: g.members.sort((x, y) => (x.start || '').localeCompare(y.start || '')),
      completion: weightedCompletion(g.members),
      spanDays: g.start && g.finish ? diffDays(parseDate(g.finish), parseDate(g.start)) : null,
    }))
    .sort((x, y) => (x.start || '').localeCompare(y.start || ''));
}

function computeCP(activities, format, relations = []) {
  if (format === 'xer' || format === 'xlsx') {
    const critical = activities.filter(a => a.totalFloat === 0); // float 정보가 있을 때만 신뢰
    const items = summarizeByDiscipline(critical);
    return {
      method: 'tf0',
      items,
      rawCount: critical.length,
      note: `Total Float = 0 인 임계 액티비티 ${critical.length}건을 분야별 대표 구간 ${items.length}개로 요약했습니다(개소별 세부 액티비티는 묶고 마일스톤은 제외). 분야 안의 가장 이른 시작 ~ 가장 늦은 종료를 한 구간으로 봅니다.`,
    };
  }
  // PDF: 문서에 표시된 임계색만 추출 가능. 선후행이 없어 Float 재계산은 불가.
  const colored = activities.filter(a => a.isCritical);
  if (colored.length) {
    const items = summarizeByDiscipline(colored);
    return {
      method: 'color',
      items,
      rawCount: colored.length,
      note: `문서에 임계색으로 표시된 ${colored.length}건을 분야별 대표 구간 ${items.length}개로 요약했습니다. 이는 문서상 계획 CP이며 Float 재계산이 아닙니다.`,
    };
  }
  return {
    method: 'none',
    items: [],
    rawCount: 0,
    note: 'PDF에서 임계색을 추출하지 못했습니다. 선후행 정보가 없어 CP 재계산도 불가합니다. CP를 정확히 보려면 XER/XLSX를 사용하세요.',
  };
}

// 5.5 IPS 문제점(오류) 자동 점검 — "확인 필요 사항"으로 제시
function checkErrors(activities, opts = {}) {
  const { dataDate = null, relations = [], delays = [] } = opts;
  const errors = [];
  const n = activities.length;

  // 1) 실적 미반영: origDur==remDur가 전 구간 동일
  const withDur = activities.filter(a => a.origDur != null && a.remDur != null);
  if (withDur.length && withDur.every(a => a.origDur === a.remDur)) {
    errors.push({
      rule: 'no_progress', level: 'warn',
      message: `전 구간에서 원기간과 잔여기간이 같습니다(${withDur.length}건). 진척(실적)이 입력되지 않은 계획(baseline) 기준일 가능성이 높습니다.`,
    });
  }

  // 2) 데이터일자 정체: 데이터일자 이전 종료 예정인데 잔여기간이 남음
  if (dataDate) {
    const pastDue = activities.filter(a => a.finish && a.finish < dataDate && a.remDur > 0);
    if (pastDue.length) {
      errors.push({
        rule: 'stale_data_date', level: 'warn',
        message: `데이터일자(${dataDate}) 이전에 끝났어야 할 작업 ${pastDue.length}건에 잔여기간이 남아 있습니다. 실적 미반영이거나 데이터일자가 갱신되지 않았을 수 있습니다.`,
      });
    }
  }

  // 3) 제약일 과다: 시작 강제제약이 많으면 가짜 CP 가능성
  const constrained = activities.filter(a => a.hasConstraint);
  if (constrained.length >= 10 || (n && constrained.length / n >= 0.1)) {
    errors.push({
      rule: 'too_many_constraints', level: 'warn',
      message: `시작 강제제약이 걸린 액티비티가 ${constrained.length}건입니다. 제약이 만든 가짜 CP(임계)가 있을 수 있어 확인이 필요합니다.`,
    });
  }

  // 4) 종료일 불수렴: 후단 공종 종료일이 한 점으로 수렴하지 않음
  const finishes = activities.map(a => a.finish).filter(Boolean);
  const maxF = maxISO(finishes);
  if (maxF) {
    const windowStart = addDays(maxF, -90);
    const lateFin = activities
      .filter(a => a.finish && a.finish >= windowStart && !a.isMilestone)
      .map(a => a.finish);
    const distinct = new Set(lateFin);
    if (distinct.size > 5) {
      errors.push({
        rule: 'unconverged_finish', level: 'info',
        message: `마지막 90일 구간에서 종료일이 ${distinct.size}개로 흩어져 있습니다. 후단 공종이 개통 마일스톤 한 점으로 수렴하지 않아 선후행 논리가 미완결일 수 있습니다.`,
      });
    }
  }

  // 5) 0일 마일스톤 선후행 누락 (선후행 정보가 있을 때만 점검 가능)
  const milestones = activities.filter(a => a.isMilestone);
  if (relations.length) {
    const linked = new Set();
    for (const r of relations) { linked.add(r.pred); linked.add(r.succ); }
    const orphan = milestones.filter(m => !linked.has(m.id));
    if (orphan.length) {
      errors.push({
        rule: 'milestone_no_links', level: 'warn',
        message: `선후행이 연결되지 않은 0일/마일스톤이 ${orphan.length}건입니다. 인계 마일스톤은 선후행이 있어야 일정에 반영됩니다.`,
      });
    }
  } else if (milestones.length) {
    errors.push({
      rule: 'links_uncheckable', level: 'info',
      message: '선후행 정보가 없어 0일 마일스톤의 선후행 연결 점검은 생략했습니다(PDF/일부 XLSX 한계).',
    });
  }

  // 6) 표준 위반: 핵심 인계기준을 넘긴(지연) 공종
  const violations = delays.filter(d => d.verdict === 'delay');
  if (violations.length) {
    const worst = [...violations].sort((a, b) => (b.diffDays || 0) - (a.diffDays || 0))[0];
    errors.push({
      rule: 'standard_violation', level: 'warn',
      message: `표준 인계/완료 기준을 넘긴 항목이 ${violations.length}건입니다. 가장 큰 지연은 "${worst.label}" ${worst.diffDays}일입니다.`,
      refs: violations.map(v => v.key),
    });
  }

  return errors;
}

// 전체 분석 오케스트레이터
function analyzeAll(activities, opts = {}) {
  const { format, standard, dataDate = null, lineType = 'conv_new', commissioningDate = null, relations = [] } = opts;
  const commissioning = commissioningDate || inferCommissioningDate(activities);
  const delays = computeDelays(activities, commissioning, standard);
  const cp = computeCP(activities, format, relations);
  const predicted = predictCommissioning(activities, standard, lineType);
  const standardOpening = standardCommissioning(delays, standard);
  const progress = summarizeProgress(activities);
  const errors = checkErrors(activities, { dataDate, relations, delays });
  return {
    format,
    activityCount: activities.length,
    commissioningDate: commissioning,
    commissioningAuto: !commissioningDate,
    predictedCommissioning: predicted,
    standardCommissioning: standardOpening,
    progress,
    lineType,
    dataDate,
    delays,
    cp,
    errors,
  };
}

if (typeof module === "object" && module.exports) module.exports = { inferCommissioningDate, predictCommissioning, computeDelays, computeCP, summarizeByDiscipline, standardCommissioning, summarizeProgress, weightedCompletion, checkErrors, analyzeAll };
