# KR Smart Scheduler — IPS 분석 로컬 웹앱 설계

작성일: 2026-06-28
상태: 승인됨 (사용자 승인 2026-06-28)

## 목적

특정 철도건설사업의 IPS(관리기준공정표)를 업로드하면 국가철도공단 「IPS Activity
구성표준」과 비교해 분석보고서 4섹션(지연현황 / CP / 바차트 / 오류점검)을 한 화면에
출력하는 로컬 전용 웹앱. 상위 기준은 `CLAUDE.md`이며 본 문서는 그 구현 설계다.

## 핵심 제약 (CLAUDE.md 2·3장)

- 순수 HTML + CSS + 바닐라 JS(ES 모듈). 빌드도구·프레임워크·번들러·서버 없음.
- `index.html`을 브라우저에서 직접 열어 동작. 업로드는 `<input type="file">` + FileReader.
- 인터넷 연결 없이 완전 동작. CDN 금지. 라이브러리는 `lib/`에 로컬 포함.
- localStorage/sessionStorage 미사용. 상태는 메모리(JS 변수)에만.
- 표준 수치는 코드에 하드코딩하지 않고 `config/standard.json`에서만 읽는다.
- 입력 우선순위: XER/XLSX(선후행·Total Float 직접 읽음) 1순위, PDF(한계 고지) 보조.

## 가용 자료 (구현·테스트 기반)

- `C:\Users\luckey52\Downloads\대구산업선(314)_IPS(Rev.1.0, 수시개정)_'26.3월.pdf`
  — 사용자의 실제 IPS PDF (검증용).
- `C:\Users\luckey52\Downloads\ips_full.json` — 위 PDF에서 추출한 구조화 데이터
  (tasks 1,601건, dataDate 2026-03-31). **테스트 픽스처**로 사용.
- `C:\Users\luckey52\Downloads\parse_ips.py` — PDF 행 파싱 정규식 참고 원본.
- 기존 `standard_process.yaml`(git 이력) — `config/standard.json` 이식 원본.

## 폴더 구조

```
index.html              업로드 + 능력고지 + 개통일·노선유형 입력 + 보고서 4섹션
css/style.css           단일 밝은테마, tabular 숫자
js/main.js              흐름 제어(업로드→감지→파싱→능력고지→분석→렌더), 입력변경 시 재계산
js/detect.js            확장자+내용 자동판별, 형식별 능력표 생성
js/parser-xer.js        XER(탭구분 텍스트) 파서 — 라이브러리 불필요
js/parser-xlsx.js       XLSX 파서 — SheetJS(lib/)
js/parser-pdf.js        PDF 파서 — pdf.js(lib/): 텍스트 행 정규식 + 전체튜플 dedup + 임계색 best-effort
js/analyze.js           환산·매칭·지연판정·CP·오류점검 (순수 함수)
js/render.js            4섹션 렌더 + SVG 바차트
config/standard.json    표준 기준값 (편집 대상)
lib/                    pdfjs, sheetjs (로컬 벤더링)
tests/                  node --test 순수로직 검증 + ips_full.json 픽스처
```

CLAUDE.md 4장 권장구조 대비 추가: `parser-xer.js`(XER 1순위 입력 분리), `detect.js`
(자동판별 책임 분리). 나머지 파일·역할은 명세 그대로.

## 데이터 모델 (파싱 결과 공통형식)

형식이 XER/XLSX/PDF 무엇이든 파싱 후 아래 공통 구조로 변환해 analyze에 넘긴다.

```
Activity {
  id              액티비티 ID (없으면 합성)
  name            액티비티명
  discipline      분야 코드 (예 111 노반)
  disciplineName  분야명
  start           시작일 (ISO yyyy-mm-dd)
  finish          종료일 (ISO)
  origDur         Original Duration (일)
  remDur          Remaining Duration (일)
  isCritical      임계 여부 (XER/XLSX: TF=0, PDF: 임계색)
  totalFloat      Total Float (XER/XLSX, PDF는 null)
  isMilestone     0일 마일스톤 여부
  hasConstraint   시작 강제제약 여부 (PDF '*' / XER 제약플래그)
  completion      진척률(%) — 없으면 null
  status          COMPLETED / STARTED / NOTSTARTED / null
}
```

