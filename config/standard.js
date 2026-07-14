// 표준 기준값 원본 (국가철도공단 IPS Activity 구성표준). 표준 개정 시 이 파일만 수정한다.
// 서버 없이 file://로 열어도 동작하도록 JSON이 아닌 ES 모듈로 둔다(fetch 불필요).
const STANDARD =
{
  "_comment": "국가철도공단 IPS Activity 구성표준 기준값. 표준 개정 시 이 파일만 수정한다. 모든 일정은 개통일 역산(개통 N개월 전).",
  "_source": "별표 3-1 IPS Activity 구성표준 (KR PM관리단 2025.10) + 고속철도 표준공정 Guide Book",

  "commissioning_days": {
    "_comment": "노선유형별 종합시험운행 일수(개통일 = 전분야완료 + 이 일수).",
    "hsr_new": { "label": "고속철도 신설", "days": 285 },
    "conv_new": { "label": "일반철도 신설", "days": 245 },
    "upgrade": { "label": "기존선 개량", "days": 215 },
    "hsr_link": { "label": "고속철도 연결선", "days": 215 }
  },

  "completion_line_months_before": 9,

  "standard_durations_months": {
    "_comment": "분야별 표준공기(개월). 분야명 키워드로 IPS 분야 공기와 비교한다.",
    "roadbed": { "label": "노반", "months": 60, "keywords": ["노반"] },
    "track": { "label": "궤도", "months": 20, "keywords": ["궤도"] },
    "catenary": { "label": "전차선", "months": 24, "keywords": ["전차선"] },
    "power_substation": { "label": "송변전", "months": 30, "keywords": ["송변전", "변전"] },
    "power_distribution": { "label": "선로배전", "months": 24, "keywords": ["배전"] },
    "telecom": { "label": "통신", "months": 18, "keywords": ["통신"] }
  },

  "milestones": [
    { "key": "roadbed_handover", "label": "노반 → 후속공정 인계", "months_before": 24, "tolerance_months": 2, "weight": 3.0, "match_keywords": ["노반", "인계"] },
    { "key": "track_to_signal", "label": "궤도 → 신호 인계", "months_before": 14, "tolerance_months": 5, "weight": 2.0, "match_keywords": ["궤도", "신호", "인계"] },
    { "key": "building_to_system", "label": "변전/신호기계실 건축 → 시스템 인계", "months_before": 18, "tolerance_months": 2, "weight": 1.5, "match_keywords": ["기계실", "인계"] },
    { "key": "catenary_energize", "label": "전차선 가압", "months_before": 10, "tolerance_months": 1, "weight": 2.0, "match_keywords": ["전차선", "가압"] },
    { "key": "substation_energize", "label": "송변전 가압", "months_before": 10, "tolerance_months": 1, "weight": 2.0, "match_keywords": ["송변전", "가압"] },
    { "key": "distribution_energize", "label": "선로배전 가압", "months_before": 11, "tolerance_months": 1, "weight": 1.5, "match_keywords": ["배전", "가압"] },
    { "key": "signal_complete", "label": "신호 열차제어 완료(정·동적시험)", "months_before": 9, "tolerance_months": 1, "weight": 2.0, "match_keywords": ["신호", "완료"] },
    { "key": "telecom_complete", "label": "통신/역무/열차무선 완료", "months_before": 9, "tolerance_months": 1, "weight": 1.0, "match_keywords": ["통신", "완료"] },
    { "key": "all_complete", "label": "전 분야 시공/시험 완료 → 사전점검", "months_before": 9, "tolerance_months": 1, "weight": 3.0, "match_keywords": ["사전점검"] }
  ],

  "disciplines": {
    "_comment": "IPS WBS 분야코드(앞 3자리) → 표시명. 바차트 분야 그룹핑·표시에 사용.",
    "110": "설계총괄",
    "111": "노반설계",
    "112": "궤도설계",
    "113": "정거장/건축설계",
    "114": "궤도",
    "115": "전력/전차선",
    "116": "신호/통신",
    "117": "부대시설",
    "120": "용지/보상",
    "121": "공사기타",
    "210": "사업관리",
    "211": "사업관리",
    "310": "사업관리(PM)",
    "311": "시공/사업관리",
    "320": "궤도 사업관리",
    "321": "궤도 사업관리",
    "330": "건축 사업관리",
    "331": "건축 사업관리",
    "410": "전력 사업관리",
    "411": "전력 사업관리",
    "412": "전력 사업관리",
    "413": "전력 사업관리",
    "420": "기계 사업관리",
    "421": "기계 사업관리",
    "422": "기계 사업관리",
    "430": "신호 사업관리",
    "431": "신호 사업관리",
    "521": "정보화",
    "620": "감리/시설부대",
    "911": "기타"
  },

  "match_tolerance_days": 30
}

if (typeof module === "object" && module.exports) module.exports = STANDARD;
