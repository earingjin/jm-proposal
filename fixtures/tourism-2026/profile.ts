// JM 역량 프로파일 픽스처. 사업영역·카드 후보는 PLAN v1.1 4.1(2026 제안서·운영제안서 기준, 현행 확인 필요).
// 수치는 PLAN에 적힌 값만 쓰고, 계약금액처럼 PLAN에 없는 값은 만들지 않는다.
import type { BusinessArea, CapabilityCard } from '@jm/shared';

export const areas: BusinessArea[] = [
  { id: 'AR-1', name: '고용서비스', details: ['국민취업지원제도', '청년일자리도약장려금', '미래내일 일경험', '시니어인턴십', '대학 재학생맞춤형 고용서비스(경남대)'], rfpTypes: '고용노동부·지자체 취업지원 위탁, 일경험·인턴십' },
  { id: 'AR-2', name: '공공 전직지원', details: ['국방 전역간부지원·청년장병지원', '경찰전직지원(센터 6개)', '제대군인 지원'], rfpTypes: '국방부·경찰청·보훈부 전직지원' },
  { id: 'AR-3', name: '기업 전직·생애설계', details: ['기업 퇴직자 전직지원', '생애진로교육', '커리어컨설팅', '미래설계센터'], rfpTypes: '기업·공공기관 전직지원, 생애설계 교육' },
  { id: 'AR-4', name: '청년·대학 취업', details: ['커리어허브', '대학 재학생맞춤형 고용서비스(한국외대)', '취업지원센터'], rfpTypes: '대학 취업지원, 청년 취업 프로젝트' },
  { id: 'AR-5', name: '창업·창직', details: ['희망리턴패키지', '창업지원'], rfpTypes: '소상공인 재기·창업 지원' },
  { id: 'AR-6', name: '특화 센터 운영', details: ['관광일자리센터(2022~2024 운영 기록)', '지역 관광기업지원센터 컨설팅'], rfpTypes: '산업별 일자리센터 운영 대행' },
];

const NOW = '2026-12-04T09:00:00.000Z';
type C = Partial<CapabilityCard> & Pick<CapabilityCard, 'id' | 'type' | 'areaId' | 'claim' | 'asOf' | 'evidenceLoc'>;
const card = (c: C): CapabilityCard => ({
  entity: 'JM', status: 'unconfirmed', usage: '일반 경험', externalAiAllowed: true, source: 'sample', updatedAt: NOW, updatedBy: '내장 예시', ...c,
});
const confirmed = { status: 'confirmed' as const, confirmedBy: '프로파일 담당자(예시)', confirmedAt: '2026-11-20' };

