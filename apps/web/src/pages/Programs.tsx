import { useEffect, useMemo, useState } from 'react';
import { checkBudget, programStructure, scaleBudget } from '@jm/shared';
import type { Analysis, BudgetLine, NewProgram, NewProgramsDoc, OpsInputs } from '@jm/shared';
import { api, ApiError } from '../api/client';
import { useGet, useMutate } from '../api/hooks';
import { Async, Banner, Chip, Field, SourceBadge, won } from '../components/ui';
import { CardChooser, useUsableCards } from '../components/strategy';
import { DecisionPanel } from '../components/decision';
import { JobButton } from '../components/job';
import { useBid } from './BidLayout';

const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? 0 : Number(v));

export default function Programs() {
  const { bidId, locked, ov } = useBid();
  const q = useGet<NewProgramsDoc | null>(`/bids/${bidId}/new-programs`);
  const a = useGet<Analysis | null>(`/bids/${bidId}/analysis`);
  const { usable } = useUsableCards(bidId);
  const [doc, setDoc] = useState<NewProgramsDoc | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { if (q.data) setDoc(q.data); }, [q.data]);
  const dirty = !!doc && JSON.stringify(doc) !== JSON.stringify(q.data);
  const save = useMutate((d: NewProgramsDoc) => api.put(`/bids/${bidId}/new-programs`, d));
  const st = ov.bid.settings;
  // 입력하는 즉시 공유 패키지로 검산한다(서버 호출 없이)
  const calc = useMemo(() => doc && checkBudget({ items: doc.programs.flatMap((p) => p.budget), limit: doc.limit, fixedRatio: doc.ops.fixedRatio, fixedRatioCap: st.fixedRatioCap, staffCount: doc.ops.staffCount, minStaff: st.minStaff, nonResidentHours: doc.ops.nonResidentHours, minHours: st.minNonResidentHours }), [doc, st]);
  const setProg = (id: string, patch: Partial<NewProgram>) => setDoc((d) => d && { ...d, programs: d.programs.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const setLine = (pid: string, lid: string, patch: Partial<BudgetLine>) => setDoc((d) => d && { ...d, programs: d.programs.map((p) => (p.id === pid ? { ...p, budget: p.budget.map((l) => (l.id === lid ? { ...l, ...patch } : l)) } : p)) });
  const setOps = (patch: Partial<OpsInputs>) => setDoc((d) => d && { ...d, ops: { ...d.ops, ...patch } });
  const applyAdjust = () => setDoc((d) => { if (!d) return d; const all = d.programs.flatMap((p) => p.budget); const adj = new Map(scaleBudget(all, d.limit).map((l) => [l.id, l.amount])); return { ...d, programs: d.programs.map((p) => ({ ...p, budget: p.budget.map((l) => ({ ...l, amount: adj.get(l.id) ?? l.amount })) })) }; });
  const missingAll = doc?.programs.flatMap((p) => programStructure(p).map((m) => `${p.name || p.id}: ${m}`)) ?? [];
  return (
    <>
      <div className="page-title"><h1>신규사업·예산 검산</h1><span className="muted small">신규사업 템플릿과 예산·인력 한도를 바로 검산합니다</span></div>
      <div className="mb2"><JobButton bidId={bidId} kind="strategy" label={q.data ? '전략 다시 생성' : '전략 생성'} locked={locked} disabledReason={ov.bid.stageStatus['1'] === 'done' ? null : '먼저 1단계에서 RFP 분석을 실행하세요'} /></div>
      {err && <Banner tone="error">{err}</Banner>}
      <Async q={q} empty="아직 신규사업이 없습니다. 「전략 생성」을 누르세요.">
        {() => doc && calc && a.data && (<>
          {missingAll.length > 0 && <Banner tone="warning"><strong>필수 구조 누락</strong>: {missingAll.join(' / ')}</Banner>}
          <section className="card" aria-label="예산·인력 검산">
            <div className="card-h"><h2>예산·인력 검산</h2></div>
            <div className="row">
              <span>합계 <strong data-testid="budget-total">{won(calc.total)}</strong></span><span>한도 {won(doc.limit)}</span>
              <span>잔액 <strong data-testid="budget-remaining" style={{ color: calc.remaining < 0 ? 'var(--error)' : undefined }}>{won(calc.remaining)}</strong></span>
            </div>
            <div className="grid3 mt1">
              <Field label={`정액 부문 비율(%) · 상한 ${st.fixedRatioCap}`}><input type="number" aria-label="정액 비율" disabled={locked} value={doc.ops.fixedRatio} step="0.1" onChange={(e) => setOps({ fixedRatio: num(e.target.value) })} /></Field>
              <Field label={`상근 인원(명) · 최소 ${st.minStaff}`}><input type="number" aria-label="상근 인원" disabled={locked} value={doc.ops.staffCount} onChange={(e) => setOps({ staffCount: num(e.target.value) })} /></Field>
              <Field label={`비상주 시간(h) · 최소 ${st.minNonResidentHours.toLocaleString()}`}><input type="number" aria-label="비상주 시간" disabled={locked} value={doc.ops.nonResidentHours} onChange={(e) => setOps({ nonResidentHours: num(e.target.value) })} /></Field>
            </div>
            {calc.violations.length === 0 ? <Banner tone="success">모든 검산을 통과했습니다.</Banner> : calc.violations.map((v) => <Banner key={v.code} tone="error"><span data-violation={v.code}>{v.message}</span></Banner>)}
            {calc.over > 0 && <div className="row mt1"><span>초과 {won(calc.over)}</span><button className="btn" disabled={locked} onClick={applyAdjust}>조정안 적용(항목 비례 축소)</button><span className="muted small">적용하면 합계 {won(calc.adjusted?.reduce((s, l) => s + l.amount, 0) ?? 0)}로 한도 이내가 됩니다.</span></div>}
          </section>
          {doc.programs.map((p) => { const miss = programStructure(p); const sum = p.budget.reduce((s, l) => s + l.amount, 0); return (
            <section key={p.id} className="card" data-program={p.id}>
              <div className="card-h"><h3>{p.id} · {p.name || '(이름 없음)'}</h3>{miss.length ? <Chip tone="warning">필수 구조 누락 {miss.length}</Chip> : <Chip tone="success">11칸 완성</Chip>}<SourceBadge source={p.source} /></div>
              <div className="grid2">
                <Field label="① 발주처 문제"><select aria-label={`${p.id} 발주처 문제`} disabled={locked} value={p.hotButtonId} onChange={(e) => setProg(p.id, { hotButtonId: e.target.value })}><option value="">선택</option>{a.data!.hotButtons.map((h) => <option key={h.id} value={h.id}>{h.id} {h.text.slice(0, 40)}</option>)}</select></Field>
                <Field label="② 사업명"><input type="text" aria-label={`${p.id} 사업명`} disabled={locked} value={p.name} onChange={(e) => setProg(p.id, { name: e.target.value })} /></Field>
              </div>
              <Field label="② 한 줄 정의"><input type="text" disabled={locked} value={p.definition} onChange={(e) => setProg(p.id, { definition: e.target.value })} /></Field>
              <div className="grid2">
                <Field label="③ 대상·규모"><input type="text" disabled={locked} value={p.target} onChange={(e) => setProg(p.id, { target: e.target.value })} /></Field>
                <Field label="⑥ 발주처 자원 활용"><input type="text" disabled={locked} value={p.clientResources} onChange={(e) => setProg(p.id, { clientResources: e.target.value })} /></Field>
              </div>
              <Field label="④ 프로그램 내용"><textarea rows={2} disabled={locked} value={p.content} onChange={(e) => setProg(p.id, { content: e.target.value })} /></Field>
              <Field label="⑤ JM 근거(카드)"><CardChooser label={`${p.id} 카드`} cards={usable} value={p.cardIds} disabled={locked} onChange={(v) => setProg(p.id, { cardIds: v })} /></Field>
              <div className="small mb1"><strong>⑦ 예산</strong> (천원) — 이 사업 합계 {won(sum)}</div>
              <div className="table-wrap"><table aria-label={`${p.id} 예산`}><thead><tr><th>항목</th><th>금액(천원)</th><th>정액</th></tr></thead><tbody>{p.budget.map((l) => <tr key={l.id}><td>{l.name}</td><td><input type="number" aria-label={`${p.id} ${l.name} 금액`} disabled={locked} value={l.amount} style={{ width: 120 }} onChange={(e) => setLine(p.id, l.id, { amount: num(e.target.value) })} /></td><td>{l.fixed ? '정액' : '-'}</td></tr>)}</tbody></table></div>
              <div className="grid2 mt1">
                <Field label="⑧ 일정"><input type="text" disabled={locked} value={p.schedule} onChange={(e) => setProg(p.id, { schedule: e.target.value })} /></Field>
                <Field label="⑨ KPI">{<div className="col">{a.data!.kpis.map((k) => <label key={k.id} className="row small"><input type="checkbox" disabled={locked} checked={p.kpiIds.includes(k.id)} onChange={() => setProg(p.id, { kpiIds: p.kpiIds.includes(k.id) ? p.kpiIds.filter((x) => x !== k.id) : [...p.kpiIds, k.id] })} />{k.id} {k.name}</label>)}</div>}</Field>
              </div>
              <Field label="⑩ 신규 지표 기여"><input type="text" disabled={locked} value={p.indicatorContribution} onChange={(e) => setProg(p.id, { indicatorContribution: e.target.value })} /></Field>
              <Field label="⑪ 위험과 대응"><textarea rows={2} disabled={locked} value={p.risks} onChange={(e) => setProg(p.id, { risks: e.target.value })} /></Field>
              {miss.length > 0 && <Banner tone="warning">빈 칸: {miss.join(', ')}</Banner>}
            </section>); })}
          <div className="row mb2"><button className="btn primary" disabled={locked || !dirty || save.isPending} onClick={() => { setErr(''); save.mutate(doc, { onError: (e: ApiError) => setErr(e.message) }); }}>저장</button>{dirty && <span className="muted small">저장하지 않은 변경이 있습니다</span>}</div>
          <h2 className="mt3 mb1">집중 검토 ③ — 비용 확인</h2>
          <DecisionPanel bidId={bidId} kind="G4" locked={locked} disabledReason={dirty ? '먼저 저장하세요' : null} />
        </>)}
      </Async>
    </>
  );
}
