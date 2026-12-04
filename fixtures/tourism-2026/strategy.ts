import type { Fit, MatrixCell, NewProgramsDoc, WinTheme } from '@jm/shared';

export const QUAL_CARD_IDS = ['CARD-PER-001', 'CARD-PER-002'];

/** 적합도 판정: 참가자격은 mock이 카드 상태로 다시 계산한다(S03). 나머지는 내장 예시. */
export const fit: Fit = {
  items: [
    { key: 'qualification', label: '참가자격', result: '확인 필요', explanation: '최근 3년 단일 1억원 이상 「오프라인 고용지원 서비스」 실적(직업소개·직업지도 명시)이 필요하다. 근거 카드가 모두 미확인이다.', cardIds: QUAL_CARD_IDS },
    { key: 'area', label: '사업영역 적합', result: '핵심', explanation: '「특화 센터 운영」 영역이 핵심이다. 관광일자리센터를 2022~2024년 운영한 기록이 있다.', cardIds: ['CARD-PER-001', 'CARD-PER-003'] },
    { key: 'score', label: '계량 점수', result: '예상 점수 산정 보류', explanation: '유사실적 건수는 확인된 카드가 없어 계산할 수 없다. 신용평가등급은 확인서가 필요하다.', cardIds: ['CARD-PER-001', 'CARD-PER-002'] },
    { key: 'lever', label: '득점 레버 대응력', result: '보통', explanation: '신규사업제안(25)은 보완이 필요하고 사업관리역량(20)은 강점 후보다.', cardIds: ['CARD-STF-002', 'CARD-PRG-001', 'CARD-STF-003'] },
    { key: 'burden', label: '수행 부담', result: '조건부', explanation: '상근 5명(투입률 100%)·비상주 1,500시간·정액 61% 상한을 지켜야 한다. 신규사업 예산은 15,000천원 이내다.', cardIds: ['CARD-STF-001'] },
    { key: 'competition', label: '경쟁 상황', result: '담당자 입력 필요', explanation: '담당자 메모가 없다. 현 수행기관과 예상 경쟁사는 담당자 메모를 근거로만 적는다.', cardIds: [] },
  ],
  recommendation: '조건부 추천',
  recommendationNote: '참가자격 근거 카드를 확인하면 추천이 확정된다. 추천이며 참여 결정은 사람이 합니다.',
  source: 'sample',
};

export const matrix: MatrixCell[] = [
  { evalItemId: 'EV-01', cardIds: ['CARD-PRG-001', 'CARD-STF-002', 'CARD-PRG-006', 'CARD-INF-001'], strength: '약', verdict: '보완', note: '채용수요를 확보한 기업 근거가 부족하다(CARD-NET-001은 문서 없음)', supplement: '', source: 'sample' },
  { evalItemId: 'EV-02', cardIds: ['CARD-STF-003', 'CARD-INF-001', 'CARD-PER-001'], strength: '강', verdict: '강점', note: '비상근 컨설턴트 운영 경험, 지사망, 관광일자리센터 운영 실적', supplement: '', source: 'sample' },
  { evalItemId: 'EV-03', cardIds: ['CARD-PER-001', 'CARD-PRG-002', 'CARD-CRT-001'], strength: '강', verdict: '강점', note: '관광일자리센터 운영 기록, 교육 프로그램, 우수기관 재인증', supplement: '', source: 'sample' },
  { evalItemId: 'EV-04', cardIds: ['CARD-RES-001'], strength: '약', verdict: '보완', note: '신규 지표(취업률·알선취업률) 산식과 분모 관리 방안이 부족하다', supplement: '', source: 'sample' },
  { evalItemId: 'EV-05', cardIds: ['CARD-RSC-002'], strength: '보통', verdict: '보통', note: '수요조사 결과와 운영 데이터를 활용할 수 있다', supplement: '', source: 'sample' },
];

const chk = (u: 'pass' | 'fail', ur: string, e: 'pass' | 'fail', er: string, f: 'pass' | 'fail', fr: string, x: 'pass' | 'fail', xr: string): WinTheme['checks'] => [
  { key: 'unique', label: '고유성 — 경쟁사·현 수행기관도 똑같이 말할 수 있는가?', result: u, reason: ur },
  { key: 'evidence', label: '근거 — 확인된 역량 카드로 뒷받침되는가?', result: e, reason: er },
  { key: 'feasible', label: '실현성 — RFP의 인력·예산·기간 안에서 가능한가?', result: f, reason: fr },
  { key: 'explain', label: '설명력 — 평가위원이 한 문장으로 이해하는가?', result: x, reason: xr },
];

