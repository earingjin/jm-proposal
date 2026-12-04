export type Stage = 1 | 2 | 3 | 4;
export const SCREENS: { key: string; stage: Stage | 0; label: string }[] = [
  { key: 'sources', stage: 1, label: '자료 등록' },
  { key: 'analysis', stage: 1, label: 'RFP 분석 결과' },
  { key: 'fit', stage: 2, label: '적합도·집중 검토①' },
  { key: 'matrix', stage: 2, label: '평가항목 × 역량 매트릭스' },
  { key: 'themes', stage: 2, label: '승부 테마·집중 검토②' },
  { key: 'programs', stage: 2, label: '신규사업·예산 검산' },
  { key: 'outline', stage: 3, label: '목차·분량' },
  { key: 'editor', stage: 3, label: '페이지 편집' },
  { key: 'crosswalk', stage: 3, label: '조견표·테마 추적' },
  { key: 'review', stage: 4, label: '규칙 검사·모의 평가' },
  { key: 'comments', stage: 4, label: '의견 처리' },
  { key: 'rehearsal', stage: 4, label: '리허설' },
  { key: 'submit', stage: 4, label: '제출·검토③·출력' },
];
export const STAGES: { n: Stage; label: string }[] = [{ n: 1, label: '분석' }, { n: 2, label: '전략' }, { n: 3, label: '작성' }, { n: 4, label: '평가·보강' }];
export const STAGE_STATUS_LABEL: Record<string, { text: string; tone: 'neutral' | 'primary' | 'success' | 'warning' }> = {
  waiting: { text: '대기', tone: 'neutral' }, active: { text: '진행중', tone: 'primary' }, done: { text: '완료', tone: 'success' }, recheck: { text: '재확인 필요', tone: 'warning' },
};
/** 서버가 주는 화면 이름(예: 'outline')이나 절대 경로를 실제 경로로 바꾼다 */
export function routeFor(bidId: string, key: string): string {
  if (key.startsWith('/profile')) return `${key}${key.includes('?') ? '&' : '?'}from=${bidId}`; // 돌아올 입찰
  if (key.startsWith('/')) return key;
  if (key === 'overview') return `/bids/${bidId}`;
  return `/bids/${bidId}/${key}`;
}
export const stageOfPath = (path: string): Stage | 0 => { const seg = path.split('/')[3]; return (SCREENS.find((s) => s.key === seg)?.stage ?? 0) as Stage | 0; };
