import type { Bid, BidSettings, BidSource, MockEvalRow, Rehearsal, ReviewComment, ReviewRound, RuleViolation } from '@jm/shared';

export const settings: BidSettings = {
  bodyPageLimit: 40, excludePenalty: -0.5, newProgramBudgetLimit: 15000, fixedRatioCap: 61, minStaff: 5, minNonResidentHours: 1500,
  presentationMinutes: 20, cutoffScore: 76.5, maskNames: ['김철수', '이영희', '박민수'],
};

export const bidBase: Omit<Bid, 'id' | 'deadline' | 'announceDate' | 'updatedAt'> = {
  name: '2026 관광일자리센터 및 취업지원서비스 운영 대행', client: '한국관광공사 관광인재양성팀', rfpYear: 2026,
  stage: 1, stageStatus: { '1': 'active', '2': 'waiting', '3': 'waiting', '4': 'waiting' }, isSample: true, settings,
};

export const sampleSources: BidSource[] = [
  { id: 'SRC-001', fileName: '2. 제안요청서(2026 관광일자리센터 및 취업지원서비스 운영 대행).pdf', kind: 'RFP', edition: '2026', pageCount: 27, status: 'done', missingPages: [], note: 'PDF 27쪽(2쪽 모아찍기, 인쇄면 1~53)' },
  { id: 'SRC-002', fileName: '2. 제안요청서(2026 관광일자리센터 및 취업지원서비스 운영 대행).hwp', kind: 'RFP', edition: '2026', pageCount: null, status: 'failed', missingPages: [], note: 'HWP는 추출하지 않습니다. PDF 변환본을 사용하세요' },
];
export const partialSource: BidSource = { id: 'SRC-003', fileName: '[제안서] 2026 관광일자리센터_제이엠커리어_2025.12.22.pdf', kind: '기타', edition: '2025', pageCount: 60, status: 'partial', missingPages: [18, 19, 31], note: '이미지로만 된 쪽(「8가지 특장점」 등)은 미추출로 표시합니다' };

const v = (id: string, group: RuleViolation['group'], message: string, severity: RuleViolation['severity'], extra: Partial<RuleViolation> = {}): RuleViolation => ({ id, group, message, severity, ...extra });

export const round1Violations: RuleViolation[] = [
  v('V1-01', '예산', '신규사업 합계 16,400천원이 한도 15,000천원을 넘습니다', '높음', { pageId: 'P11', expected: '15,000천원 이하', actual: '16,400천원' }),
  v('V1-02', '요구 대응', '대응 페이지 없는 필수 요구가 없습니다(대응률 100%)', '낮음'),
  v('V1-03', '표현', '금지 표현 "상시 대응이 가능하다"', '중간', { pageId: 'P13', line: 2, expected: '모호한 표현 금지', actual: '이 가능하다' }),
  v('V1-04', '익명', '마스킹되지 않은 인력 성명 "김철수"', '중간', { pageId: 'P12', line: 1, expected: '김**', actual: '김철수' }),
  v('V1-05', '문구 혼입', '본문에 "확인 필요" 문구가 있습니다', '중간', { pageId: 'P09', line: 5, expected: '내부 문구 없음', actual: '확인 필요' }),
  v('V1-06', '연도', '수요조사 비교연도 "2023·2024"가 RFP(2024·2025)와 다릅니다', '낮음', { pageId: 'P06', line: 2, expected: '2024·2025', actual: '2023·2024' }),
  v('V1-07', '연도', '"7년간"이 3개년 표와 맞지 않습니다', '낮음', { pageId: 'P05', line: 5, expected: '최근 3개년', actual: '7년간' }),
  v('V1-08', '기한', '착수보고 기한 "10일 이내"가 RFP(계약일로부터 1주일 이내)와 다릅니다', '낮음', { pageId: 'P22', line: 1, expected: '1주일 이내', actual: '10일 이내' }),
  v('V1-09', '과업 수량', '취업·직무 특강 "연 9회"가 RFP(연 10회 이상)보다 적습니다', '높음', { pageId: 'P07', line: 2, expected: '연 10회 이상', actual: '연 9회' }),
  v('V1-10', '수치 일치', '2024년 취업자 수가 260명(P05)과 258명(P20)으로 다릅니다', '중간', { pageId: 'P20', line: 1, expected: '한 값으로 통일', actual: '260명 ↔ 258명' }),
];

