import { type ReactNode, useEffect } from 'react';
import type { CardStatus, Source } from '@jm/shared';
import type { UseQueryResult } from '@tanstack/react-query';

export const SOURCE_LABEL: Record<Source, string> = { sample: '내장 예시', ai: '실제 AI 분석', human: '사람 입력' };
/** 모든 분석·전략·평가 결과 블록에 붙이는 출처 라벨 (PLAN v1.0 8.2) */
export function SourceBadge({ source }: { source: Source | undefined }) {
  const s = source ?? 'sample';
  return <span className={`src ${s}`} title="이 결과의 출처">{SOURCE_LABEL[s]}</span>;
}
export type Tone = 'success' | 'info' | 'warning' | 'error' | 'neutral' | 'primary' | 'secondary' | 'tertiary';
export function Chip({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return <span className={`chip ${tone}`} title={title}>{children}</span>;
}
// 상태는 색 + 글자 라벨을 함께 쓴다 (PRD FE-00)
export const CARD_STATUS: Record<CardStatus, { label: string; tone: Tone; mark: string }> = {
  confirmed: { label: '확인됨', tone: 'success', mark: '✔' }, unconfirmed: { label: '미확인', tone: 'warning', mark: '!' }, banned: { label: '사용 금지', tone: 'error', mark: '✖' },
};
export function CardStatusChip({ status }: { status: CardStatus }) { const s = CARD_STATUS[status]; return <Chip tone={s.tone}>{s.mark} {s.label}</Chip>; }
export const SEVERITY: Record<string, { tone: Tone; mark: string }> = { 높음: { tone: 'error', mark: '▲' }, 중간: { tone: 'warning', mark: '■' }, 낮음: { tone: 'neutral', mark: '▽' } };
export function SeverityChip({ v }: { v: string }) { const s = SEVERITY[v] ?? SEVERITY['낮음']; return <Chip tone={s.tone}>{s.mark} {v}</Chip>; }

export function Spinner() { return <span className="spinner" role="status" aria-label="불러오는 중" />; }

/** 목록·조회 화면의 네 상태(빈 상태 / 불러오는 중 / 오류 / 정상)를 한곳에서 처리 (PRD 2.3-②) */
export function Async<T>({ q, empty, children, isEmpty }: { q: UseQueryResult<T, Error>; empty?: ReactNode; isEmpty?: (d: T) => boolean; children: (d: T) => ReactNode }) {
  if (q.isLoading) return <div className="state-box"><Spinner /> 불러오는 중…</div>;
  if (q.isError) return <div className="state-box" role="alert"><div className="err-text">오류: {q.error.message}</div><button className="btn mt1" onClick={() => void q.refetch()}>다시 시도</button></div>;
  const d = q.data as T;
  if (d == null || (Array.isArray(d) && d.length === 0) || isEmpty?.(d)) return <div className="state-box">{empty ?? '표시할 내용이 없습니다'}</div>;
  return <>{children(d)}</>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between mb2"><h2>{title}</h2><button className="btn sm" onClick={onClose} aria-label="닫기">닫기</button></div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return <label className="field"><span>{label} {hint && <span className="hint">{hint}</span>}</span>{children}{error && <span className="err-text" role="alert">{error}</span>}</label>;
}
export function Banner({ tone, children }: { tone: 'error' | 'warning' | 'info' | 'success'; children: ReactNode }) { return <div className={`banner ${tone}`} role={tone === 'error' ? 'alert' : undefined}>{children}</div>; }
export const fmtDate = (s?: string) => (s ? s.slice(0, 10) : '-');
export const fmtTime = (s?: string) => (s ? new Date(s).toLocaleString('ko-KR', { hour12: false }) : '-');
export const won = (n: number) => `${n.toLocaleString('ko-KR')}천원`;

/** 아이콘 시스템(보드 06): 24px 격자, 2px 선, 둥근 끝. 색은 currentColor */
const ICONS: Record<string, string> = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10M10 19.5v-5h4v5',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c.8-3.6 3.7-5.5 7.5-5.5s6.7 1.9 7.5 5.5',
  job: 'M4 8h16v11H4zM9 8V5.5h6V8M4 13h16',
  edu: 'M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 11.7V16c1.4 1.3 3.2 2 5.5 2s4.1-.7 5.5-2v-4.3',
  calendar: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4',
  chart: 'M5 20v-6M10 20V9M15 20v-9M20 20V5',
  doc: 'M6 3.5h8l4 4V20.5H6zM14 3.5v4h4M9 12h6M9 16h6',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5h4',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l1.8-1-1.5-2.6-2 .6a7 7 0 0 0-1.5-.9L15.4 6h-3l-.4 2.1a7 7 0 0 0-1.5.9l-2-.6L7 10.1 8.8 12l-1.8 1.9L8.5 16.5l2-.6c.5.4 1 .7 1.5.9l.4 2.1h3l.4-2.1c.5-.2 1-.5 1.5-.9l2 .6 1.5-2.6z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2-2.5 3.6M12 17.2v.1',
  check: 'M5 12.5 10 17.5 19 7',
  arrow: 'M9 5l7 7-7 7',
};
export type IconName = keyof typeof ICONS;
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}