추가 메타: `dataDate`(데이터일자), 파싱 출처 형식, 능력표.

## 능력 고지 (CLAUDE.md 2.1) — 분석 시작 전 표시

| 형식 | 선후행 | Total Float | 임계판정 | 실적/진척 |
|------|--------|-------------|----------|-----------|
| XER/XLSX | 있음 | 있음 | TF=0 도출 | 있으면 반영 |
| PDF | 없음 | 없음 | 임계색 추출만 | 없음(baseline) |

분석 결과 전반에 한계 문구 상시 노출: "실적 없는 계획 기준 / 개통일 자동추정값 /
PDF는 CP 재계산 불가".

## 개통 목표일 + 노선유형 (CLAUDE.md 2.2)

- 개통 목표일 자동추정: "개통·사용개시·준공" 키워드 액티비티 종료일, 없으면 전체 max finish.
  입력란을 자동으로 채우고 "자동 추정값"임을 명시.
- 노선유형 셀렉터 → 시운전일수 결정: 고속신설 285 / 일반신설 245 / 개량 215 / 고속연결 215(일).
- 개통일 또는 노선유형 변경 시 전체 분석 즉시 재계산.

## 분석 로직 (CLAUDE.md 5장)

### 5.2 표준공정 대비 지연현황
1. standard.json 각 마일스톤: `기준일 = 개통목표일 − months_before(개월)`.
2. IPS 액티비티를 `match_keywords`로 매칭(단순 키워드 사전, 퍼지매칭 금지).
3. `(IPS 계획일 − 기준일)`을 일수로 계산. 양수=지연, 음수=빠름.
4. ±tolerance(기본 30일, milestone별 tolerance_months×30) 내는 "정상범위" 표기.
5. 매칭 실패는 "대응 공종 없음"으로 표에 남김(숨기지 않음).
6. 부가: standard_durations_months 대비 분야 공기(분야 min~max span) 비교 표기.

### 5.3 CP (주공정선)
- XER/XLSX: `totalFloat == 0` 액티비티를 임계로 보고 시작일순 경로 제시.
- PDF: 임계색(빨강 계열) 추출 성공 시 제시 + "문서에 표시된 계획상 CP이며 Float
  재계산이 아님" 명시. 추출 실패 시 **추측하지 않고** "임계표시를 추출하지 못함" 안내.
- 분야 대표구간 위주로 요약(세부 30~60일 액티비티는 묶거나 제외).

### 5.4 바차트
- SVG 직접 렌더. 가로축 연단위 타임라인(개통 목표일 포함).
- 1,601건 규모 → **분야 단위 집약막대**(분야별 min start~max finish) + 주요
  마일스톤 마커. 공종별 2단: 위=IPS 계획, 아래=표준 환산 기준선.
- 개통 9개월 전 완료선을 수직 점선으로 표시. 임계·마일스톤 색구분 + 범례.

### 5.5 IPS 문제점(오류) 자동 점검 — "확인 필요 사항"으로 제시(단정 금지)
- 실적 미반영: origDur==remDur가 전 구간 동일 → "진척 미입력(계획 only)".
- 데이터일자 정체: dataDate가 과거인데 지난 작업이 잔여로 남음.
- 제약일 과다: `hasConstraint` 액티비티가 많으면 "제약이 만든 가짜 CP 가능성".
- 종료일 불수렴: 후단 공종 종료일이 개통 마일스톤 한 점으로 수렴하지 않음.
- 0일 마일스톤 선후행 누락: 기간 0 인계 마일스톤에 선후행 없음(XER만 점검 가능).
- 표준 위반: 핵심 인계기준(개통 24개월전 노반인계, 9개월전 시스템완료 등) 초과 공종.

## config/standard.json (yaml 이식)

