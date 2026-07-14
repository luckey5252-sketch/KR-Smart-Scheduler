// PDF(간트차트 출력물) 파서.
// - parsePdfText: 추출된 텍스트 → Activity[] (순수 함수, 테스트 대상)
// - extractPdfActivities: pdf.js로 PDF에서 텍스트를 뽑아 parsePdfText에 넘김 (브라우저 전용)
//
// 한계(CLAUDE.md 2.1/5.3): PDF에는 선후행 관계가 없어 Total Float 재계산이 불가하고,
// 진척(실적)도 담기지 않는다(보통 baseline). 임계(CP)는 문서 표시색 추출에 의존한다.
// node/브라우저 양용: node에선 require로 가져오고, 브라우저(file://)에선 앞서 로드된
// dates.js가 전역에 노출한 함수를 그대로 쓴다(var로 선언해 전역 함수와 충돌하지 않게 한다).
if (typeof require === 'function') { var { parseDate } = require('./dates.js'); }

// P6 간트 출력의 한 행:
//   <ID> <이름...> <YY-MM-DD>[*] <YY-MM-DD> <원기간> <잔여기간> <비용,>  [간트라벨]
// '*' = 시작 강제제약 마커. 마지막 라벨/비용은 옵션.
const ROW = /^([A-Za-z0-9]{5,})\s+(.*?)\s+(\d{2}-\d{2}-\d{2})(\*?)\s+(\d{2}-\d{2}-\d{2})\s+(\d+)\s+(\d+)\s+([\d,]+)(?:\s+(.*))?$/;

// "남광토건(주)(다온기술)" 같은 시공사/OBS 꼬리표 제거(공백구분 마지막 토큰에 (주)/㈜/주식회사 포함 시).
const OBS_TAIL = /\s+\S*(?:\(주\)|㈜|주식회사)\S*$/;

function cleanName(rawName, ganttLabel) {
  let name = (ganttLabel && ganttLabel.trim()) ? ganttLabel.trim() : rawName.trim();
  name = name.replace(OBS_TAIL, '').trim();
  return name;
}

function deriveStatus(startISO, finishISO, dataDateISO) {
  if (!dataDateISO) return null;
  const s = parseDate(startISO), f = parseDate(finishISO), dd = parseDate(dataDateISO);
  if (f <= dd) return 'COMPLETED';
  if (s <= dd && dd < f) return 'STARTED';
  return 'NOTSTARTED';
}

// 텍스트(라인 \n 구분) → { activities, dataDate }
function parsePdfText(text, opts = {}) {
  const { dataDate = null, disciplines = {} } = opts;
  const seen = new Set();
  const activities = [];

  for (const rawLine of String(text).split('\n')) {
    const line = rawLine.trim();
    const m = ROW.exec(line);
    if (!m) continue;
    const [, id, rawName, startStr, star, finishStr, od, rd, , gantt] = m;

    const start = `${2000 + Number(startStr.slice(0, 2))}-${startStr.slice(3, 5)}-${startStr.slice(6, 8)}`;
    const finish = `${2000 + Number(finishStr.slice(0, 2))}-${finishStr.slice(3, 5)}-${finishStr.slice(6, 8)}`;
    const name = cleanName(rawName, gantt);

    // ID는 고유키가 아니다 → (id+이름+시작+종료) 전체 튜플로 dedup (메모리 함정).
    const key = `${id}|${name}|${start}|${finish}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const origDur = Number(od);
    const remDur = Number(rd);
    const code = id.length >= 6 ? id.slice(3, 6) : '';
    activities.push({
      id,
      name,
      discipline: code,
      disciplineName: disciplines[code] || code || '기타',
      start,
      finish,
      origDur,
      remDur,
      isCritical: false,            // PDF: 임계색 추출 전까지 false
      totalFloat: null,             // PDF: Float 재계산 불가
      isMilestone: origDur === 0 || start === finish,
      hasConstraint: star === '*',
      completion: null,             // PDF: 실제 진척률 없음
      isActualFinish: false,        // PDF: 계획/실적 종료일 구분 불가
      status: deriveStatus(start, finish, dataDate),
    });
  }

  return { activities, dataDate };
}

// ─── 브라우저 전용: pdf.js로 PDF에서 텍스트 추출 후 parsePdfText 호출 ───
// pdfjsLib·pdfjsWorker는 index.html에서 lib/pdf.min.js, lib/pdf.worker.min.js로 로드돼 있어야 한다.
async function extractPdfActivities(arrayBuffer, opts = {}) {
  const pdfjsLib = globalThis.pdfjsLib;
  if (!pdfjsLib) throw new Error('pdf.js 라이브러리를 찾을 수 없습니다 (lib/pdf.min.js).');

  // file://에서는 Web Worker가 null-origin으로 막혀 getDocument가 멈춘다.
  // 워커 코드를 미리 로드(window.pdfjsWorker)해 두고, 파싱 동안 Worker를 꺼서
  // pdf.js가 메인스레드(fake worker)로 동작하게 한다. http로 열면 워커를 그대로 쓴다.
  const onFile = (typeof location !== 'undefined' && location.protocol === 'file:');
  let savedWorker;
  if (onFile && typeof globalThis.Worker !== 'undefined') {
    savedWorker = globalThis.Worker;
    globalThis.Worker = undefined;
  }
  try {
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const lines = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      lines.push(...reconstructLines(content.items));
    }
    const result = parsePdfText(lines.join('\n'), opts);
    result.pageCount = pdf.numPages;
    return result;
  } finally {
    if (savedWorker) globalThis.Worker = savedWorker;
  }
}

// pdf.js 텍스트 아이템(좌표 포함)을 한 줄씩 재구성한다.
// 회전(90°/270°)된 페이지(철도 간트 출력물에서 흔함)도 처리한다:
// transform [a,b,c,d,e,f]에서 a의 절대값이 b보다 크면 가로글(줄=y, 자간=x),
// 아니면 세로/회전글(줄=x, 자간=y)로 보고 줄을 묶는다.
function reconstructLines(items) {
  const rows = new Map(); // lineKey → [{pos, str}]
  for (const it of items) {
    if (!it.str) continue;
    const t = it.transform;
    const horizontal = Math.abs(t[0]) >= Math.abs(t[1]);
    const lineKey = Math.round(horizontal ? t[5] : t[4]); // 줄을 가르는 축
    const inlinePos = horizontal ? t[4] : t[5];           // 줄 안에서의 위치
    let bucket = null;
    for (const key of rows.keys()) {
      if (Math.abs(key - lineKey) <= 2) { bucket = key; break; } // 같은 줄 허용오차 ±2pt
    }
    if (bucket === null) { bucket = lineKey; rows.set(lineKey, []); }
    rows.get(bucket).push({ pos: inlinePos, str: it.str });
  }
  // 줄은 읽기순(키 오름차순), 각 줄 안은 자간 위치 오름차순으로 정렬해 합친다.
  return [...rows.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, parts]) => parts.sort((a, b) => a.pos - b.pos).map(p => p.str).join(' ').replace(/\s+/g, ' ').trim());
}

if (typeof module === "object" && module.exports) module.exports = { parsePdfText, extractPdfActivities };
