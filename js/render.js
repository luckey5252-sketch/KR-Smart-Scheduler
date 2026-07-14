// 보고서 4섹션 렌더링 + SVG 바차트. (CLAUDE.md 5장/6장)
// 순수 함수(buildBarModel/barChartSVG/formatDelta)는 node 테스트 대상이며 document를 쓰지 않는다.
// renderReport만 브라우저 DOM에 그린다.
// node/브라우저 양용: node에선 require로 가져오고, 브라우저(file://)에선 앞서 로드된
// dates.js가 전역에 노출한 함수를 그대로 쓴다(var로 선언해 전역 함수와 충돌하지 않게 한다).
if (typeof require === 'function') { var { parseDate, toISO, addMonths, diffDays, minISO, maxISO } = require('./dates.js'); }

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// 지연 일수를 실무 문구로
function formatDelta(diffDays, verdict) {
  if (verdict === 'unmatched' || diffDays == null) return '대응 공종 없음';
  if (verdict === 'normal') return `정상범위 (${diffDays >= 0 ? '+' : ''}${diffDays}일)`;
  if (verdict === 'early') return `${Math.abs(diffDays)}일 빠름`;
  return `${diffDays}일 지연`;
}

// ─── 바차트 데이터 모델 ───
function buildBarModel(activities, standard, commissioningISO, delays = [], dataDate = null) {
  const groups = new Map();
  for (const a of activities) {
    if (!a.start || !a.finish) continue;
    const name = a.disciplineName || a.discipline || '기타';
    if (!groups.has(name)) groups.set(name, { name, starts: [], finishes: [], members: [] });
    const g = groups.get(name);
    g.starts.push(a.start);
    g.finishes.push(a.finish);
    g.members.push(a);
  }
  const disciplines = [...groups.values()]
    .map(g => ({
      name: g.name, start: minISO(g.starts), finish: maxISO(g.finishes),
      completion: barWeightedCompletion(g.members),
    }))
    .sort((a, b) => a.start.localeCompare(b.start));

  const milestones = delays.map(d => ({
    label: d.label, baselineDate: d.baselineDate, ipsDate: d.ipsDate,
    verdict: d.verdict, matched: d.matched,
  }));

  const allDates = [];
  for (const d of disciplines) { allDates.push(d.start, d.finish); }
  for (const m of milestones) { if (m.baselineDate) allDates.push(m.baselineDate); if (m.ipsDate) allDates.push(m.ipsDate); }
  if (commissioningISO) allDates.push(commissioningISO);
  const minD = minISO(allDates) || commissioningISO;
  const maxD = maxISO(allDates) || commissioningISO;

  const months = standard.completion_line_months_before || 9;
  const completionLineDate = commissioningISO
    ? toISO(addMonths(parseDate(commissioningISO), -months)) : null;

  return {
    disciplines, milestones, completionLineDate, commissioningDate: commissioningISO,
    dataDate: dataDate && dataDate >= minD && dataDate <= maxD ? dataDate : null,
    timeline: {
      minISO: minD, maxISO: maxD,
      minYear: Number(minD.slice(0, 4)), maxYear: Number(maxD.slice(0, 4)),
    },
  };
}

// 분야 막대 진척 채움용 기간가중 평균(0~100). render 전용(analyze와 동일 규칙).
function barWeightedCompletion(members) {
  let wsum = 0, csum = 0;
  for (const a of members) {
    if (a.completion == null) continue;
    const w = a.origDur != null && a.origDur > 0 ? a.origDur : 1;
    wsum += w; csum += w * a.completion;
  }
  return wsum ? Math.round(csum / wsum) : null;
}

