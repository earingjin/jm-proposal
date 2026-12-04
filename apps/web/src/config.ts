// 환경 설정 한 곳: 목업 API ↔ 실제 API 전환 (PRD FE-00). .env의 VITE_API_MODE만 바꾸면 된다.
export type ApiMode = 'mock' | 'real';
export const config = {
  apiMode: (import.meta.env.VITE_API_MODE === 'real' ? 'real' : 'mock') as ApiMode,
  apiBase: '/api',
};