export const themes: WinTheme[] = [
  {
    id: 'WT-A', name: '채용수요 선확보형 매칭', hotButtonId: 'HB-02', cardIds: ['CARD-STF-002', 'CARD-PRG-006', 'CARD-NET-001'],
    how: '착수 후 2개월 안에 관광 기업 20곳의 채용 직무·인원·시기를 문서로 확보하고, 컨설턴트 풀 52명이 직무 설명 후 매칭데이 5회에서 사전 매칭한다(담당: 센터장·비상근 컨설턴트, 예산: 신규사업 6,800천원).',
    benefit: '알선취업률 10% 달성과 취업자 301명 달성에 기여한다', kpiIds: ['KPI-03', 'KPI-01'], evidence: '기업별 채용수요 확인서 양식, 매칭데이 사전 매칭 명단 양식',
    checks: chk('pass', '일반 센터는 구직자 선모집 후 매칭한다. 채용수요를 먼저 문서로 확보하는 방식은 다르다', 'pass', '확인됨 카드 CARD-STF-002 + 확인 필요 카드(CARD-PRG-006, CARD-NET-001)가 섞여 있다. 확인 후 확정 표현 사용', 'pass', '신규사업 예산 6,800천원, 기존 컨설턴트 풀 활용', 'pass', '"일할 자리를 먼저 확보하고 사람을 잇는다"'),
    selected: true, source: 'sample',
  },
  {
    id: 'WT-B', name: '진단에서 안착까지 이어지는 관광 취업경로', hotButtonId: 'HB-01', cardIds: ['CARD-PRG-001', 'CARD-PRG-002', 'CARD-PRG-003', 'CARD-INF-001'],
    how: '버크만·진로가이드 진단 → 유형별 컨설팅 → 매칭 → 취업 후 3·6개월 근속 점검으로 이어지는 경로를 운영한다(담당: 상근 상담원 5명·비상근 컨설턴트, 예산: 신규사업 9,600천원).',
    benefit: '취업률 15% 산식의 분자(취업자)와 고용의 질(근속)을 함께 관리한다', kpiIds: ['KPI-02', 'KPI-01'], evidence: '근속 점검 동의서 양식, 경로별 관리 대장',
    checks: chk('pass', '진단 도구와 근속 점검을 한 경로로 묶은 센터는 드물다', 'pass', '확인됨 카드 CARD-PRG-001·002. 시범 카드 CARD-PRG-003은 시범 운영으로 표현', 'pass', '상근 5명 안에서 운영, 근속 점검 동의 절차 필요', 'pass', '"진단부터 안착까지 한 경로"'),
    selected: true, source: 'sample',
  },
  {
    id: 'WT-C', name: '전국 지사망 기반 지방 구직자 모객·지원', hotButtonId: 'HB-03', cardIds: ['CARD-INF-001', 'CARD-STF-001'],
    how: '직영지사 21개를 지방 확대 5회 행사의 모객·상담 거점으로 연계한다(담당: 지방확대 담당 상근 1명, 지사 연계 시간은 사전 협의).',
    benefit: '지방 구직자 접점을 늘려 컨설팅 수혜 2,835명 달성에 기여한다', kpiIds: ['KPI-04'], evidence: '지사별 연계 협의 계획서',
    checks: chk('pass', '전국 직영 지사망을 가진 곳은 많지 않다', 'pass', 'CARD-INF-001은 확인됨이지만 기준일이 2025-11이라 현행 확인 필요', 'pass', '지사 연계 권한은 사전 협의 필요', 'pass', '"지사망으로 지방 구직자를 모은다"'),
    selected: true, source: 'sample',
  },
  {
    id: 'WT-D', name: '경력 전환자의 관광 유입', hotButtonId: 'HB-02', cardIds: ['CARD-RSC-001'],
    how: '전직지원·생애설계 경험을 활용해 타 산업 경력자를 관광 직무로 전환하는 과정을 운영한다.',
    benefit: '관광산업 인력 부족을 줄인다', kpiIds: ['KPI-01'], evidence: '',
    checks: chk('pass', '경력 전환 접근은 차별적이다', 'fail', '전환 대상과 기업 수요를 뒷받침하는 확인된 카드가 없다', 'pass', '교육 내재화 인력 범위 안에서 가능', 'pass', '"경력을 관광으로 옮긴다"'),
    selected: false, source: 'sample',
  },
  {
    id: 'WT-E', name: '맞춤형 1:1 상담 강화', hotButtonId: 'HB-03', cardIds: ['CARD-PRG-001'],
    how: '구직자별 1:1 상담 시간을 늘리고 맞춤형 상담을 강화한다.',
    benefit: '취업자 수를 늘린다', kpiIds: ['KPI-01'], evidence: '상담 만족도 조사',
    checks: chk('fail', '일반 일자리센터와 현 수행기관도 똑같이 말할 수 있다. 차별화가 아니다', 'pass', 'CARD-PRG-001로 뒷받침된다', 'pass', '상근 인원 안에서 가능', 'fail', '이름만 붙인 일반 프로그램이다'),
    selected: false, source: 'sample',
  },
];