// ─── SVG 바차트 ───
function barChartSVG(model) {
  const GUTTER = 170, RIGHT = 24, ROW_H = 24, TOP = 36, BAR_H = 12;
  const { minYear, maxYear } = model.timeline;
  const t0 = parseDate(`${minYear}-01-01`);
  const t1 = parseDate(`${maxYear}-12-31`);
  const span = Math.max(1, diffDays(t1, t0));
  const W = 980, plotW = W - GUTTER - RIGHT;
  const rows = model.disciplines.length + model.milestones.length;
  const H = TOP + rows * ROW_H + 56;

  const xFor = (iso) => GUTTER + (diffDays(parseDate(iso), t0) / span) * plotW;

  const out = [];
  out.push(`<svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMinYMin meet" font-family="Pretendard, sans-serif" font-size="11">`);

  // 연도 그리드 + 라벨
  for (let y = minYear; y <= maxYear; y++) {
    const x = xFor(`${y}-01-01`);
    out.push(`<line class="grid-line" x1="${x.toFixed(1)}" y1="${TOP - 6}" x2="${x.toFixed(1)}" y2="${H - 40}" stroke="#e3e6ea" stroke-width="1"/>`);
    out.push(`<text x="${x.toFixed(1)}" y="${TOP - 12}" fill="#8a9099">${y}</text>`);
  }

  let row = 0;
  // 분야 막대 (+ 진척 채움 오버레이)
  for (const d of model.disciplines) {
    const yMid = TOP + row * ROW_H + ROW_H / 2;
    const x1 = xFor(d.start), x2 = xFor(d.finish);
    const w = Math.max(2, x2 - x1);
    const y = (yMid - BAR_H / 2).toFixed(1);
    out.push(`<text x="8" y="${(yMid + 4).toFixed(1)}" fill="#3c3c46">${esc(d.name)}</text>`);
    // 계획 막대(옅은 보라) 위에 진척 비율만큼 진한 보라로 채운다.
    out.push(`<rect class="bar-ips" x="${x1.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${BAR_H}" rx="2" fill="#d9d4ff"/>`);
    if (d.completion != null) {
      const pw = w * Math.max(0, Math.min(100, d.completion)) / 100;
      if (pw > 0) out.push(`<rect class="bar-progress" x="${x1.toFixed(1)}" y="${y}" width="${pw.toFixed(1)}" height="${BAR_H}" rx="2" fill="#6d5efc"/>`);
      out.push(`<text x="${(x2 + 5).toFixed(1)}" y="${(yMid + 4).toFixed(1)}" fill="#8a9099">${d.completion}%</text>`);
    } else {
      // 진척 데이터가 없으면 계획 막대를 강조색 그대로 둔다(기존 표현 유지).
      out.push(`<rect class="bar-ips" x="${x1.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${BAR_H}" rx="2" fill="#6d5efc"/>`);
    }
    row++;
  }

  // 마일스톤: 표준 기준일(▼) vs IPS 계획일(●), 판정색으로
  const vColor = { delay: '#e5484d', early: '#2f9e6b', normal: '#8a9099', unmatched: '#c9ccd1' };
  for (const m of model.milestones) {
    const yMid = TOP + row * ROW_H + ROW_H / 2;
    out.push(`<text x="8" y="${(yMid + 4).toFixed(1)}" fill="#3c3c46">${esc(m.label)}</text>`);
    if (m.baselineDate) {
      const xb = xFor(m.baselineDate);
      out.push(`<path class="ms-baseline" d="M${xb.toFixed(1)},${(yMid - 6).toFixed(1)} l5,9 l-10,0 z" fill="#3c3c46"/>`);
    }
    if (m.matched && m.ipsDate) {
      const xi = xFor(m.ipsDate);
      const c = vColor[m.verdict] || '#8a9099';
      if (m.baselineDate) {
        const xb = xFor(m.baselineDate);
        out.push(`<line class="ms-link" x1="${xb.toFixed(1)}" y1="${yMid}" x2="${xi.toFixed(1)}" y2="${yMid}" stroke="${c}" stroke-width="1.5"/>`);
      }
      out.push(`<circle class="ms-ips" cx="${xi.toFixed(1)}" cy="${yMid}" r="5" fill="${c}"/>`);
    } else {
      const xb = m.baselineDate ? xFor(m.baselineDate) : GUTTER;
      out.push(`<text x="${(xb + 8).toFixed(1)}" y="${(yMid + 4).toFixed(1)}" fill="#c9ccd1">대응 공종 없음</text>`);
    }
    row++;
  }

  // 개통 9개월 전 완료선
  if (model.completionLineDate) {
    const x = xFor(model.completionLineDate);
    out.push(`<line class="completion-line" x1="${x.toFixed(1)}" y1="${TOP - 6}" x2="${x.toFixed(1)}" y2="${H - 40}" stroke="#e5484d" stroke-width="1.5" stroke-dasharray="5 4"/>`);
    out.push(`<text x="${(x + 4).toFixed(1)}" y="${H - 44}" fill="#e5484d">개통 9개월 전 완료선</text>`);
  }
  // 개통 목표일
  if (model.commissioningDate) {
    const x = xFor(model.commissioningDate);
    out.push(`<line class="commission-line" x1="${x.toFixed(1)}" y1="${TOP - 6}" x2="${x.toFixed(1)}" y2="${H - 40}" stroke="#3c3c46" stroke-width="1.5" stroke-dasharray="2 3"/>`);
    out.push(`<text x="${(x + 4).toFixed(1)}" y="${TOP - 12}" fill="#3c3c46">개통 목표일</text>`);
  }
  // 데이터일자(실적 기준선)
  if (model.dataDate) {
    const x = xFor(model.dataDate);
    out.push(`<line class="data-date-line" x1="${x.toFixed(1)}" y1="${TOP - 6}" x2="${x.toFixed(1)}" y2="${H - 40}" stroke="#6d5efc" stroke-width="1.5" stroke-dasharray="1 3"/>`);
    out.push(`<text x="${(x + 4).toFixed(1)}" y="${(TOP - 24).toFixed(1)}" fill="#6d5efc">데이터일자</text>`);
  }

  // 범례
  const ly = H - 18;
  out.push(`<rect x="8" y="${ly - 9}" width="12" height="12" fill="#d9d4ff" rx="2"/><rect x="8" y="${ly - 9}" width="6" height="12" fill="#6d5efc" rx="2"/><text x="24" y="${ly + 1}" fill="#3c3c46">IPS 계획 / 진척</text>`);
  out.push(`<path d="M150,${ly - 5} l5,9 l-10,0 z" fill="#3c3c46"/><text x="160" y="${ly + 1}" fill="#3c3c46">표준 기준일</text>`);
  out.push(`<circle cx="262" cy="${ly}" r="5" fill="#e5484d"/><text x="272" y="${ly + 1}" fill="#3c3c46">지연</text>`);
  out.push(`<circle cx="320" cy="${ly}" r="5" fill="#2f9e6b"/><text x="330" y="${ly + 1}" fill="#3c3c46">빠름/정상</text>`);
  out.push('</svg>');
  return out.join('');
}

