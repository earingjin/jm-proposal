import { createContext, type ReactNode, useCallback, useContext, useState } from 'react';
import type { CapabilityCard, CardUsageRef, RfpRef } from '@jm/shared';
import { isStale } from '@jm/shared';
import { useGet } from '../api/hooks';
import { CardStatusChip, Chip, Modal, SourceBadge, Spinner } from './ui';

/** RFP 쪽수(인쇄면/PDF 물리 쪽 구분) + 누르면 원문 인용 펼침. 쪽수가 없으면 「미추출」 (빈칸을 다른 값으로 채우지 않는다) */
export function RfpRefView({ r }: { r: RfpRef | null | undefined }) {
  if (!r || (r.printedPage == null && r.pdfPage == null)) return <Chip tone="neutral" title="RFP에서 쪽수를 추출하지 못했습니다">미추출</Chip>;
  return (
    <details className="small">
      <summary>인쇄 {r.printedPage ?? '미추출'}면 · PDF {r.pdfPage ?? '미추출'}쪽</summary>
      <blockquote className="quote">{r.quote ?? '(인용문 없음)'}<div className="muted">{r.file}</div></blockquote>
    </details>
  );
}

const Ctx = createContext<(id: string) => void>(() => {});
export const useCardModal = () => useContext(Ctx);
type CardDetail = CapabilityCard & { usages: CardUsageRef[] };

export function CardProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<string | null>(null);
  const open = useCallback((x: string) => setId(x), []);
  return <Ctx.Provider value={open}>{children}{id && <CardModal id={id} onClose={() => setId(null)} />}</Ctx.Provider>;
}
export function CardLink({ id }: { id: string }) {
  const open = useCardModal();
  return <button className="btn sm" onClick={() => open(id)} title="카드 상세 열기">{id.replace('CARD-', '')}</button>;
}
export function CardView({ c }: { c: CardDetail }) {
  return (
    <div className="col">
      <div className="row"><strong>{c.id}</strong><CardStatusChip status={c.status} /><Chip tone="info">{c.type}</Chip><Chip tone="neutral">{c.usage}</Chip>{c.entity === '관계사' && <Chip tone="secondary">관계사</Chip>}{!c.externalAiAllowed && <Chip tone="neutral">🔒 외부 AI 사용 불가</Chip>}<SourceBadge source={c.source} /></div>
      <div>{c.claim}</div>
      <div className="small muted">기준일 {c.asOf}{isStale(c.asOf) && <> <Chip tone="warning">현행 확인 필요</Chip></>} · 수행 법인 {c.entity === '관계사' ? c.entityName : 'JM'}{c.numbers && <> · {c.numbers}</>}{c.programState && <> · 운영 {c.programState}</>}</div>
      <div className="small">증빙 위치: {c.evidenceLoc || <span className="err-text">없음</span>}</div>
      {c.status === 'confirmed' && <div className="small muted">확인자 {c.confirmedBy} · 확인일 {c.confirmedAt}</div>}
      <div className="small"><strong>사용처</strong> {c.usages.length === 0 ? <span className="muted">없음</span> : c.usages.map((u, i) => <Chip key={i} tone="neutral">{u.kind} {u.refId}</Chip>)}</div>
    </div>
  );
}
function CardModal({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useGet<CardDetail>(`/profile/cards/${id}`);
  return <Modal title="역량 카드" onClose={onClose}>{q.isLoading ? <Spinner /> : q.isError ? <div className="err-text">{q.error.message}</div> : <CardView c={q.data!} />}</Modal>;
}
