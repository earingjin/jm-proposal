// 목업 시나리오: 화면의 빈 상태·불러오는 중·오류, 작업 실패, 부분 추출을 재현한다 (PRD 2.3).
export type ListState = 'normal' | 'empty' | 'loading' | 'error';
export interface Scenario { list: ListState; jobFail: boolean; partialExtract: boolean; latency: number }
const KEY = 'jm-mock-scenario';
const DEFAULT: Scenario = { list: 'normal', jobFail: false, partialExtract: false, latency: 150 };
export function getScenario(): Scenario {
  try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULT; }
}
export function setScenario(p: Partial<Scenario>) { localStorage.setItem(KEY, JSON.stringify({ ...getScenario(), ...p })); window.dispatchEvent(new Event('jm-scenario')); }