// ─── DOM 렌더 (브라우저 전용) ───
const VERDICT_BADGE = {
  delay: ['지연', 'badge-delay'], early: ['빠름', 'badge-early'],
  normal: ['정상범위', 'badge-normal'], unmatched: ['매칭 불가', 'badge-muted'],
};
const LINE_LABEL = {
  hsr_new: '고속철도 신설', conv_new: '일반철도 신설', upgrade: '기존선 개량', hsr_link: '고속철도 연결선',
};
const STATUS_BADGE = {
  COMPLETED: ['완료', 'badge-early'], STARTED: ['진행', 'badge-normal'], NOTSTARTED: ['미착수', 'badge-muted'],
};
// 진척 상태/진척률을 한 칸으로
function progressCell(status, completion) {
  const pct = completion == null ? '' : ` <span class="muted">${completion}%</span>`;
  if (!status) return completion == null ? '—' : `${completion}%`;
  const [label, cls] = STATUS_BADGE[status] || ['—', 'badge-muted'];
  return `<span class="badge ${cls}">${label}</span>${pct}`;
}

function el(tag, attrs = {}, html) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v; else node.setAttribute(k, v);
  }
  if (html != null) node.innerHTML = html;
  return node;
}

function renderReport(container, report, activities, standard) {
  container.innerHTML = '';

  // 개통일 3종 비교 + 전체 진척 요약
  renderDateSummary(container, report);

  // 전제·한계 상시 고지
  const limits = [];
  if (report.commissioningAuto) limits.push(`개통 목표일(${report.commissioningDate})은 자동 추정값입니다. 틀리면 위 입력란에서 수정하세요.`);
  if (report.format === 'pdf') limits.push('PDF는 선후행이 없어 CP 재계산이 불가하며, 진척이 없는 계획(baseline) 기준입니다.');
  if (report.predictedCommissioning) limits.push(`전분야완료+시운전(${LINE_LABEL[report.lineType] || report.lineType}) 기준 예측 개통일: ${report.predictedCommissioning}.`);
  const sc = report.standardCommissioning;
  if (sc && sc.date) limits.push(`표준공정 개통예정일 ${sc.date}은 실적 반영·표준 인계간격 역산값입니다(매칭 ${sc.matchedCount}/${sc.totalCount} 마일스톤, 가장 늦은 관문 "${sc.drivingLabel}"이 결정). 표준 간격을 그대로 지켰을 때의 날짜입니다.`);
  else limits.push('표준공정 개통예정일은 매칭된 표준 마일스톤이 없어 산출하지 못했습니다(분야 키워드 매칭 실패).');
  if (report.progress && !report.progress.hasProgress) limits.push('이 파일에는 진척(실적) 데이터가 없어 진척률은 계획(baseline) 기준입니다.');
  container.appendChild(el('div', { class: 'note' }, limits.map(esc).join('<br>') || '분석 결과는 확인 필요 사항을 짚는 보조자료이며, 최종 판단은 담당자 몫입니다.'));

  // 섹션 1: 지연현황
  const s1 = section(container, '1. 표준공정 대비 지연현황');
  const t = el('table', { class: 'data' });
  t.innerHTML = `<thead><tr><th>표준 마일스톤</th><th>기준(개통 N개월 전)</th><th>표준 환산일</th><th>IPS 계획/실적일</th><th>상태·진척</th><th>차이</th><th>판정</th></tr></thead>`;
  const tb = el('tbody');
  for (const d of report.delays) {
    const [label, cls] = VERDICT_BADGE[d.verdict];
    const tr = el('tr');
    const dateCell = d.ipsDate
      ? `${esc(d.ipsDate)}${d.isActualFinish ? ' <span class="muted">(실적)</span>' : ''}`
      : '—';
    tr.innerHTML = `<td>${esc(d.label)}${d.matched && d.matchCount > 1 ? ` <span class="muted">(매칭 ${d.matchCount}건 중 최종)</span>` : ''}</td>`
      + `<td class="num">${d.monthsBefore}개월 전</td>`
      + `<td class="num">${esc(d.baselineDate)}</td>`
      + `<td class="num">${dateCell}</td>`
      + `<td>${d.matched ? progressCell(d.status, d.completion) : '—'}</td>`
      + `<td class="num">${formatDelta(d.diffDays, d.verdict)}</td>`
      + `<td><span class="badge ${cls}">${label}</span></td>`;
    tb.appendChild(tr);
  }
  t.appendChild(tb);
  s1.appendChild(t);

  // 섹션 2: CP
  const s2 = section(container, '2. CP (주공정선)');
  s2.appendChild(el('div', { class: 'note small' }, esc(report.cp.note)));
  if (report.cp.items.length) {
    const list = el('table', { class: 'data cp-table' });
    list.innerHTML = '<thead><tr><th>분야</th><th>시작</th><th>종료</th><th>기간(일)</th><th>진척률</th><th>묶인 액티비티</th></tr></thead>';
    const lb = el('tbody');
    report.cp.items.forEach((d, i) => {
      const detailId = `cp-detail-${i}`;
      const tr = el('tr');
      const expandable = d.members && d.members.length;
      tr.innerHTML = `<td>${esc(d.disciplineName)}</td>`
        + `<td class="num">${esc(d.start)}</td><td class="num">${esc(d.finish)}</td>`
        + `<td class="num">${d.spanDays == null ? '—' : d.spanDays}</td>`
        + `<td class="num">${d.completion == null ? '—' : d.completion + '%'}</td>`
        + `<td class="num">${expandable
          ? `<button type="button" class="cp-toggle" aria-expanded="false" aria-controls="${detailId}">${d.count}건 <span class="cp-caret">▸</span></button>`
          : `${d.count}건`}</td>`;
      lb.appendChild(tr);

      if (expandable) {
        const detailTr = el('tr', { class: 'cp-detail', id: detailId, hidden: 'hidden' });
        const td = el('td', { colspan: '6' });
        const inner = el('table', { class: 'data cp-detail-table' });
        inner.innerHTML = '<thead><tr><th>액티비티 ID</th><th>액티비티명</th><th>시작</th><th>종료</th><th>상태·진척</th><th>Total Float</th></tr></thead>';
        const ib = el('tbody');
        for (const m of d.members) {
          const mtr = el('tr');
          mtr.innerHTML = `<td>${esc(m.id)}</td><td>${esc(m.name)}</td>`
            + `<td class="num">${esc(m.start)}</td><td class="num">${esc(m.finish)}${m.isActualFinish ? ' <span class="muted">(실적)</span>' : ''}</td>`
            + `<td>${progressCell(m.status, m.completion)}</td>`
            + `<td class="num">${m.totalFloat == null ? '—' : m.totalFloat}</td>`;
          ib.appendChild(mtr);
        }
        inner.appendChild(ib);
        td.appendChild(inner);
        detailTr.appendChild(td);
        lb.appendChild(detailTr);

        const btn = tr.querySelector('.cp-toggle');
        btn.addEventListener('click', () => {
          const open = detailTr.hasAttribute('hidden');
          if (open) detailTr.removeAttribute('hidden'); else detailTr.setAttribute('hidden', 'hidden');
          btn.setAttribute('aria-expanded', String(open));
          btn.querySelector('.cp-caret').textContent = open ? '▾' : '▸';
        });
      }
    });
    list.appendChild(lb);
    s2.appendChild(list);
  }

  // 섹션 3: 바차트
  const s3 = section(container, '3. 바차트 (IPS 계획 + 표준 기준선)');
  const model = buildBarModel(activities, standard, report.commissioningDate, report.delays, report.dataDate);
  s3.appendChild(el('div', { class: 'chart' }, barChartSVG(model)));

  // 섹션 4: 오류점검
  const s4 = section(container, '4. 현 IPS의 문제점 (확인 필요 사항)');
  if (!report.errors.length) {
    s4.appendChild(el('div', { class: 'note' }, '자동 점검에서 두드러진 문제는 발견되지 않았습니다. 그래도 최종 판단은 담당자가 확인하세요.'));
  } else {
    const ul = el('ul', { class: 'errors' });
    for (const e of report.errors) {
      ul.appendChild(el('li', { class: `err err-${e.level}` }, esc(e.message)));
    }
    s4.appendChild(ul);
  }
}

