import { useEffect, useState } from 'react';
import { themeAllPass, themeComplete } from '@jm/shared';
import type { Analysis, WinTheme } from '@jm/shared';
import { api, ApiError } from '../api/client';
import { useGet, useMutate } from '../api/hooks';
import { Async, Banner, Chip, Field, SourceBadge } from '../components/ui';
import { CardLink } from '../components/refs';
import { CardChooser, useUsableCards } from '../components/strategy';
import { DecisionPanel } from '../components/decision';
import { JobButton } from '../components/job';
import { useBid } from './BidLayout';

function ThemeCard({ t, a, all, selectedCount, locked, onSave, onSelect, usable }: {
  t: WinTheme; a: Analysis; all: WinTheme[]; selectedCount: number; locked: boolean; usable: ReturnType<typeof useUsableCards>['usable'];
  onSave: (t: WinTheme) => void; onSelect: (id: string, on: boolean) => void;
}) {
  const [d, setD] = useState(t);
  useEffect(() => setD(t), [t]);
  const dirty = JSON.stringify(d) !== JSON.stringify(t);
  const comp = themeComplete(d); const pass = themeAllPass(t); const failed = t.checks.filter((c) => c.result === 'fail');
  const placeholder = [d.how, d.evidence, d.benefit].some((v) => v.trim() === '확인 필요');
  const cardsById = new Map(usable.map((c) => [c.id, c]));
  const unconfirmed = d.cardIds.filter((id) => cardsById.get(id)?.status === 'unconfirmed');
  const canSelect = comp.complete && pass && !placeholder && !dirty && (t.selected || selectedCount < 3);
  const why = !comp.complete ? `빈 칸: ${comp.missing.join(', ')}` : placeholder ? '「확인 필요」로 남은 칸이 있습니다' : !pass ? '차별화 검증 탈락' : dirty ? '먼저 저장하세요' : !t.selected && selectedCount >= 3 ? '테마는 3개까지만 선택할 수 있습니다' : '';
  const kpiToggle = (id: string) => setD({ ...d, kpiIds: d.kpiIds.includes(id) ? d.kpiIds.filter((x) => x !== id) : [...d.kpiIds, id] });
  return (
    <section className="card" data-theme={t.id} style={t.selected ? { borderColor: 'var(--secondary)', borderWidth: 2 } : undefined}>
      <div className="card-h">
        <h3>{t.id} · {t.name}</h3>
        {t.selected && <Chip tone="secondary">선택</Chip>}
        {comp.complete && !placeholder ? <Chip tone="success">완성</Chip> : <Chip tone="neutral">미완성</Chip>}
        {failed.length > 0 ? <Chip tone="error">탈락</Chip> : <Chip tone="success">검증 통과</Chip>}
        <SourceBadge source={t.source} />
      </div>
      <div className="grid2">
        <Field label="① 발주처 문제 (1단계 핵심 관심사)"><select aria-label={`${t.id} 발주처 문제`} disabled={locked} value={d.hotButtonId} onChange={(e) => setD({ ...d, hotButtonId: e.target.value })}><option value="">선택</option>{a.hotButtons.map((h) => <option key={h.id} value={h.id}>{h.id} {h.text.slice(0, 50)}</option>)}</select></Field>
        <Field label="④ 발주처 이익 (성과지표)"><div className="col">{a.kpis.map((k) => <label key={k.id} className="row small"><input type="checkbox" disabled={locked} checked={d.kpiIds.includes(k.id)} onChange={() => kpiToggle(k.id)} />{k.id} {k.name}</label>)}</div></Field>
      </div>
      <Field label="② JM 근거 (카드)" hint="미확인 카드는 「확인 필요」 표시와 함께 들어갑니다. 사용 금지·G2 제외 카드는 고를 수 없습니다.">
        <CardChooser label={`${t.id} 카드 선택`} cards={usable} value={d.cardIds} disabled={locked} onChange={(v) => setD({ ...d, cardIds: v })} />
      </Field>
      {unconfirmed.length > 0 && <Banner tone="warning">미확인 카드 {unconfirmed.length}건({unconfirmed.join(', ')})에 기댄 테마입니다. 본문에서는 계획 표현으로 쓰이며 확정 표현은 쓰지 않습니다.</Banner>}
      <Field label="③ 실행 방법"><textarea aria-label={`${t.id} 실행 방법`} rows={2} disabled={locked} value={d.how} onChange={(e) => setD({ ...d, how: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="④ 발주처 이익 (문구)"><textarea aria-label={`${t.id} 발주처 이익`} rows={2} disabled={locked} value={d.benefit} onChange={(e) => setD({ ...d, benefit: e.target.value })} /></Field>
        <Field label="⑤ 증빙"><textarea aria-label={`${t.id} 증빙`} rows={2} disabled={locked} value={d.evidence} onChange={(e) => setD({ ...d, evidence: e.target.value })} /></Field>
      </div>
      <div className="small mb1"><strong>차별화 검증 4문항</strong></div>
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{t.checks.map((c) => <li key={c.key}><Chip tone={c.result === 'pass' ? 'success' : 'error'}>{c.result === 'pass' ? '예' : '아니오'}</Chip> <strong>{c.label}</strong> — {c.reason}</li>)}</ul>
      {failed.length > 0 && <Banner tone="error">탈락: {failed.map((c) => `${c.label}(${c.reason})`).join(' / ')}</Banner>}
      <div className="row mt1">
        <button className="btn" disabled={locked || !dirty} onClick={() => onSave(d)}>저장</button>
        <label className="row"><input type="checkbox" aria-label={`${t.id} 선택`} disabled={locked || !canSelect} checked={t.selected} onChange={(e) => onSelect(t.id, e.target.checked)} />테마로 선택</label>
        {why && <span className="muted small">{why}</span>}
        {d.cardIds.map((id) => <CardLink key={id} id={id} />)}
      </div>
      <span hidden>{all.length}</span>
    </section>
  );
}

export default function Themes() {
  const { bidId, locked, ov } = useBid();
  const q = useGet<WinTheme[] | null>(`/bids/${bidId}/win-themes`);
  const a = useGet<Analysis | null>(`/bids/${bidId}/analysis`);
  const { usable } = useUsableCards(bidId);
  const [err, setErr] = useState('');
  const save = useMutate((list: WinTheme[]) => api.put(`/bids/${bidId}/win-themes`, list));
  const put = (list: WinTheme[]) => { setErr(''); save.mutate(list, { onError: (e: ApiError) => setErr(e.message) }); };
  return (
    <>
      <div className="page-title"><h1>승부 테마·집중 검토②</h1><span className="muted small">이번 입찰의 승부수 후보 중 최대 3개를 고릅니다</span></div>
      <div className="mb2"><JobButton bidId={bidId} kind="strategy" label={q.data ? '전략 다시 생성' : '전략 생성'} locked={locked} disabledReason={ov.bid.stageStatus['1'] === 'done' ? null : '먼저 1단계에서 RFP 분석을 실행하세요'} /></div>
      {err && <Banner tone="error">{err}</Banner>}
      <Async q={q} empty="아직 테마 후보가 없습니다. 「전략 생성」을 누르세요.">
        {(list) => list && a.data && (<>
          <Banner tone="info">선택된 테마 <strong data-testid="sel-count">{list.filter((t) => t.selected).length}</strong>/3 · 5칸이 모두 차고 차별화 검증을 모두 통과한 테마만 선택할 수 있습니다.</Banner>
          {list.map((t) => <ThemeCard key={t.id} t={t} a={a.data!} all={list} usable={usable} locked={locked} selectedCount={list.filter((x) => x.selected).length}
            onSave={(nt) => put(list.map((x) => (x.id === nt.id ? nt : x)))} onSelect={(id, on) => put(list.map((x) => (x.id === id ? { ...x, selected: on } : x)))} />)}
          <h2 className="mt3 mb1">집중 검토 ②</h2>
          <DecisionPanel bidId={bidId} kind="G3" locked={locked} disabledReason={list.some((t) => t.selected) ? null : '선택된 테마가 없습니다'} />
        </>)}
      </Async>
    </>
  );
}
