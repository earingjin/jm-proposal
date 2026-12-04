// 2026 관광일자리센터 RFP 분석 픽스처. 쪽수·인용은 RFP 원문(PDF 27쪽, 2쪽 모아찍기)에서 확인한 값이다.
// printedPage = 인쇄면 번호, pdfPage = PDF 물리 쪽(= ceil(인쇄면 / 2)).
import type { Analysis, Grade, EvalItem, RfpRef } from '@jm/shared';

export const RFP_FILE = '2. 제안요청서(2026 관광일자리센터 및 취업지원서비스 운영 대행).pdf';
const ref = (printedPage: number, quote: string): RfpRef => ({ file: RFP_FILE, printedPage, pdfPage: Math.ceil(printedPage / 2), quote });

const G = (rows: [number, number][]): Grade[] =>
  ['매우우수', '우수', '보통', '미흡', '매우미흡'].map((name, i) => ({ name, max: rows[i][0], min: rows[i][1] }));
const G25 = G([[25, 21], [20, 16], [15, 11], [10, 6], [5, 1]]);
const G20 = G([[20, 17], [16, 13], [12, 9], [8, 5], [4, 1]]);
const G15 = G([[15, 13], [12, 10], [9, 7], [6, 4], [3, 1]]);
const G10 = G([[10, 9], [8, 7], [6, 5], [4, 3], [2, 1]]);

const evalItems: EvalItem[] = [
  { id: 'EV-01', name: '신규사업제안', points: 25, quantitative: false, isNewThisYear: true, grades: G25, rfpRef: ref(19, '5. 신규사업제안 — 제안된 신규사업의 실현가능성 및 타당성 / 타 일자리센터와의 차별성 (25점)'), detail: '제안된 신규사업의 실현가능성 및 타당성, 타 일자리센터와의 차별성', source: 'sample' },
  { id: 'EV-02', name: '사업관리역량', points: 20, quantitative: false, grades: G20, rfpRef: ref(19, '4. 사업관리역량 — 비상주 컨설턴트 운영 방안의 적정성 … 관광인 유입률 및 이용률 제고 방안, 구직자 구인기업 확보 및 관리 방안 (20점)'), detail: '비상주 컨설턴트 운영 방안의 적정성, 예산·일정·계획의 합리적 제시, 관광인 유입률·이용률 제고, 구직자·구인기업 확보 및 관리', source: 'sample' },
  { id: 'EV-03', name: '과업수행능력', points: 15, quantitative: false, grades: G15, rfpRef: ref(19, '2. 과업수행능력 — 관광분야 특성에 맞는 취업프로그램 교육역량 내재화 여부, 개인정보보호 및 저작권법 관리방안 제시 (15점)'), detail: '관광 분야 전문성, 교육역량 내재화, 개인정보보호·저작권법 관리방안, 온오프라인 홍보 마케팅 수행 역량', source: 'sample' },
  { id: 'EV-04', name: '성과관리역량', points: 10, quantitative: false, grades: G10, rfpRef: ref(19, '3. 성과관리역량 — 신규지표(취업률, 알선취업율), 취업취약계층 취업자 수, 고용의 질(정규직 비중) 등의 성과 제고 방안 (10점)'), detail: '신규지표(취업률·알선취업률), 취업취약계층 취업자 수, 고용의 질, 과업 운영 전반의 위기관리 방안', source: 'sample' },
  { id: 'EV-05', name: '과업수행계획', points: 10, quantitative: false, grades: G10, rfpRef: ref(19, '1. 과업수행계획 — 과업목적 및 사업내용의 이해도, 과업수행 계획의 구체성 및 타당성 (10점)'), detail: '과업목적·사업내용 이해도, 계획의 구체성·타당성, 사업추진전략과 실행계획의 실현가능성', source: 'sample' },
  { id: 'EV-06', name: '제안사 평가(계량: 신용평가등급 5 + 유사업무 수행경험 5)', points: 10, quantitative: true, grades: [], penalty: '제안서 분량 40페이지 초과 시 -0.5점', rfpRef: ref(19, 'I. 제안사 평가(계량) 10 — 1. 회사경영상태(신용평가등급) 5점, 2. 유사업무 수행경험 5점, 3. 감점: 제안서의 분량이 40페이지를 초과하였을 경우 -0.5'), detail: '신용평가등급(공공기관 제출용)과 최근 3년 유사용역 실적(단일 1억원 이상) 건수. 부속자료 근거로 공사가 평가', source: 'sample' },
  { id: 'EV-07', name: '입찰가격평가', points: 10, quantitative: true, price: true, grades: [], rfpRef: ref(19, 'II. 입찰가격평가(계량): 총 제안비용 10'), detail: '최저입찰가격 대비 평점. 사람이 결정한다(솔루션은 검산만)', source: 'sample' },
];

