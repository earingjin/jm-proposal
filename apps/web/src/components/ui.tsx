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
