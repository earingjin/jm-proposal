import { useMemo, useState } from 'react';
import type { Analysis, MatrixCell, Strength, SupplementMethod, Verdict } from '@jm/shared';
import { api, ApiError } from '../api/client';
import { useGet, useMutate } from '../api/hooks';
import { Async, Banner, Chip, SourceBadge } from '../components/ui';
import { CardLink } from '../components/refs';
import { CardChooser, useUsableCards } from '../components/strategy';
import { JobButton } from '../components/job';
import { useBid } from './BidLayout';

const STRENGTHS: Strength[] = ['강', '보통', '약', '없음'];
const VERDICTS: Verdict[] = ['강점', '보통', '보완', '위험'];
const SUPPLEMENTS: SupplementMethod[] = ['', '파트너', '신규 확보', '계획 표현', '추가 자료 요청'];
const TONE: Record<Verdict, 'success' | 'neutral' | 'warning' | 'error'> = { 강점: 'success', 보통: 'neutral', 보완: 'warning', 위험: 'error' };

export default function Matrix() {
  const { bidId, locked, ov } = useBid();
  const q = useGet<MatrixCell[] | null>(`/bids/${bidId}/matrix`);
  const a = useGet<Analysis | null>(`/bids/${bidId}/analysis`);
  const { usable } = useUsableCards(bidId);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const save = useMutate((cells: MatrixCell[]) => api.put(`/bids/${bidId}/matrix`, cells));
  const need = useMutate((text: string) => api.post(`/bids/${bidId}/needs`, { text }));
  const items = useMemo(() => [...(a.data?.evalItems ?? [])].sort((x, y) => y.points - x.points), [a.data]);
  const edit = (cells: MatrixCell[], id: string, patch: Partial<MatrixCell>, name: string) => {
    setErr('');
    const next = cells.map((c) => (c.evalItemId === id ? { ...c, ...patch } : c));
    save.mutate(next, { onError: (e: ApiError) => setErr(e.message) });
    if (patch.supplement === '추가 자료 요청') need.mutate(`${name}: 추가 자료 필요`);
  };
  return (
    <>
      <div className="page-title"><h1>평가항목 × 역량 매트릭스</h1><span className="muted small">배점 높은 항목부터, 어떤 회사 근거로 받쳐지는지 봅니다</span></div>
      <div className="mb2"><JobButton bidId={bidId} kind="strategy" label={q.data ? '전략 다시 생성' : '전략 생성'} locked={locked} disabledReason={ov.bid.stageStatus['1'] === 'done' ? null : '먼저 1단계에서 RFP 분석을 실행하세요'} /></div>
      {err && <Banner tone="error">{err}</Banner>}
      <Async q={q} empty="아직 매트릭스가 없습니다. 「전략 생성」을 누르세요.">
        {(cells) => cells && (() => {
          const by = new Map(cells.map((c) => [c.evalItemId, c]));
          const weak = items.filter((i) => { const c = by.get(i.id); return c && (c.verdict === '보완' || c.verdict === '위험'); });
          return (<>
            <Banner tone={weak.length ? 'warning' : 'success'}>보완·위험 칸 <strong data-testid="weak-count">{weak.length}</strong>개{weak.length ? ` — ${weak.map((w) => w.name).join(', ')}` : ''}</Banner>
            <div className="table-wrap"><table aria-label="평가항목 × 역량 매트릭스"><thead><tr><th>평가항목</th><th>배점</th><th>근거 카드</th><th>강도</th><th>판정</th><th>보완 방법</th><th>메모</th></tr></thead>
              <tbody>{items.map((it) => { const c = by.get(it.id); if (!c) return null; const dis = locked || save.isPending; return (
                <tr key={it.id} data-matrix={it.id} style={c.verdict === '위험' || c.verdict === '보완' ? { background: 'var(--warning-soft)' } : undefined}>
                  <td><strong>{it.name}</strong>{(it.quantitative || it.price) && <div className="muted small">{it.price ? '가격' : '계량'}</div>}</td>
                  <td className="nowrap">{it.points}점</td>
                  <td>
                    <div className="row">{c.cardIds.length ? c.cardIds.map((id) => <CardLink key={id} id={id} />) : <span className="muted small">연결된 카드 없음</span>}</div>
                    <button className="btn sm mt1" disabled={dis} onClick={() => setOpen(open === it.id ? null : it.id)}>{open === it.id ? '닫기' : '카드 연결·해제'}</button>
                    {open === it.id && <div className="mt1"><CardChooser label={`${it.name} 카드 선택`} cards={usable} value={c.cardIds} disabled={dis} onChange={(v) => edit(cells, it.id, { cardIds: v }, it.name)} /><div className="muted small">사용 금지·G2 제외 카드는 목록에 나오지 않습니다.</div></div>}
                  </td>
                  <td><select aria-label={`${it.name} 강도`} disabled={dis} value={c.strength} onChange={(e) => edit(cells, it.id, { strength: e.target.value as Strength }, it.name)}>{STRENGTHS.map((s) => <option key={s}>{s}</option>)}</select></td>
                  <td><div className="col"><Chip tone={TONE[c.verdict]}>{c.verdict}</Chip><select aria-label={`${it.name} 판정`} disabled={dis} value={c.verdict} onChange={(e) => edit(cells, it.id, { verdict: e.target.value as Verdict }, it.name)}>{VERDICTS.map((s) => <option key={s}>{s}</option>)}</select><SourceBadge source={c.source} /></div></td>
                  <td>{c.verdict === '보완' || c.verdict === '위험' ? <select aria-label={`${it.name} 보완 방법`} disabled={dis} value={c.supplement} onChange={(e) => edit(cells, it.id, { supplement: e.target.value as SupplementMethod }, it.name)}>{SUPPLEMENTS.map((s) => <option key={s} value={s}>{s || '선택'}</option>)}</select> : <span className="muted small">-</span>}</td>
                  <td className="small">{c.note}</td>
                </tr>); })}</tbody></table></div>
          </>);
        })()}
      </Async>
    </>
  );
}
