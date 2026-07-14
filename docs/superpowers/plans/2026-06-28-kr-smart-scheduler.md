# KR Smart Scheduler 구현 계획

> 스펙: `docs/superpowers/specs/2026-06-28-kr-smart-scheduler-design.md`

**목표:** IPS(XER/XLSX/PDF) 업로드 → 표준 대비 분석보고서 4섹션 출력하는 순수 바닐라 JS 로컬 웹앱.

**제약(전역):** 순수 HTML/CSS/ES모듈, 빌드도구·서버·CDN·브라우저저장소 없음. 표준값은 `config/standard.json`에서만. 테스트는 `node --test`(번들러 없음).

## 파일 구조
- `index.html` 진입점(업로드/능력고지/개통일·노선입력/보고서)
- `css/style.css` 단일 밝은테마
- `js/dates.js` 날짜 산술(순수)
- `js/detect.js` 형식 자동판별 + 능력표
- `js/parser-xer.js` XER 파서
- `js/parser-xlsx.js` XLSX(SheetJS) 매핑
- `js/parser-pdf.js` PDF(pdf.js) 추출 + 순수 행파서
- `js/analyze.js` 환산/매칭/지연/CP/오류(순수)
- `js/render.js` 4섹션 + SVG 바차트
- `js/main.js` 흐름 제어/재계산
- `config/standard.json` 표준 기준값
- `lib/` pdf.js, sheetjs 로컬 벤더링
- `tests/` node --test + `fixtures/ips_full.json`

## 작업 순서 (TDD, 각 작업 후 테스트 통과 확인)
1. 스캐폴드: 폴더, package.json(type module, test script), .gitignore, config/standard.json, tests/fixtures/ips_full.json 복사
2. `js/dates.js` — parseDate/addMonths/diffDays/toISO/maxDate
3. `js/detect.js` — detectFormat/capabilityReport
4. `js/parser-xer.js` — parseXer(%T/%F/%R → activities+relations+TF+제약)
5. `js/parser-pdf.js` — parsePdfText(순수 행정규식+전체튜플 dedup+제약'*') / extractPdf(pdf.js)
6. `js/parser-xlsx.js` — rowsToActivities / parseXlsx
7. `js/analyze.js` — inferCommissioningDate / computeDelays(5.2)
8. `js/analyze.js` — computeCP(5.3)
9. `js/analyze.js` — checkErrors(5.5)
10. `js/render.js` — buildBarModel + barChartSVG + renderReport(4섹션)
11. `index.html` + `css/style.css` + `js/main.js` 배선
12. `lib/` pdf.js·SheetJS 벤더링
13. 실제 대구산업선 PDF로 브라우저 검증

상세 함수 시그니처는 스펙 문서와 각 모듈 구현을 기준으로 한다.