export const cards: CapabilityCard[] = [
  // 수행실적
  card({ id: 'CARD-PER-001', type: '수행실적', areaId: 'AR-6', claim: '관광일자리센터를 2022~2024년 운영했다(관광 특화 센터 운영 실적)', asOf: '2025-11', numbers: '운영 3개년', evidenceLoc: '2026 제안서 실적표 / 실적증명서 원본 미첨부', usage: '적격·계량' }),
  card({ id: 'CARD-PER-002', type: '수행실적', areaId: 'AR-2', claim: '국방부 전역간부 전직지원 사업을 수행했다', asOf: '2025-11', numbers: '계약금액 확인 필요', evidenceLoc: '2026 제안서 / 실적증명서(직업소개·직업지도 명시 여부 확인 필요)', usage: '적격·계량' }),
  card({ id: 'CARD-PER-003', type: '수행실적', areaId: 'AR-6', claim: '인천관광기업지원센터 컨설팅 100회를 수행했다', asOf: '2025-11', numbers: '컨설팅 100회', evidenceLoc: '2026 제안서 / 컨설팅 일지' }),
  card({ id: 'CARD-PER-004', type: '수행실적', areaId: 'AR-4', claim: '서울시 청년인생설계학교 수료자 700명(2025)', asOf: '2026-01', numbers: '수료 700명', evidenceLoc: '2026 제안서 / 수료자 명단(개인정보 제외 요약 필요)' }),
  card({ id: 'CARD-PER-005', type: '수행실적', areaId: 'AR-4', claim: '동아대 인턴 프로그램을 운영했다', asOf: '2025-11', evidenceLoc: '2026 제안서' }),
  card({ id: 'CARD-PER-006', type: '수행실적', areaId: 'AR-3', claim: '기업 퇴직자 전직지원 사업을 수행했다(고객사명 비공개)', asOf: '2025-11', evidenceLoc: '내부 사업 기록', externalAiAllowed: false }),
  card({ id: 'CARD-PER-007', type: '수행실적', areaId: 'AR-1', claim: '관계사 위너스제이엠이 고용서비스 위탁사업을 수행했다', entity: '관계사', entityName: '위너스제이엠', asOf: '2025-11', evidenceLoc: '관계사 제공 자료', usage: '참고' }),
  card({ id: 'CARD-PER-008', type: '수행실적', areaId: 'AR-1', claim: '2019년 대형 위탁사업을 수행했다(수행 여부 미확인, 사용 금지)', asOf: '2019-12', evidenceLoc: '근거 없음', status: 'banned', usage: '참고' }),
  // 인프라
  card({ id: 'CARD-INF-001', type: '인프라', areaId: 'AR-1', claim: '본사 및 직영지사 21개를 운영한다', asOf: '2025-11', numbers: '직영지사 21개', evidenceLoc: '2026 운영제안서 조직도(2025.11)', usage: '일반 경험', ...confirmed, confirmedAt: '2025-11-28' }),
  card({ id: 'CARD-INF-002', type: '인프라', areaId: 'AR-2', claim: '경찰전직지원센터 6개를 운영한다', asOf: '2025-11', numbers: '센터 6개', evidenceLoc: '2026 운영제안서' }),
  // 인력
  card({ id: 'CARD-STF-001', type: '인력', areaId: 'AR-1', claim: '취업컨설턴트 275명 등 인력 298명(2025.11.06 기준)', asOf: '2025-11', numbers: '298명 (컨설턴트 275명)', evidenceLoc: '2026 운영제안서 조직도', ...confirmed, confirmedAt: '2025-11-28' }),
  card({ id: 'CARD-STF-002', type: '인력', areaId: 'AR-6', claim: '관광 분야 현직 컨설턴트 풀 52명(호텔·여행·항공·MICE·카지노·AI)', asOf: '2026-10', numbers: '52명', evidenceLoc: '컨설턴트 풀 명부(비공개, 요약만 사용)', usage: '일반 경험', ...confirmed }),
  card({ id: 'CARD-STF-003', type: '인력', areaId: 'AR-2', claim: '전직지원 사업에서 비상근 컨설턴트 운영 체계를 운영했다', asOf: '2026-02', evidenceLoc: '내부 운영 매뉴얼(확인 필요)' }),
  // 프로그램
  card({ id: 'CARD-PRG-001', type: '프로그램', areaId: 'AR-1', claim: '버크만 진단 도구를 활용한 컨설팅을 제공한다', asOf: '2026-09', evidenceLoc: '버크만인터내셔널 협력 문서', programState: '정식', ...confirmed }),
  card({ id: 'CARD-PRG-002', type: '프로그램', areaId: 'AR-1', claim: '진로가이드 검사를 제공한다', asOf: '2026-09', evidenceLoc: '운영 매뉴얼', programState: '정식', ...confirmed }),
  card({ id: 'CARD-PRG-003', type: '프로그램', areaId: 'AR-1', claim: '진단 기반 유형별 컨설팅 프로그램(시범 운영)', asOf: '2026-06', evidenceLoc: '시범 운영 보고서(확인 필요)', programState: '시범' }),
  card({ id: 'CARD-PRG-004', type: '프로그램', areaId: 'AR-1', claim: '동영상 이력서 「마루온」(특허)을 운영한다', asOf: '2026-09', evidenceLoc: '특허증 사본', programState: '정식', ...confirmed }),
  card({ id: 'CARD-PRG-005', type: '프로그램', areaId: 'AR-1', claim: '잡 매니저 시스템(개발 중, 사용 금지)', asOf: '2026-06', evidenceLoc: '개발 계획서', programState: '개발 중', status: 'banned', usage: '참고' }),
  card({ id: 'CARD-PRG-006', type: '프로그램', areaId: 'AR-6', claim: '관광일자리센터 운영 중 매칭데이를 운영했다', asOf: '2025-11', evidenceLoc: '2026 제안서 / 매칭데이 운영 기록(확인 필요)', programState: '정식' }),
  // 인증
  card({ id: 'CARD-CRT-001', type: '인증', areaId: 'AR-1', claim: '고용노동부 고용서비스 우수기관 재인증을 받았다', asOf: '2026-03', evidenceLoc: '인증서 사본', ...confirmed }),
  card({ id: 'CARD-CRT-002', type: '인증', areaId: 'AR-1', claim: '가족친화기업 인증을 받았다', asOf: '2026-03', evidenceLoc: '인증서 사본', ...confirmed }),
  // 네트워크
  card({ id: 'CARD-NET-001', type: '네트워크', areaId: 'AR-6', claim: '관광 기업과 채용 협력 관계를 맺고 있다(기업명·직무·인원 문서 미확보)', asOf: '2026-11', evidenceLoc: '협력 문서 없음' }),
  card({ id: 'CARD-NET-002', type: '네트워크', areaId: 'AR-3', claim: '한국경영자총협회와 제휴하고 있다', asOf: '2026-05', evidenceLoc: '제휴 협약서', ...confirmed }),
  card({ id: 'CARD-NET-003', type: '네트워크', areaId: 'AR-1', claim: '버크만인터내셔널과 협력하고 있다', asOf: '2026-05', evidenceLoc: '협력 협약서', ...confirmed }),
  // 성과
  card({ id: 'CARD-RES-001', type: '성과', areaId: 'AR-6', claim: '관광일자리센터 3개년 목표 달성률 100~111%(제안서 기재)', asOf: '2025-11', numbers: '달성률 100~111%', evidenceLoc: '2026 제안서 / 공사 결과보고서(확인 필요)' }),
  card({ id: 'CARD-RES-002', type: '성과', areaId: 'AR-6', claim: '2024년 관광일자리센터 취업자 수 실적', asOf: '2025-11', numbers: '2024 취업자: 258명', evidenceLoc: 'RFP 성과목표 표(2024년 실적)' }),
  card({ id: 'CARD-RES-003', type: '성과', areaId: 'AR-6', claim: '2024년 관광일자리센터 취업자 수 실적(제안서 본문 표기)', asOf: '2025-11', numbers: '2024 취업자: 260명', evidenceLoc: '2026 제안서 본문' }),
  // 연구
  card({ id: 'CARD-RSC-001', type: '연구', areaId: 'AR-3', claim: 'JM 생애설계 트렌드 연구', asOf: '2026-04', evidenceLoc: '내부 보고서', usage: '참고' }),
  card({ id: 'CARD-RSC-002', type: '연구', areaId: 'AR-6', claim: '관광기업 일자리 수요조사 결과', asOf: '2025-03', evidenceLoc: '2025 수요조사 결과 보고서', usage: '참고' }),
];