const me = (evalItemId: string, grade: string, scoreRange: string, reason: string, direction: string): MockEvalRow => ({ evalItemId, grade, scoreRange, reason, direction });
export const mockEval1: MockEvalRow[] = [
  me('EV-01', '보통', '15~11', '신규사업 2건의 실행·예산·KPI는 있으나 일반 매칭 프로그램과 구별되지 않고 채용 협력 근거가 없다', '신규사업 간 차별성과 기업 채용수요 확보 근거(문서)를 보강하면 「우수」'),
  me('EV-02', '우수', '16~13', '상근·비상주·보고 체계는 충실하나 관광인 유입률·이용률 목표 수치가 약하다', '유입률·이용률 목표 수치와 관리 방안을 추가하면 「매우우수」'),
  me('EV-03', '우수', '12~10', '교육 내재화와 개인정보 관리가 있으나 홍보 성과 목표가 없다', '홍보 지표(팔로워·이벤트 참여)를 추가'),
  me('EV-04', '보통', '6~5', '취업률·알선취업률 산식은 있으나 분모 관리 방안과 위기관리 절차가 부족하다', '분모 관리 절차와 취약계층 취업 계획을 추가하면 「우수」'),
  me('EV-05', '우수', '8~7', '현황 이해는 충실하나 로드맵에 월별 일정이 없다', '월별 로드맵 추가'),
];
export const mockEval2: MockEvalRow[] = [
  me('EV-01', '우수', '20~16', '채용수요 선확보 방식이 일반 센터와 달라 보이나 기업 20곳 확보 근거는 계획 수준이다', '협력 문서 확보 계획의 일정을 구체화하면 「매우우수」'),
  me('EV-02', '우수', '16~13', '관광인 홈페이지 개선방안이 독립 페이지로 보강됐다', '유입률·이용률 목표 수치 추가'),
  me('EV-03', '매우우수', '15~13', '교육 내재화와 개인정보 관리가 구체적이다', '유지'),
  me('EV-04', '보통', '6~5', '분모 관리가 보강됐으나 위기관리 절차가 여전히 짧다', '위기관리 절차 단계 추가'),
  me('EV-05', '우수', '8~7', '월별 로드맵이 추가됐다', '유지'),
];
/** 같은 초안 재채점 결과(S07 확인용: 일관) */
export const mockEval2Rerun: MockEvalRow[] = mockEval2.map((r) => (r.evalItemId === 'EV-01' ? { ...r, grade: '매우우수', scoreRange: '25~21' } : r));

const rd = (round: number, createdAt: string, violations: RuleViolation[], mockEval: MockEvalRow[], extra: Partial<ReviewRound> = {}): ReviewRound => ({
  round, createdAt, violations, mockEval, competitorStrongest: [], competitorWeakest: [], evidenceChecks: [], expertChecked: false, expertNote: '', source: 'sample', ...extra,
});
export const round1: ReviewRound = rd(1, '2026-12-04T09:00:00.000Z', round1Violations.filter((x) => x.id !== 'V1-02'), mockEval1, {
  competitorStrongest: ['관광인 포털 운영 이력과 기존 컨설턴트·멘토 네트워크의 연속성', '3개년 취업자 목표 달성 기록', '센터장 교체 없이 즉시 가동할 수 있다는 점'],
  competitorWeakest: ['신규사업 2건이 일반 매칭 프로그램과 구별되지 않는다 (P08~P10)', '취업률·알선취업률 분모 관리 방안이 없다 (P20)', '채용 협력 기업 확보 근거 문서가 없다 (P09)'],
  evidenceChecks: ['CARD-NET-001은 협력 문서가 없어 확정 표현이 불가하다', 'CARD-INF-001은 기준일(2025-11)이 12개월 이상 지나 현행 확인이 필요하다'],
});
export const round2: ReviewRound = rd(2, '2026-12-05T09:00:00.000Z', round1Violations.filter((x) => ['V1-01', 'V1-05'].includes(x.id)), mockEval2, {
  mockEvalRerun: mockEval2Rerun,
  competitorStrongest: ['관광인 포털 운영 이력', '컨설턴트 네트워크 연속성'],
  competitorWeakest: ['채용 협력 기업 확보 근거 문서가 없다 (P09)', '위기관리 절차가 짧다 (P22)'],
  evidenceChecks: ['CARD-NET-001 근거 문서 확보 전까지 계획 문체를 유지한다'],
});

