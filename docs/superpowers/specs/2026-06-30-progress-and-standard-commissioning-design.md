# 실적 반영 + 표준공정 개통예정일 설계

작성일: 2026-06-30

## 배경

실적(진척)이 반영된 IPS 파일을 업로드했을 때, (1) 각 분석항목에 현재까지의 실적을 함께
보여주고, (2) 그 실적을 감안해 표준공정 기준으로 역산한 **표준공정 개통예정일**을 별도로 표기한다.

기존에 존재하던 날짜 개념과의 구분:

- **개통 목표일**: 사용자 입력값(없으면 IPS 마지막 액티비티로 자동 추정). 모든 표준 환산의 기준.
- **예측 개통일**(기존 `predictedCommissioning`): 사전점검(전분야완료) 종료일 + 노선유형별 시운전일수.
  IPS 계획 기준.
- **표준공정 개통예정일**(신규): 실적 반영, 표준 인계간격(개통 N개월 전)을 실제 달성일에 역산한 값.

## 1. 파서: 실적 필드 보강

### parser-xer.js
- 시작/종료를 실적 우선으로 읽는다.
  - `start = act_start_date || target_start_date || early_start_date`
  - `finish = act_end_date || target_end_date || early_end_date`
- `completion`(0~100): `phys_complete_pct`를 정규화(값이 0~1 범위면 ×100), 없으면
  `origDur`이 있을 때 `round((origDur - remDur) / origDur * 100)`, 둘 다 불가면 `null`. 0~100로 clamp.
- `isActualFinish`: `act_end_date`가 있으면 `true`(실적 종료일 표기용).
- `status`는 기존 유지(COMPLETED/STARTED/NOTSTARTED).

### parser-xlsx.js
- '% complete / 진척 / 완료율' 류 컬럼이 있으면 `completion`에 채운다. 없으면 `null`(현행 유지).

### parser-pdf.js
- 진척 데이터 없음 → `completion: null`, `isActualFinish: false` 유지.

## 2. 표준공정 개통예정일 (analyze.js)

`standardCommissioning(delays, standard)`:
- `computeDelays`가 만든 행(마일스톤별 binding 액티비티 / finish / months_before 보유)을 입력으로 받는다.
- 매칭된 마일스톤마다 `impliedOpening = addMonths(parseDate(binding.finish), +months_before)`.
  - `binding.finish`는 파서에서 이미 실적 우선으로 채워져 있으므로 실적이 반영된다.
- **결과 = 매칭 마일스톤들의 impliedOpening 중 가장 늦은 값**(가장 늦은 관문이 개통을 결정).
- 반환: `{ date, drivingKey, drivingLabel, matchedCount, totalCount }`. 매칭 0이면 `date: null`.

`analyzeAll`:
- `standardCommissioning` 필드 추가.
- `delays` 각 행에 binding 액티비티의 `status / completion / isActualFinish`를 부가한다.

## 3. 각 분석항목 실적 반영 (render.js)

- **섹션1 지연현황**: '상태'·'진척률' 열 추가. IPS 계획일이 실적이면 "(실적)" 표기.
- **섹션2 CP**: 세그먼트 표에 '진척률' 열(기간가중 평균 completion). 펼침 상세에 멤버별 상태/진척률.
- **섹션3 바차트**: IPS 계획 막대에 진척 채움 오버레이(completion 비율) + 데이터일자 수직선.
  `buildBarModel`에 분야별 기간가중 completion을 추가. 색값은 render.js 인라인 관리(CLAUDE.md 6장).
- 상단 note에 한계 고지: "표준공정 개통예정일은 매칭된 마일스톤 N/M개 기준, 가장 늦은 관문이 결정 /
  진척률은 파일에 실적이 있을 때만".

## 4. 표시 위치

- **표준공정 개통예정일**을 상단 note + 설정 패널의 개통 목표일 옆 읽기전용으로 표기.
  기존 예측 개통일과 나란히 두어 세 날짜의 의미 차이를 분명히 한다.

## 한계

- 표준공정 개통예정일은 "표준 인계간격을 그대로 지켰을 때"의 날짜다. 현재 IPS 인계가 표준보다
  늦으면 목표일보다 뒤로 밀려 "표준대로면 개통이 이만큼 늦어진다"를 보여준다.
- 매칭된 마일스톤이 일부뿐이면 부분적 추정이다(매칭 수를 함께 표기).
- PDF·실적 없는 파일에서는 진척률 열이 "—"로, 표준공정 개통예정일은 계획일 기준으로 계산된다.

## 테스트

- `standardCommissioning`: 실적일+N개월 max 검증, 미매칭 제외, null 케이스.
- 파서 `completion` 정규화(0~1, 0~100, 듀레이션 폴백), `isActualFinish`.
- 기존 회귀(37) 유지.
