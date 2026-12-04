import { useMemo, useState } from 'react';
import type { CapabilityCard, DecisionState, Fit as FitT, MatrixCell, WinTheme } from '@jm/shared';
import { useGet } from '../api/hooks';
import { Async, Banner, CardStatusChip, Chip, SourceBadge } from '../components/ui';
import { JobButton } from '../components/job';
import { CardLink } from '../components/refs';
import { DecisionPanel } from '../components/decision';
import { useBid } from './BidLayout';

const TONE = (r: string) => (r === '충족' || r === '핵심' || r === '강함' || r === '가능' ? 'success' : r === '미충족' || r === '어려움' ? 'error' : 'warning') as 'success' | 'error' | 'warning';

type Choice = 'adopt' | 'exclude' | 'hold';
const CH_LABEL: Record<Choice, string> = { adopt: '채택', exclude: '제외', hold: '보류' };

function G2Panel({ bidId, fit, locked }: { bidId: string; fit: FitT; locked: boolean }) {
  const st = useGet<DecisionState>(`/bids/${bidId}/decisions`);
  const matrix = useGet<MatrixCell[] | null>(`/bids/${bidId}/matrix`);
  const themes = useGet<WinTheme[] | null>(`/bids/${bidId}/win-themes`);
  const cards = useGet<CapabilityCard[]>('/profile/cards');
  const ids = useMemo(() => [...new Set([...fit.items.flatMap((i) => i.cardIds), ...(matrix.data ?? []).flatMap((m) => m.cardIds), ...(themes.data ?? []).flatMap((t) => t.cardIds), ...(st.data?.excludedCardIds ?? [])])].sort(), [fit, matrix.data, themes.data, st.data]);
  const [choice, setChoice] = useState<Record<string, Choice>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const cur = (id: string): Choice => choice[id] ?? (st.data?.excludedCardIds.includes(id) ? 'exclude' : st.data?.heldCardIds.includes(id) ? 'hold' : 'adopt');
  const bulk = (c: Choice) => { const n = { ...choice }; picked.forEach((id) => { n[id] = c; }); setChoice(n); setPicked([]); };
  const byId = new Map((cards.data ?? []).map((c) => [c.id, c]));
  const content = () => JSON.stringify({ adopt: ids.filter((i) => cur(i) === 'adopt'), exclude: ids.filter((i) => cur(i) === 'exclude'), hold: ids.filter((i) => cur(i) === 'hold') });
  return (
    <DecisionPanel bidId={bidId} kind="G2" locked={locked} beforeContent={content}>
      <p className="small muted">이 입찰에서 쓸 회사 근거를 카드별로 채택·제외·보류합니다. <strong>제외한 카드는 전략·작성 화면에서 고를 수 없습니다.</strong></p>
      <div className="row mb1"><button className="btn sm" disabled={!picked.length} onClick={() => bulk('adopt')}>선택 채택</button><button className="btn sm" disabled={!picked.length} onClick={() => bulk('exclude')}>선택 제외</button><button className="btn sm" disabled={!picked.length} onClick={() => bulk('hold')}>선택 보류</button><span className="muted small">{picked.length}건 선택</span></div>
      <div className="table-wrap"><table aria-label="G2 카드 목록"><thead><tr><th /><th>카드</th><th>주장 문장</th><th>상태</th><th>이 입찰에서</th></tr></thead>
        <tbody>{ids.map((id) => { const c = byId.get(id); const k = cur(id); return (
          <tr key={id} data-g2={id}><td><input type="checkbox" aria-label={`${id} 선택`} checked={picked.includes(id)} onChange={(e) => setPicked(e.target.checked ? [...picked, id] : picked.filter((x) => x !== id))} /></td>
            <td><CardLink id={id} /></td><td className="small">{c?.claim}</td><td>{c && <CardStatusChip status={c.status} />}</td>
            <td><Chip tone={k === 'adopt' ? 'success' : k === 'exclude' ? 'error' : 'warning'}>{CH_LABEL[k]}</Chip></td></tr>); })}</tbody></table></div>
      <p className="small muted mt1">아래 「결정 저장」을 누르면 위 선택이 이 입찰에 반영됩니다.</p>
    </DecisionPanel>
  );
}

export default function Fit() {
  const { bidId, locked, ov } = useBid();
  const q = useGet<FitT | null>(`/bids/${bidId}/fit`);
  const g1 = ov.decisions.current.G1;
  return (
    <>
      <div className="page-title"><h1>사업 적합도 판정</h1><span className="muted small">참여할 만한지 RFP 분석과 역량 프로파일을 대조합니다</span></div>
      <div className="mb2"><JobButton bidId={bidId} kind="fit" label={q.data ? '다시 판정' : '적합도 판정 실행'} locked={locked} disabledReason={ov.bid.stageStatus['1'] === 'done' ? null : '먼저 1단계에서 RFP 분석을 실행하세요'} /></div>
      <Async q={q} empty="아직 판정 결과가 없습니다. 「적합도 판정 실행」을 누르세요.">
        {(fit) => fit && (<>
          <section className="card"><div className="card-h"><h2>판정 6항목</h2><SourceBadge source={fit.source} /></div>
            <div className="table-wrap"><table aria-label="적합도 판정"><thead><tr><th>항목</th><th>결과</th><th>설명</th><th>근거 카드</th></tr></thead>
              <tbody>{fit.items.map((i) => <tr key={i.key} data-fit={i.key}><td><strong>{i.label}</strong></td><td><Chip tone={TONE(i.result)}>{i.result}</Chip></td><td className="small">{i.explanation}</td><td>{i.cardIds.length ? <div className="row">{i.cardIds.map((c) => <CardLink key={c} id={c} />)}</div> : <span className="muted small">-</span>}</td></tr>)}</tbody></table></div>
            <div className="row mt2"><strong>종합 추천</strong><Chip tone="primary">{fit.recommendation}</Chip><span className="disclaimer">추천이며 참여 결정은 사람이 합니다.</span></div>
            <div className="small muted mt1">{fit.recommendationNote}</div>
          </section>
          {g1 && g1.result !== '승인' && <Banner tone="warning">G1이 「{g1.result}」입니다. 2·3단계 화면과 AI 작업은 계속 쓸 수 있고, 4단계 「제출 승인」만 막힙니다.</Banner>}
          <h2 className="mt3 mb1">집중 검토 ①</h2>
          <DecisionPanel bidId={bidId} kind="G1" locked={locked} />
          <G2Panel bidId={bidId} fit={fit} locked={locked} />
        </>)}
      </Async>
    </>
  );
}