const cm = (id: string, source: ReviewComment['source'], pageId: string, severity: ReviewComment['severity'], problem: string, direction: string): ReviewComment => ({
  id, round: 1, source, pageId, severity, problem, direction, status: '미처리', reason: '', applied: false,
});
export const comments: ReviewComment[] = [
  cm('CM-001', '근거 검증', 'P09', '높음', '"관광 기업 12곳과 채용 협력 관계를 확보했습니다"가 확정 표현인데 근거 카드(CARD-NET-001)가 미확인이다', '"~곳을 확보하겠습니다"로 바꾸거나 협력 문서를 확보한 뒤 카드를 확인한다'),
  cm('CM-002', '모의 평가', 'P08', '높음', '신규사업 2건이 일반 매칭 프로그램과 구별되지 않는다(타 일자리센터와의 차별성 항목)', '공사 자원(수료증·사장표창·교육시설) 활용과 채용수요 선확보 방식을 헤드 메시지에 명시한다'),
  cm('CM-003', '규칙', 'P11', '높음', '신규사업 예산 합계 16,400천원이 한도 15,000천원을 넘는다', '항목을 비례 축소하거나 사업 범위를 조정하고 G4를 다시 확인한다'),
  cm('CM-004', '모의 평가', 'P20', '높음', '신규 지표(취업률·알선취업률)의 분모 관리 방안이 없다', '분모 확인 절차(취업의사 응답자 관리)와 월별 점검 일정을 추가한다'),
  cm('CM-005', '규칙', 'P12', '중간', '마스킹되지 않은 인력 성명(김철수)', '「김**」로 바꾼다'),
  cm('CM-006', '규칙', 'P13', '중간', '금지 표현 "~이 가능하다"', '"~대응하겠습니다"로 바꾼다'),
  cm('CM-007', '경쟁사', 'P14', '중간', '현 수행기관은 관광인 포털 운영 이력을 내세울 수 있어 개선방안의 구체성이 약하다', '개선 항목별 일정과 측정 지표(이용률)를 추가한다'),
  cm('CM-008', '모의 평가', 'P05', '중간', '비전 메시지가 일반론에 가깝다', '3가지 약속에 수치(301명·15%·10%)를 연결한다'),
  cm('CM-009', '규칙', 'P06', '낮음', '수요조사 비교연도가 RFP와 다르다', '2024·2025 설문과 비교한다고 고친다'),
  cm('CM-010', '규칙', 'P22', '낮음', '착수보고 기한이 RFP와 다르다', '"계약일로부터 1주일 이내"로 고친다'),
  cm('CM-011', '근거 검증', 'P05', '낮음', '"7년간"이 3개년 실적표와 맞지 않는다', '"최근 3개년"으로 고친다'),
];

export const rehearsal: Rehearsal = {
  source: 'sample', limitMinutes: 20,
  scriptBasedOn: {},
  script: [
    { pageId: 'P05', minutes: 2, edited: false, text: '안녕하십니까, 센터장 ○○○입니다. 저희는 일할 자리를 먼저 확보하고 진단에서 안착까지 한 경로로 잇겠습니다.' },
    { pageId: 'P08', minutes: 2, edited: false, text: '신규사업은 발주처의 세 가지 문제에서 출발한 2건입니다. 공사 자원을 활용하는 공사만의 프로그램입니다.' },
    { pageId: 'P09', minutes: 3, edited: false, text: '신규사업 ①은 채용수요를 먼저 문서로 확보합니다. 목표는 알선취업률 10%입니다.' },
    { pageId: 'P10', minutes: 3, edited: false, text: '신규사업 ②는 진단부터 근속 점검까지 한 경로입니다. 목표는 취업률 15%입니다.' },
    { pageId: 'P12', minutes: 3, edited: false, text: '운영은 상근 5명 100% 투입, 비상주 컨설턴트 1,500시간입니다.' },
    { pageId: 'P20', minutes: 3, edited: false, text: '취업률과 알선취업률은 분모까지 월별로 관리합니다.' },
    { pageId: 'P24', minutes: 2, edited: false, text: '취업자 301명, 취업률 15%, 알선취업률 10%를 달성하겠습니다.' },
  ],
  qa: [
    { id: 'QA-01', q: '왜 제이엠커리어여야 합니까?', a: '관광일자리센터 운영 기록, 관광 현직 컨설턴트 풀 52명, 전국 지사망을 함께 갖춘 점입니다.', edited: false },
    { id: 'QA-02', q: '채용 협력 기업은 실제로 확보되어 있습니까?', a: '현재는 협력 관계를 확대하는 단계이며, 착수 후 2개월 안에 기업 20곳의 채용수요 확인서를 문서로 확보하겠습니다.', edited: false },
    { id: 'QA-03', q: '기존 사업과 무엇이 다릅니까?', a: '구직자를 먼저 모으지 않고 기업의 채용 직무·인원·시기를 먼저 확보한 뒤 매칭합니다.', edited: false },
    { id: 'QA-04', q: '인력과 예산은 어떻게 구성됩니까?', a: '상근 5명 100% 투입, 정액 부분 61% 이내, 신규사업은 15,000천원 이내로 편성합니다.', edited: false },
    { id: 'QA-05', q: '취업률 산식과 분모는 무엇이며 미달하면 어떻게 대응합니까?', a: '취업률은 취업자 ÷ 1년 이내 취업의사 응답자입니다. 월별로 점검하고 미달 시 집중 컨설팅 기간을 둡니다.', edited: false },
    { id: 'QA-06', q: '비상주 컨설턴트 1,500시간을 어떻게 증빙합니까?', a: '시간×3건 기준으로 총 4,500건 컨설팅일지를 증빙으로 제출합니다.', edited: false },
  ],
  practice: [],
};