```
{
  "commissioning_days": { "hsr_new":285, "conv_new":245, "upgrade":215, "hsr_link":215 },
  "standard_durations_months": { "roadbed":60, "track":20, "catenary":24,
    "power_substation":30, "power_distribution":24, "telecom":18 },
  "completion_line_months_before": 9,
  "milestones": [ { key, label, months_before, tolerance_months, weight, match_keywords[] }, ... ],
  "disciplines": { "<code>": { "name", "keywords":[...] }, ... }
}
```

milestones는 기존 yaml의 9개 항목(노반인계 24M, 궤도→신호 14M, 건축→시스템 18M,
전차선/송변전 가압 10M, 배전 11M, 신호/통신 완료 9M, 전분야완료 9M)을 그대로 이식.
disciplines는 parse_ips.py의 코드 사전(110 총괄 / 111 노반 / 113 정거장·건축 /
114 궤도 / 115 전력·전차선 / 116 신호·통신 등) + 매칭 키워드로 구성.

## 파서 세부

### parser-pdf.js (pdf.js)
1. pdf.js로 페이지별 텍스트 아이템 추출 → y좌표로 그룹핑해 행 재구성.
2. 행 정규식(parse_ips.py 기준):
   `^(314[A-Z0-9]{6,})\s+(.*?)\s+(\d{2}-\d{2}-\d{2})(\*?)\s+(\d{2}-\d{2}-\d{2})\s+(\d+)\s+(\d+)\s+([\d,]+)(?:\s+(.*))?$`
   — `*` 캡처 = hasConstraint.
3. **전체튜플 dedup** `(id+name+start+finish)` (ID는 고유키 아님 — 메모리 함정).
4. 임계색: getOperatorList로 막대 fill 색 파싱 시도(best-effort). 실패 허용.
5. dataDate는 문서/사용자 입력. baseline이라 origDur==remDur, completion 계산은
   dataDate 대비(완료/진행/미착수).

### parser-xer.js
- 탭구분 텍스트. `%T`(테이블)·`%F`(필드)·`%R`(행) 구조 파싱. TASK·TASKPRED·PROJECT
  테이블에서 Activity·선후행·TF·제약 추출. 라이브러리 불필요.

### parser-xlsx.js
- SheetJS로 시트→행 배열. 헤더 매핑으로 Activity 필드 추출.

## 오류·빈 결과 처리 (CLAUDE.md 7장)

- 파싱 실패/매칭 실패를 정상 흐름으로. 빈·부분 결과를 깨지지 않게 렌더.
- 매칭 불가는 추측 대신 "매칭 불가"로 표시하고 사용자에게 안내.

## 디자인 (CLAUDE.md 6장)

- 밝은 단일 테마. 강조색 1개(임계/지연), 나머지 무채색. 의미 없는 색 순환 금지.
- 표·차트 중심, 장식 최소. 숫자는 tabular 정렬. AI 티 문구·이모지 남용 금지.
- 실무 용어 유지("개통 24개월 전 인계", "Total Float", "임계 구간").

## 테스트 전략

- 순수 로직(analyze·detect·parser-xer 순수함수·standard 로더)은 `node --test`로
  ES 모듈 직접 검증. `ips_full.json`을 실데이터 픽스처로 사용. TDD로 작성.
- pdf.js/SheetJS 통합은 빌드 불가 → 실제 PDF로 헤드리스/브라우저 수동 검증
  (verify/run 스킬). node 기본 러너만 사용하며 번들러는 도입하지 않는다.

## 한계 (명시)

- PDF는 선후행 부재 → CP는 임계색 추출 수준, Float 재계산 불가.
- 개통 목표일은 자동 추정값 — 틀리면 전체 비교가 어긋남(사용자 수정 가능).
- 임계색 추출은 PDF 렌더 방식에 의존하는 best-effort. 실패 시 명시적 안내.
- 매칭은 키워드 사전 기반 — 표현이 다르면 매칭 불가로 표기(추측하지 않음).

## 비범위 (YAGNI)

기존(삭제된) 구현의 대책 카탈로그·What-if 시뮬레이션·최소대책 추천은 본 명세 4섹션
범위 밖이므로 구현하지 않는다.