// 개통일 3종 + 전체 진척을 한 줄 카드 묶음으로 보여준다.
function renderDateSummary(container, report) {
  const sc = report.standardCommissioning;
  const p = report.progress;
  const items = [
    { label: '개통 목표일', value: report.commissioningDate || '—',
      sub: report.commissioningAuto ? '자동 추정값' : '사용자 지정' },
    { label: '예측 개통일', value: report.predictedCommissioning || '—',
      sub: '전분야완료 + 시운전' },
    { label: '표준공정 개통예정일', value: (sc && sc.date) || '—',
      sub: sc && sc.date ? `실적 반영·표준 역산 (매칭 ${sc.matchedCount}/${sc.totalCount})` : '매칭 마일스톤 없음',
      accent: true },
  ];
  if (p && p.hasProgress) {
    items.push({ label: '전체 진척', value: p.overall == null ? '—' : `${p.overall}%`,
      sub: `완료 ${p.completed} · 진행 ${p.started} · 미착수 ${p.notStarted}` });
  }
  const wrap = el('div', { class: 'date-summary' });
  for (const it of items) {
    wrap.appendChild(el('div', { class: `ds-card${it.accent ? ' ds-accent' : ''}` },
      `<div class="ds-label">${esc(it.label)}</div>`
      + `<div class="ds-value num">${esc(it.value)}</div>`
      + `<div class="ds-sub">${esc(it.sub)}</div>`));
  }
  container.appendChild(wrap);
}

function section(container, title) {
  const sec = el('section', { class: 'report-section' });
  sec.appendChild(el('h2', {}, esc(title)));
  container.appendChild(sec);
  return sec;
}

if (typeof module === "object" && module.exports) module.exports = { formatDelta, buildBarModel, barChartSVG, renderReport };
