// 흐름 제어: 업로드 → 형식감지 → 파싱 → 능력고지 → 분석 → 렌더.
// 개통 목표일/노선유형/데이터일자 변경 시 즉시 재분석한다. 상태는 메모리에만 둔다.
// classic 스크립트로 동작(file:// 직접 열기 지원). 의존 함수·STANDARD는 앞서 로드된
// 스크립트가 전역에 노출한 것을 그대로 사용한다(index.html의 <script> 로드 순서 참고).

// pdf.js 워커 경로(로컬)
if (globalThis.pdfjsLib) {
  globalThis.pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
}

const $ = (id) => document.getElementById(id);

const state = {
  standard: null,
  parsed: null,           // { activities, relations, dataDate, format }
  userSetCommissioning: false,
};


function decodeText(buffer) {
  let text = new TextDecoder('utf-8').decode(buffer);
  if (text.includes('�')) {
    try { text = new TextDecoder('euc-kr').decode(buffer); } catch { /* keep utf-8 */ }
  }
  return text;
}

function readHead(buffer, n = 8) {
  const bytes = new Uint8Array(buffer, 0, Math.min(n, buffer.byteLength));
  return String.fromCharCode(...bytes);
}

function showCapability(format) {
  const cap = capabilityReport(format);
  const yn = (b) => b ? '<span class="cap-yes">읽음</span>' : '<span class="cap-no">읽을 수 없음</span>';
  const critical = { tf0: 'Float=0 도출', color: '임계색 추출만', none: '불가' }[cap.criticalMethod];
  const box = $('capability');
  box.innerHTML = `<table>
    <tr><th>선후행 관계</th><td>${yn(cap.relationships)}</td><th>Total Float</th><td>${yn(cap.totalFloat)}</td></tr>
    <tr><th>임계(CP) 판정</th><td>${critical}</td><th>진척(실적)</th><td>${yn(cap.progress)}</td></tr>
  </table><div class="cap-notes">${cap.notes.map(n => '· ' + n).join('<br>')}</div>`;
  box.classList.remove('hidden');
}

async function handleFile(file) {
  $('file-status').textContent = '파일을 읽는 중…';
  const buffer = await file.arrayBuffer();
  const format = detectFormat(file.name, readHead(buffer));

  if (format === 'unknown') {
    $('file-status').textContent = '지원하지 않는 형식입니다. XER, XLSX, PDF 파일을 올려주세요.';
    return;
  }
  showCapability(format);
  $('file-status').textContent = `${file.name} (${format.toUpperCase()}) 분석 중…`;

  try {
    const opts = { disciplines: state.standard.disciplines };
    let parsed;
    if (format === 'xer') {
      parsed = parseXer(decodeText(buffer), opts);
    } else if (format === 'xlsx') {
      parsed = await parseXlsx(buffer, opts);
    } else {
      parsed = await extractPdfActivities(buffer, { ...opts, dataDate: $('data-date').value || null });
    }
    parsed.format = format;
    parsed.relations = parsed.relations || [];
    state.parsed = parsed;

    if (!parsed.activities.length) {
      $('file-status').textContent = '액티비티를 추출하지 못했습니다. 파일 형식·내용을 확인해 주세요.';
      return;
    }
    $('file-status').textContent = `${file.name} — 액티비티 ${parsed.activities.length}건 추출 완료.`;

    // 개통 목표일 자동추정 채우기 + 데이터일자
    state.userSetCommissioning = false;
    if (parsed.dataDate && !$('data-date').value) $('data-date').value = parsed.dataDate;

    $('settings-panel').classList.remove('hidden');
    $('report-panel').classList.remove('hidden');
    runAnalysis();
  } catch (err) {
    console.error(err);
    $('file-status').textContent = '분석 중 오류가 발생했습니다: ' + err.message;
  }
}

function runAnalysis() {
  const { parsed, standard } = state;
  if (!parsed) return;
  const commissioningDate = state.userSetCommissioning && $('commissioning-date').value
    ? $('commissioning-date').value : null;

  const report = analyzeAll(parsed.activities, {
    format: parsed.format,
    standard,
    dataDate: $('data-date').value || parsed.dataDate || null,
    lineType: $('line-type').value,
    commissioningDate,
    relations: parsed.relations,
  });

  // 자동추정값을 입력란에 반영(사용자가 아직 안 건드린 경우)
  if (!state.userSetCommissioning) {
    $('commissioning-date').value = report.commissioningDate;
    $('commissioning-hint').textContent = '자동 추정값입니다. 틀리면 수정하세요.';
  } else {
    $('commissioning-hint').textContent = '사용자 지정값.';
  }

  renderReport($('report'), report, parsed.activities, standard);
}

function init() {
  $('file-input').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) handleFile(f);
  });
  $('commissioning-date').addEventListener('change', () => {
    state.userSetCommissioning = true;
    runAnalysis();
  });
  $('line-type').addEventListener('change', runAnalysis);
  $('data-date').addEventListener('change', runAnalysis);
}

state.standard = STANDARD;
init();
