// 업로드 파일의 형식을 확장자 + 내용으로 자동 판별하고,
// 형식별로 "무엇을 읽을 수 있고 무엇은 읽을 수 없는지" 능력표를 만든다. (CLAUDE.md 2.1)

// name: 파일명, head: 파일 앞부분 문자열(텍스트) 또는 바이트 시그니처
function detectFormat(name, head) {
  const lower = (name || '').toLowerCase();
  if (lower.endsWith('.xer')) return 'xer';
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'xlsx';
  if (lower.endsWith('.pdf')) return 'pdf';

  const h = head || '';
  if (h.startsWith('ERMHDR')) return 'xer';
  if (h.startsWith('%PDF')) return 'pdf';
  if (h.startsWith('PK')) return 'xlsx'; // xlsx = zip
  return 'unknown';
}

// 형식별 추출 가능 범위. 분석 시작 전에 사용자에게 보여 과신을 막는다.
function capabilityReport(format) {
  switch (format) {
    case 'xer':
    case 'xlsx':
      return {
        format,
        relationships: true,
        totalFloat: true,
        criticalMethod: 'tf0', // Total Float=0 으로 임계 도출
        progress: true,
        notes: [
          '선후행 관계와 Total Float을 직접 읽어 CP·오류 분석이 정확합니다.',
          '진척(실적)이 입력돼 있으면 반영합니다. 없으면 계획 기준으로 봅니다.',
        ],
      };
    case 'pdf':
      return {
        format,
        relationships: false,
        totalFloat: false,
        criticalMethod: 'color', // 문서에 표시된 임계색 추출만 가능
        progress: false,
        notes: [
          'PDF에는 선후행 관계가 없어 CP는 문서에 표시된 임계색 추출 수준이며, Float 재계산은 불가합니다.',
          '간트차트 출력물은 보통 baseline(계획)이라 진척이 없습니다.',
        ],
      };
    default:
      return {
        format: 'unknown',
        relationships: false,
        totalFloat: false,
        criticalMethod: 'none',
        progress: false,
        notes: ['지원하지 않는 형식입니다. XER, XLSX, PDF 파일을 올려주세요.'],
      };
  }
}

if (typeof module === "object" && module.exports) module.exports = { detectFormat, capabilityReport };
