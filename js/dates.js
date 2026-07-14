// 날짜 산술 유틸 (순수 함수). 모든 날짜는 UTC 기준으로 다뤄 시간대 오차를 없앤다.
// 표준공정은 "개통 N개월 전" 상대기준이므로 월 단위 가감이 핵심이다.

// 'yyyy-mm-dd' → Date(UTC 자정)
function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

// Date → 'yyyy-mm-dd'
function toISO(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// n개월 가산(음수면 감산). 말일 오버플로는 그 달 말일로 클램프한다.
function addMonths(date, n) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const d = date.getUTCDate();
  const target = new Date(Date.UTC(y, m + n, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target;
}

// a - b 를 정수 일수로 반환
function diffDays(a, b) {
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

// iso 문자열 배열의 최대/최소. 빈 배열은 null.
function maxISO(isoArr) {
  if (!isoArr || isoArr.length === 0) return null;
  return isoArr.reduce((mx, s) => (s > mx ? s : mx));
}

function minISO(isoArr) {
  if (!isoArr || isoArr.length === 0) return null;
  return isoArr.reduce((mn, s) => (s < mn ? s : mn));
}

// node 테스트용 내보내기 (브라우저 classic 스크립트에선 함수가 전역에 노출됨)
if (typeof module === "object" && module.exports) module.exports = { parseDate, toISO, addMonths, diffDays, maxISO, minISO };