export const analysis: Analysis = {
  purpose: {
    text: '관광일자리센터를 중심으로 관광분야 구직자의 취업을 지원하고, 관광산업의 구인·구직 미스매칭을 줄인다.',
    rfpRef: ref(11, '(신규 정량지표 발굴 필요성 증대) … (미스매칭 심화) … (관광일자리센터 차별성확보) 관광산업 특성을 반영한 전문서비스 제공 필요'),
    source: 'sample',
  },
  hotButtons: [
    { id: 'HB-01', text: '취업자 수 외에 고용서비스 성과와 일자리의 질을 보여 줄 신규 지표(취업률 15%·알선취업률 10%) 도입에 따른 성과 제고 방안이 필요하다', rfpRef: ref(11, '(신규 정량지표 발굴 필요성 증대) 취업자 수 외에 고용서비스 사업성과측정 및 일자리의 질 등을 확인 할 수 있는 신규지표 마련 대외요구 증가 → 신규 정량지표(취업률, 알선취업율) 도입에 따른 성과 제고 방안 필요'), evalItemIds: ['EV-04'], kpiIds: ['KPI-02', 'KPI-03'], source: 'sample' },
    { id: 'HB-02', text: '관광산업 수요는 회복됐지만 열악한 근로 조건과 직무정보 부족으로 구인·구직 미스매칭이 심하다', rfpRef: ref(11, '(미스매칭 심화) 관광산업 수요회복에도 불구하고 열악한 근로 조건으로 취업 기피현상 및 산업-교육간 직무정보 부족과 역량불일치 문제 지속'), evalItemIds: ['EV-01', 'EV-02'], kpiIds: ['KPI-01', 'KPI-03'], source: 'sample' },
    { id: 'HB-03', text: '일반 일자리센터의 범용 취업지원을 넘어 관광산업 특성을 반영한 전문서비스(관광 특화 차별성)가 필요하다', rfpRef: ref(11, '(관광일자리센터 차별성확보) 일반 일자리센터의 범용 취업지원 서비스를 넘어, 관광산업 특성을 반영한 전문서비스 제공 필요'), evalItemIds: ['EV-01', 'EV-03'], kpiIds: ['KPI-01', 'KPI-05'], source: 'sample' },
    { id: 'HB-04', text: '교육프로그램을 내재화(상주인력이 강의)하고 컨설턴트를 비상근으로 전환하는 운영 방식 변화를 신규사업에 반영해야 한다', rfpRef: ref(12, '(교육프로그램 내재화) 관광일자리센터 상주인력 교육역량 확보 · (컨설턴트 비상근직 전환) 관광업계 종사 경력자의 관광직무 기반 전문컨설팅 제공'), evalItemIds: ['EV-02', 'EV-03'], kpiIds: ['KPI-04'], source: 'sample' },
  ],
  checklists: [
    { id: 'CL-Q1', kind: '자격', text: '국가종합전자조달시스템(G2B) 입찰참가 등록(입찰일 전일까지)', rfpRef: ref(15, '반드시 G2B(나라장터) 시스템에 입찰일 전일까지 입찰참가 등록한 업체'), state: 'check', source: 'sample' },
    { id: 'CL-Q2', kind: '자격', text: '최근 3년간 단일 계약 1억원 이상(부가세 포함) 「오프라인 고용지원 서비스」 실적, 실적증명서에 직업소개·직업지도 명시', rfpRef: ref(15, '입찰공고일 기준 최근 3년간 … 단일 계약 건으로 ‘오프라인 고용지원 서비스 제공 및 운영 관련 용역수행’으로 계약금액이 1억원 이상(부가세 포함)의 실적이 있는 자'), state: 'check', cardIds: ['CARD-PER-001', 'CARD-PER-002'], source: 'sample' },
    { id: 'CL-Q3', kind: '자격', text: '공동수급·하도급 불허', rfpRef: ref(15, 'ㅇ 공동수급방식 불허 ㅇ 하도급 불허'), state: 'met', source: 'sample' },
    { id: 'CL-Q4', kind: '자격', text: '부정당업자 제재 대상이 아닐 것', rfpRef: ref(15, '국가를 당사자로 하는 계약에 관한 법률 제27조 … (부정당업자의 입찰참가 자격제한)에 해당되지 아니해야 함'), state: 'check', source: 'sample' },
    { id: 'CL-Q5', kind: '자격', text: 'PM은 제안업체 소속 임직원이며 입찰공고일 전부터 재직 중일 것', rfpRef: ref(23, '사업관리자(PM)는 제안업체 소속 임직원으로서, 입찰공고일 전부터 재직 중인 자로 한정한다'), state: 'check', source: 'sample' },
    { id: 'CL-S1', kind: '제출', text: '본문 40페이지 이내(표지·목차·간지·최종면 제외), PPT 형식 A4, PDF 제출', rfpRef: ref(23, '작성분량은 과업수행제안서의 경우, 전체본은 40페이지 이내(표지, 목차, 간지, 최종면 등을 제외한 본문)로 하고, PPT 형식으로 작성한다. (A4용지) * 제출형식 : pdf 파일'), state: 'check', source: 'sample' },
    { id: 'CL-S2', kind: '제출', text: '투입인력 성명은 특수부호로 기재(예: 김**)', rfpRef: ref(23, '투입인력 성명 등은 특수부호를 사용하여 기재한다. 예) 김**'), state: 'check', source: 'sample' },
    { id: 'CL-S3', kind: '제출', text: '모호한 표현 금지("~할 수도 있다", "~이 가능하다", "~을 고려하고 있다", "~에 동의한다")', rfpRef: ref(24, '“~할 수도 있다”, “~이 가능하다”, “~을 고려하고 있다”, “~에 동의한다” 등처럼 모호한 표현은 제안서 평가 시 불가능한 것으로 간주한다'), state: 'check', source: 'sample' },
    { id: 'CL-S4', kind: '제출', text: 'PM 재직증명서 제출', rfpRef: ref(26, '부속자료 7 사업관리자(PM) 재직증명서 1부'), state: 'check', source: 'sample' },
    { id: 'CL-S5', kind: '제출', text: '신용평가등급확인서(공공기관 제출용)·유사용역 수행실적 증빙(원본) 제출', rfpRef: ref(26, '부속자료 2 신용평가등급확인서 1부 공공기관 제출용 / 3 유사용역 수행실적 총괄표 · 용역실적증명서 원본'), state: 'check', source: 'sample' },
    { id: 'CL-S6', kind: '제출', text: 'PM(센터장)이 직접 발표(다른 사람이 발표하면 서면 제안서로만 평가)', rfpRef: ref(17, '실무를 총괄할 PM(센터장)이 직접 프리젠테이션 실시'), state: 'check', source: 'sample' },
    { id: 'CL-S7', kind: '제출', text: '가격제안서에 정액과 사후원가정산 부문을 구분한 상세내역서 포함(정액 구성비 61% 초과 불가)', rfpRef: ref(13, '정액 부분은 구성비 61% 초과 불가 / 제안사 가격제안서 제출 시 정액과 사후원가정산 부문을 구분하여 작성한 상세내역서 제출이 필요함'), state: 'check', source: 'sample' },
  ],
  requirements: [
    { id: 'REQ-001', text: '(상근) 인원 총 5명 이상(관광일자리센터 근무, 투입율 100%)', level: '필수', quantity: '5명 이상', evalItemId: 'EV-02', rfpRef: ref(6, '(상근) 인원 총 5명 이상(관광일자리센터 근무, 투입율 100%)'), pageIds: [], source: 'sample' },
    { id: 'REQ-002', text: '(비상주) 컨설턴트 1,500시간(시간×3건, 총 4,500건 컨설팅일지 증빙제출)', level: '필수', quantity: '1,500시간 / 4,500건', evalItemId: 'EV-02', rfpRef: ref(6, '(비상주) 컨설턴트 1,500시간(시간×3건, 총 4,500건 컨설팅일지 증빙제출)'), pageIds: [], source: 'sample' },
    { id: 'REQ-003', text: 'PM(센터장) 필수 자격: 일자리센터 또는 직업훈련기관 경력 2년 이상', level: '필수', evalItemId: 'EV-02', rfpRef: ref(6, 'PM(센터장) (필수) 일자리센터 또는 직업훈련기관 경력 2년 이상'), pageIds: [], source: 'sample' },
    { id: 'REQ-004', text: '관광일자리 환경분석 및 사업 추진계획 수립(성과목표 설정, 운영 로드맵, 세부추진계획, 홍보계획)', level: '필수', evalItemId: 'EV-05', rfpRef: ref(6, '사업운영 및 성과목표 설정, 운영 로드맵, 세부추진계획 및 홍보 계획 수립'), pageIds: [], source: 'sample' },
    { id: 'REQ-005', text: '인력 운영계획 수립(PM·수석·선임·책임상담원 구성)', level: '필수', evalItemId: 'EV-02', rfpRef: ref(6, '인력 운영계획 수립'), pageIds: [], source: 'sample' },
    { id: 'REQ-006', text: '취업자 수 등 실적 정기 집계(취업증빙 4종 중 택 1)', level: '필수', evalItemId: 'EV-04', rfpRef: ref(7, '취업자 수 집계 시 아래 증빙 중 택 1 하여 집계'), pageIds: [], source: 'sample' },
    { id: 'REQ-007', text: '구직자·구인기업 정보 관리 및 분석, 이용자 만족도 조사 정기 실시', level: '필수', evalItemId: 'EV-02', rfpRef: ref(7, '구직자ㆍ구입기업 정보 관리 및 분석, 이용자 만족도 조사 정기 실시 등을 통한 개선방안 도출'), pageIds: [], source: 'sample' },
    { id: 'REQ-008', text: '고용노동부 등 일경험사업 관광분야 연계(모집규모 100명 목표)', level: '목표', quantity: '100명', evalItemId: 'EV-05', rfpRef: ref(7, '(모집규모) 100명 목표'), pageIds: [], source: 'sample' },
    { id: 'REQ-009', text: '온·오프라인 취업컨설팅 상시 운영(1:1, 컨설팅 내용·실적 DB화·계량화)', level: '필수', evalItemId: 'EV-05', rfpRef: ref(7, '(기간) 상시운영 … 컨설팅 내용, 유형정보, 실적 DB화(계량화)'), pageIds: [], source: 'sample' },
    { id: 'REQ-010', text: '취업 매칭행사 개최 5회', level: '필수', quantity: '5회', evalItemId: 'EV-05', rfpRef: ref(8, '(개최시기 및 횟수) 5회'), pageIds: [], source: 'sample' },
    { id: 'REQ-011', text: '온·오프라인 취업·직무 특강 연 10회 이상(오프라인 최소 5회 이상)', level: '필수', quantity: '연 10회 이상', evalItemId: 'EV-05', rfpRef: ref(8, '(운영횟수 방법) 연 10회 이상 / 오프라인 최소 5회 이상'), pageIds: [], source: 'sample' },
    { id: 'REQ-012', text: '찾아가는 현직자 취업멘토링 연 8회 이상(지방 최소 3회, 현직자 3~4인)', level: '필수', quantity: '연 8회 이상', evalItemId: 'EV-05', rfpRef: ref(8, '(운영횟수) 연 8회 이상(전국 대상) / 지방 최소 3회 이상'), pageIds: [], source: 'sample' },
    { id: 'REQ-013', text: '공사 취업지원서비스 지방 확대 최소 5회', level: '필수', quantity: '5회 이상', evalItemId: 'EV-05', rfpRef: ref(8, '(운영횟수) 최소 5회'), pageIds: [], source: 'sample' },
    { id: 'REQ-014', text: '직무적성검사(브레인코드 등) 서비스 제공: 건당 15,000원 이내, 300~400건 이내', level: '필수', quantity: '300~400건', evalItemId: 'EV-05', rfpRef: ref(9, '건당 15,000원 이내, 수량 3~400건 이내로 시행 (다른 진단검사로 대체 가능)'), pageIds: [], source: 'sample' },
    { id: 'REQ-015', text: '관광인 홈페이지 개선방안 제안(사용성·UI/UX, 개인회원 구직등록 활성화, 기업회원 가입·채용공고 인센티브 확대)', level: '필수', evalItemId: 'EV-02', rfpRef: ref(9, '관광인 홈페이지 개선방안 제안 ㅇ 홈페이지 전반적인 개선 필요사항(사용성, UI/UX 등) ㅇ 개인회원 구직등록 활성화 방안 ㅇ 기업회원 가입 및 채용공고 등록 인센티브 확대 방안'), pageIds: [], source: 'sample' },
    { id: 'REQ-016', text: '양질의 취업정보 제공 및 콘텐츠 제작·관리(채용정보 API 연동, 인스타그램 운영)', level: '필수', evalItemId: 'EV-03', rfpRef: ref(9, '양질의 취업정보 제공 및 콘텐츠 제작·관리'), pageIds: [], source: 'sample' },
    { id: 'REQ-017', text: '온라인 멘토링 서비스 운영·관리(온라인 멘토단 6명 내외)', level: '필수', quantity: '6명 내외', evalItemId: 'EV-02', rfpRef: ref(9, '온라인 멘토단 섭외 및 구성(6명 내외)'), pageIds: [], source: 'sample' },
    { id: 'REQ-018', text: '공사 제공 오프라인 교육 플랫폼 서비스 운영(교육관리 메뉴, 특강 신청 접수·관리)', level: '필수', evalItemId: 'EV-03', rfpRef: ref(10, '운영방식: 교육관리 메뉴 운영 - 관광일자리센터 취업·직무 특강 교육 신청 접수 및 관리'), pageIds: [], source: 'sample' },
    { id: 'REQ-019', text: '관광산업 일자리박람회 페이지 운영(9~10월)', level: '필수', evalItemId: 'EV-02', rfpRef: ref(10, '관광산업 일자리박람회 페이지 운영 ㅇ 기간: 9~10월'), pageIds: [], source: 'sample' },
    { id: 'REQ-020', text: '관광전문인력포털 상시 모니터링 및 시스템 오류 통보', level: '필수', evalItemId: 'EV-03', rfpRef: ref(10, '관광전문인력포털 상시 모니터링 및 시스템 오류 등 통보'), pageIds: [], source: 'sample' },
    { id: 'REQ-021', text: '관광인 서포터즈 운영(4개월 이상, 20~25명) — 공사 특화프로그램으로 변경 제안', level: '필수', quantity: '4개월 이상 / 20~25명', evalItemId: 'EV-03', rfpRef: ref(10, '관광인 서포터즈 운영(4개월 이상) … (대상) … 청년층(20~25명)'), pageIds: [], source: 'sample' },
    { id: 'REQ-022', text: '관광인 사이트·SNS 활성화 온라인 이벤트(분기별 2회 이상)', level: '필수', quantity: '분기 2회 이상', evalItemId: 'EV-03', rfpRef: ref(10, '관광인 사이트 및 SNS 활성화를 위한 온라인 이벤트 운영(분기별 2회 이상)'), pageIds: [], source: 'sample' },
    { id: 'REQ-023', text: '유관기관 연계 홍보(지자체 일자리센터, 대학 취업지원센터, 관광관련 협회 등)', level: '필수', evalItemId: 'EV-03', rfpRef: ref(10, '유관기관 연계 홍보 실시'), pageIds: [], source: 'sample' },
    { id: 'REQ-024', text: '관광기업 일자리 수요조사(2~3월, 유효표본 200명 내외, 25~30문항, 2024·2025 설문과 비교 분석)', level: '필수', quantity: '200명 내외', evalItemId: 'EV-05', rfpRef: ref(11, '추진기간 : 2026. 2~3월 … 유효표본 : 200명 내외 … 2024, 2025 설문 내용과 비교 분석 시사점 도출'), pageIds: [], source: 'sample' },
    { id: 'REQ-025', text: '신규사업 공사 특화프로그램 제안 2건, 예산 활용 규모 15,000천원 이내', level: '필수', quantity: '2건 / 15,000천원', evalItemId: 'EV-01', rfpRef: ref(12, '예산 활용 규모 : 15,000천원 이내 / 신규사업 공사 특화프로그램 제안 2건'), pageIds: [], source: 'sample' },
    { id: 'REQ-026', text: '관광인서포터즈(기존)를 공사 특화프로그램으로 변경 제안 1건', level: '필수', quantity: '1건', evalItemId: 'EV-01', rfpRef: ref(12, '관광인서포터즈(기존) 공사 특화프로그램으로 변경 1건'), pageIds: [], source: 'sample' },
    { id: 'REQ-027', text: '교육 역량 내재화를 통한 일자리센터 자체인력·비상근 컨설턴트 최대한 활용', level: '필수', evalItemId: 'EV-03', rfpRef: ref(12, '교육 역량 내재화를 통한 일자리센터 자체인력 및 비상근 컨설턴트 최대한 활용'), pageIds: [], source: 'sample' },
    { id: 'REQ-028', text: '정기보고: 격주 보고(격주 계획·실적, 차기계획)', level: '필수', evalItemId: 'EV-02', rfpRef: ref(14, '정기보고 - 격주보고 : 격주계획/실적, 차기계획(소요시간, 완료예정일, 담당자) 등'), pageIds: [], source: 'sample' },
    { id: 'REQ-029', text: '단계별 보고: 착수보고(계약일로부터 1주일 이내, 과업 실행계획서 포함)·중간보고·최종점검회의·완료보고', level: '필수', quantity: '착수 1주일 이내', evalItemId: 'EV-04', rfpRef: ref(14, '착수보고 : 계약일로부터 1주일 이내, 과업 실행계획서 포함'), pageIds: [], source: 'sample' },
    { id: 'REQ-030', text: '수시 보고: 변경보고·위험관리보고(잠재 위험요소 발견 시 조치방안 논의 후 보고)', level: '필수', evalItemId: 'EV-04', rfpRef: ref(14, '위험관리보고 : 잠재적 위험요소 발견시 조치방안 논의 및 처리후 보고'), pageIds: [], source: 'sample' },
    { id: 'REQ-031', text: '성과품 제출: 결과보고서(인쇄 10부·전자파일), 사후원가정산 검토보고서', level: '필수', evalItemId: 'EV-04', rfpRef: ref(14, '결과보고서(인쇄자료 10부 및 전자파일) / 사후원가정산 검토보고서'), pageIds: [], source: 'sample' },
    { id: 'REQ-032', text: '성과목표 달성: 취업자 301명, 취업률 15%, 알선취업률 10%, 컨설팅 수혜 2,835명, 취약계층 취업자 100명', level: '목표', quantity: '취업자 301명', evalItemId: 'EV-04', rfpRef: ref(4, '성과 목표 — 취업자 수 301 (핵심지표), 컨설팅 수혜인원 2,835, 취업취약계층 취업자 수 100'), pageIds: [], source: 'sample' },
    { id: 'REQ-033', text: '개인정보보호 및 저작권법 관리방안 제시', level: '필수', evalItemId: 'EV-03', rfpRef: ref(19, '개인정보보호 및 저작권법 관리방안 제시'), pageIds: [], source: 'sample' },
    { id: 'REQ-034', text: '배정예산 구성: 정액 부분 구성비 61% 초과 불가, 정액·사후정산 구분 상세내역서', level: '필수', quantity: '정액 61% 이하', evalItemId: 'EV-02', rfpRef: ref(13, '단, 정액 부분은 구성비 61% 초과 불가'), pageIds: [], source: 'sample' },
    { id: 'REQ-035', text: 'PM(센터장) 우대: 일자리센터·관광분야·직업훈련기관 근무 경력 10년 이상', level: '우대', evalItemId: 'EV-02', rfpRef: ref(6, '(우대) 일자리센터·관광분야·직업훈련기관 근무 경력 10년 이상'), pageIds: [], source: 'sample' },
    { id: 'REQ-036', text: '비상주 컨설턴트 필수 자격: 관광분야 직종 2년 이상 근무경력', level: '필수', evalItemId: 'EV-02', rfpRef: ref(6, '컨설턴트 (필수) 관광분야 직종에서 2년 이상 근무경력'), pageIds: [], source: 'sample' },
    { id: 'REQ-037', text: '별첨 서식(이미지 쪽)에서 요구하는 제출 항목 — 쪽수 확인 필요', level: '우대', evalItemId: undefined, rfpRef: null, pageIds: [], source: 'sample' },
  ],
  evalItems,
  kpis: [
    { id: 'KPI-01', name: '취업자 수', target: '301명', formula: '취업증빙(고용보험 피보험 자격내역서 등 4종 중 택 1)으로 집계한 취업자 수', denominator: '해당 없음', evidence: '취업증빙 4종 중 택 1', rfpRef: ref(4, '취업자 수 명 258 280 301 핵심지표'), source: 'sample' },
    { id: 'KPI-02', name: '취업률', target: '15%', formula: '(취업자 수) ÷ (일자리센터 취업지원 서비스 이용자 중 1년 이내 취업의사 있다고 응답한 인원)', denominator: '이용자 중 1년 이내 취업의사가 있다고 응답한 인원', evidence: '이용자 설문 응답 + 취업증빙', rfpRef: ref(4, '1) 취업률 : (취업자 수)÷(일자리센터 취업지원 서비스 이용자 중 1년 이내 취업의사 있다고 응답한 인원)'), source: 'sample' },
    { id: 'KPI-03', name: '알선취업률', target: '10%', formula: '(일자리센터가 매칭해준 기업에 취업한 취업자 수) ÷ (전체 취업자 수)', denominator: '전체 취업자 수', evidence: '매칭 기록 + 취업증빙', rfpRef: ref(4, '2) 알선취업률 : (일자센터가 매칭해준 기업에 취업한 취업자 수)÷(전체 취업자수)'), source: 'sample' },
    { id: 'KPI-04', name: '취업지원 컨설팅 수혜인원', target: '2,835명', formula: '신규 컨설팅 인원 + 취업특강 및 멘토링 수강 인원', denominator: '해당 없음', evidence: '컨설팅일지·수강 명단', rfpRef: ref(4, '3) 취업지원 컨설팅 수혜인원 : 신규 컨설팅 인원+ 취업특강 및 멘토링 수강 인원'), source: 'sample' },
    { id: 'KPI-05', name: '취업취약계층 취업자 수', target: '100명', formula: '취업취약계층에 해당하는 취업자 수', denominator: '해당 없음', evidence: '취업증빙 + 취약계층 확인', rfpRef: ref(4, '취업취약계층 취업자 수 명 - 100 100'), source: 'sample' },
  ],
};

/** 가상 2027 RFP 대조용: 5곳 변경(성과목표·과업 변경·예산·신규사업 건수·배점) — BE 시험용 데이터는 여기서 만들지 않는다. */
export const SCORING_CUTOFF = 76.5;