export const programs: NewProgramsDoc = {
  limit: 15000,
  ops: { fixedRatio: 61, staffCount: 5, nonResidentHours: 1500 },
  programs: [
    {
      id: 'NP-01', hotButtonId: 'HB-02', name: '채용수요 선확보형 관광 매칭', definition: '기업의 채용 직무·인원·시기를 먼저 문서로 확보한 뒤 구직자를 사전 매칭하는 프로그램',
      target: '관광 기업 20곳, 구직자 200명', content: '① 기업 채용수요 확인서 수집 ② 직무 설명 교육(교육 내재화) ③ 매칭데이 5회 사전 매칭 ④ 채용 후 근속 점검',
      cardIds: ['CARD-STF-002', 'CARD-PRG-006', 'CARD-NET-001'], clientResources: '서울센터 15층 교육시설, 공사 명의 수료증, 관광 기업 인사담당자 정보',
      budget: [
        { id: 'b1', name: '기업 채용수요 조사·확인서 수집', amount: 1800, fixed: false },
        { id: 'b2', name: '직무 연계 교육(외부강사)', amount: 2000, fixed: false },
        { id: 'b3', name: '매칭데이 연계 운영', amount: 1800, fixed: false },
        { id: 'b4', name: '근속 점검', amount: 1200, fixed: false },
      ],
      schedule: '2026.3 기업 발굴 → 4~10월 매칭데이 5회 → 11월 근속 점검', kpiIds: ['KPI-03', 'KPI-01'], kpiNote: '알선취업률 10% = 매칭 취업자 ÷ 전체 취업자(분모는 전체 취업자 수)',
      indicatorContribution: '알선취업률 산식의 분자를 직접 늘린다', risks: '기업 채용수요 변동 → 분기별 재확인, 매칭 실패 시 기업 풀 추가', source: 'sample',
    },
    {
      id: 'NP-02', hotButtonId: 'HB-01', name: '진단에서 안착까지 관광 취업경로 (서포터즈 연계)', definition: '진단 → 유형별 컨설팅 → 매칭 → 근속 점검을 한 경로로 운영하고 서포터즈가 사례를 콘텐츠로 확산하는 프로그램',
      target: '구직자 150명, 서포터즈 20명', content: '① 버크만·진로가이드 진단 ② 유형별 컨설팅 ③ 매칭 ④ 3·6개월 근속 점검 ⑤ 서포터즈 성공 사례 콘텐츠',
      cardIds: ['CARD-PRG-001', 'CARD-PRG-002', 'CARD-PRG-003'], clientResources: '공사 명의 수료증, 사장표창, 원주 교육동 시설',
      budget: [
        { id: 'b1', name: '진단 도구 이용', amount: 3000, fixed: false },
        { id: 'b2', name: '유형별 컨설팅 외부 전문가', amount: 2800, fixed: false },
        { id: 'b3', name: '안착 관리(근속 점검)', amount: 2000, fixed: false },
        { id: 'b4', name: '성공 사례 영상 콘텐츠', amount: 1800, fixed: false },
      ],
      schedule: '2026.3 설계 → 4~11월 운영 → 12월 성과 정리', kpiIds: ['KPI-02', 'KPI-01'], kpiNote: '취업률 15% = 취업자 ÷ 1년 이내 취업의사 응답자(분모 관리 방안 포함)',
      indicatorContribution: '취업률 분모 관리와 근속(고용의 질)을 함께 보여 준다', risks: '근속 점검 동의 거부 → 동의 절차를 상담 단계에 포함', source: 'sample',
    },
  ],
};
