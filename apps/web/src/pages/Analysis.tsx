import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { leverRanking } from '@jm/shared';
import type { Analysis as AnalysisT, AnalysisKind, BidSource, ChecklistState, ReqLevel } from '@jm/shared';
import { api, ApiError } from '../api/client';
import { useGet, useMutate } from '../api/hooks';
import { Async, Banner, Chip, Field, Modal, SourceBadge } from '../components/ui';
import { JobButton } from '../components/job';
import { CardLink, RfpRefView } from '../components/refs';
import { hasRfp } from './Sources';
import { useBid } from './BidLayout';

type FieldDef = { key: string; label: string; multiline?: boolean };
function EditModal({ bidId, kind, itemId, item, fields, onClose }: { bidId: string; kind: AnalysisKind; itemId: string; item: Record<string, unknown>; fields: FieldDef[]; onClose: () => void }) {
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(fields.map((f) => [f.key, String(item[f.key] ?? '')])));
  const [err, setErr] = useState<ApiError | null>(null);
  const save = useMutate((body: Record<string, string>) => api.patch(`/bids/${bidId}/analysis/${kind}/${itemId}`, body), onClose);
  return (
    <Modal title={`항목 수정 — ${itemId}`} onClose={onClose}>
      <div className="col">{fields.map((f) => <Field key={f.key} label={f.label}>{f.multiline ? <textarea rows={4} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} /> : <input type="text" value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}</Field>)}</div>
      <p className="small muted mt1">저장하면 이 항목의 출처가 <strong>사람 입력</strong>으로 바뀌고, 다시 분석해도 덮어쓰지 않습니다.</p>
      {err && <div className="err-text" role="alert">{err.message}</div>}
      <div className="row mt2"><button className="btn primary" onClick={() => save.mutate(v, { onError: setErr })}>저장</button><button className="btn" onClick={onClose}>취소</button></div>
    </Modal>
  );
}

const STATE_LABEL: Record<ChecklistState, string> = { met: '충족', unmet: '미충족', check: '확인 필요' };
const STATE_TONE: Record<ChecklistState, 'success' | 'error' | 'warning'> = { met: 'success', unmet: 'error', check: 'warning' };

function Sec({ no, title, source, children, id }: { no: string; title: string; source?: 'sample' | 'ai' | 'human'; children: React.ReactNode; id: string }) {
  return <section className="card" id={id} aria-labelledby={`${id}-h`}><div className="card-h"><span className="chip primary en">{no}</span><h2 id={`${id}-h`}>{title}</h2><SourceBadge source={source} /></div>{children}</section>;
}

export default function Analysis() {
  const { bidId, ov, locked } = useBid();
  const q = useGet<AnalysisT | null>(`/bids/${bidId}/analysis`);
  const src = useGet<BidSource[]>(`/bids/${bidId}/sources`);
  const [edit, setEdit] = useState<{ kind: AnalysisKind; id: string; item: Record<string, unknown>; fields: FieldDef[] } | null>(null);
  const [fLevel, setFLevel] = useState('');
  const [fEval, setFEval] = useState('');
  const [fPage, setFPage] = useState('');
  const setState = useMutate((v: { id: string; state: ChecklistState }) => api.patch(`/bids/${bidId}/analysis/checklists/${v.id}`, { state: v.state }));
  const rfpOk = hasRfp(src.data);
  const cutoff = ov.bid.settings.cutoffScore;

  return (
    <>
      <div className="page-title"><h1>RFP 분석 결과</h1><span className="muted small">목적 → 문제 → 자격·제출 → 과업 → 평가 → 지표 순서</span><Link className="btn sm right" to={`/bids/${bidId}/sources`}>자료 등록</Link></div>
      <div className="mb2"><JobButton bidId={bidId} kind="analyze" label={q.data ? '다시 분석 실행' : '분석 실행'} locked={locked} disabledReason={rfpOk ? null : 'RFP가 등록되지 않았습니다 → 자료 등록에서 RFP를 올려 주세요'} /></div>
      <Async q={q} empty="아직 분석 결과가 없습니다. 「분석 실행」을 누르세요.">
        {(a) => a && <AnalysisBody a={a} bidId={bidId} cutoff={cutoff} locked={locked} edit={setEdit} setState={(id, state) => setState.mutate({ id, state })} f={{ fLevel, setFLevel, fEval, setFEval, fPage, setFPage }} />}
      </Async>
      {edit && <EditModal bidId={bidId} kind={edit.kind} itemId={edit.id} item={edit.item} fields={edit.fields} onClose={() => setEdit(null)} />}
    </>
  );
}

function AnalysisBody({ a, bidId, cutoff, locked, edit, setState, f }: {
  a: AnalysisT; bidId: string; cutoff: number; locked: boolean;
  edit: (e: { kind: AnalysisKind; id: string; item: Record<string, unknown>; fields: FieldDef[] }) => void; setState: (id: string, s: ChecklistState) => void;
  f: { fLevel: string; setFLevel: (v: string) => void; fEval: string; setFEval: (v: string) => void; fPage: string; setFPage: (v: string) => void };
}) {
  const lever = useMemo(() => leverRanking(a.evalItems), [a.evalItems]);
  const reqs = a.requirements.filter((r) => (!f.fLevel || r.level === f.fLevel) && (!f.fEval || r.evalItemId === f.fEval) && (!f.fPage || (f.fPage === 'has' ? r.pageIds.length > 0 : r.pageIds.length === 0)));
  const evalName = (id?: string) => a.evalItems.find((e) => e.id === id)?.name ?? '-';
  const E = (kind: AnalysisKind, item: { id: string }, fields: FieldDef[]) => <button className="btn sm" disabled={locked} onClick={() => edit({ kind, id: item.id, item: item as unknown as Record<string, unknown>, fields })}>수정</button>;
  return (
    <>
      {a.diffs && a.diffs.length > 0 && (
        <Banner tone="info">
          <strong>다시 분석했지만 사람이 고친 {a.diffs.length}개 항목은 덮어쓰지 않았습니다.</strong>
          <ul className="small">{a.diffs.map((d) => <li key={d.kind + d.itemId}>{d.itemId}: 내 수정 「{d.human}」 ↔ 새 분석 「{d.ai}」</li>)}</ul>
        </Banner>
      )}
      <Sec id="purpose" no="①" title="사업 목적" source={a.purpose.source}>
        <div className="row"><strong style={{ fontSize: 16 }}>{a.purpose.text}</strong><button className="btn sm" disabled={locked} onClick={() => edit({ kind: 'purpose', id: 'purpose', item: a.purpose as unknown as Record<string, unknown>, fields: [{ key: 'text', label: '사업 목적(한 문장)', multiline: true }] })}>수정</button></div>
        <div className="mt1"><RfpRefView r={a.purpose.rfpRef} /></div>
      </Sec>

      <Sec id="hot" no="②" title="핵심 관심사 (Hot Button)" source={a.hotButtons[0]?.source}>
        <div className="table-wrap"><table><thead><tr><th>id</th><th>발주처의 문제</th><th>연결 평가항목·지표</th><th>RFP 근거</th><th>출처</th><th /></tr></thead>
          <tbody>{a.hotButtons.map((h) => <tr key={h.id}><td>{h.id}</td><td>{h.text}</td><td className="small">{h.evalItemIds.map(evalName).join(', ')}<br />{h.kpiIds.map((k) => a.kpis.find((x) => x.id === k)?.name).join(', ')}</td><td><RfpRefView r={h.rfpRef} /></td><td><SourceBadge source={h.source} /></td><td>{E('hotButtons', h, [{ key: 'text', label: '내용', multiline: true }])}</td></tr>)}</tbody></table></div>
      </Sec>

      <Sec id="check" no="③" title="자격·제출 체크리스트" source={a.checklists[0]?.source}>
        {(['자격', '제출'] as const).map((k) => (
          <div key={k} className="mb2"><h3 className="mb1">{k} 조건</h3>
            <div className="table-wrap"><table><thead><tr><th>항목</th><th>RFP 근거</th><th>근거 카드</th><th>충족 상태</th></tr></thead>
              <tbody>{a.checklists.filter((c) => c.kind === k).map((c) => (
                <tr key={c.id}><td>{c.text}</td><td><RfpRefView r={c.rfpRef} /></td><td>{(c.cardIds ?? []).map((id) => <CardLink key={id} id={id} />)}</td>
                  <td><div className="row"><Chip tone={STATE_TONE[c.state]}>{STATE_LABEL[c.state]}</Chip><select aria-label={`${c.id} 충족 상태`} value={c.state} onChange={(e) => setState(c.id, e.target.value as ChecklistState)} disabled={locked} style={{ width: 110 }}>{(['met', 'unmet', 'check'] as const).map((s) => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}</select></div></td></tr>))}</tbody></table></div></div>
        ))}
      </Sec>

      <Sec id="req" no="④" title={`요구사항 대응표 (${a.requirements.length}건)`} source={a.requirements[0]?.source}>
        <div className="row mb1">
          <label className="row small">구분 <select aria-label="구분 필터" value={f.fLevel} onChange={(e) => f.setFLevel(e.target.value)} style={{ width: 110 }}><option value="">전체</option>{(['필수', '목표', '우대'] as ReqLevel[]).map((l) => <option key={l}>{l}</option>)}</select></label>
          <label className="row small">평가항목 <select aria-label="평가항목 필터" value={f.fEval} onChange={(e) => f.setFEval(e.target.value)} style={{ width: 160 }}><option value="">전체</option>{a.evalItems.filter((e) => !e.quantitative).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
          <label className="row small">대응 페이지 <select aria-label="대응 페이지 필터" value={f.fPage} onChange={(e) => f.setFPage(e.target.value)} style={{ width: 110 }}><option value="">전체</option><option value="has">있음</option><option value="none">없음</option></select></label>
          <span className="muted small" data-testid="req-count">{reqs.length}건 표시</span>
        </div>
        <div className="table-wrap"><table><thead><tr><th>id</th><th>원문 요구</th><th>구분</th><th>수량</th><th>평가항목</th><th>대응 페이지</th><th>RFP 근거</th><th>출처</th><th /></tr></thead>
          <tbody>{reqs.map((r) => (
            <tr key={r.id}><td className="nowrap">{r.id}</td><td>{r.text}</td><td><Chip tone={r.level === '필수' ? 'primary' : r.level === '목표' ? 'info' : 'neutral'}>{r.level}</Chip></td><td className="small">{r.quantity ?? '-'}</td><td className="small">{evalName(r.evalItemId)}</td>
              <td>{r.pageIds.length ? r.pageIds.map((p) => <Link key={p} to={`/bids/${bidId}/editor/${p}`} className="chip primary">{p}</Link>) : <Chip tone={r.level === '필수' ? 'error' : 'neutral'}>없음</Chip>}</td>
              <td><RfpRefView r={r.rfpRef} /></td><td><SourceBadge source={r.source} /></td><td>{E('requirements', r, [{ key: 'text', label: '원문 요구', multiline: true }, { key: 'quantity', label: '수량' }])}</td></tr>))}</tbody></table></div>
      </Sec>

      <Sec id="eval" no="⑤" title="배점표·등급 구간·득점 레버" source={a.evalItems[0]?.source}>
        <Banner tone="warning">기술점수 <strong>{cutoff}점</strong>(85%) 미만이면 협상적격자에서 제외됩니다. 분량 40쪽 초과 시 -0.5점.</Banner>
        <div className="table-wrap"><table><thead><tr><th>평가항목</th><th>배점</th><th>구분</th><th>세부 평가 내용</th><th>등급 구간</th><th>RFP 근거</th><th /></tr></thead>
          <tbody>{a.evalItems.map((e) => (
            <tr key={e.id}><td>{e.name}{e.isNewThisYear && <> <Chip tone="tertiary">신규</Chip></>}</td><td className="en">{e.points}</td><td><Chip tone={e.quantitative ? 'neutral' : 'primary'}>{e.price ? '가격' : e.quantitative ? '계량' : '비계량'}</Chip></td><td className="small">{e.detail}</td>
              <td className="small nowrap">{e.grades.length ? e.grades.map((g) => <div key={g.name}>{g.name} {g.max}~{g.min}</div>) : '-'}</td><td><RfpRefView r={e.rfpRef} /></td><td>{E('evalItems', e, [{ key: 'detail', label: '세부 평가 내용', multiline: true }])}</td></tr>))}</tbody></table></div>

        <h3 className="mt2 mb1">득점 레버 <span className="muted small">등급 하나 차이의 최대 점수 차 (예: 신규사업 25점 「매우우수」 25~21 ↔ 「우수」 20~16 → 5점)</span></h3>
        <div className="table-wrap"><table aria-label="득점 레버 순위"><thead><tr><th>순위</th><th>평가항목</th><th>배점</th><th>등급 간 최대 점수 차</th><th>이유</th></tr></thead>
          <tbody>
            {lever.filter((l) => !l.fixedOnly).map((l) => <tr key={l.item.id}><td className="en"><strong>{l.rank}</strong></td><td>{l.item.name}</td><td className="en">{l.item.points}</td><td className="en" data-testid={`gap-${l.item.id}`}>{l.gap}점</td><td className="small">{l.reason}</td></tr>)}
            {lever.filter((l) => l.fixedOnly).map((l) => <tr key={l.item.id}><td><Chip tone="neutral">확인만</Chip></td><td>{l.item.name}</td><td className="en">{l.item.points}</td><td>-</td><td className="small">작성으로 바꿀 수 없음, 확인만</td></tr>)}
          </tbody></table></div>
      </Sec>

      <Sec id="kpi" no="⑥" title="성과지표 정의표" source={a.kpis[0]?.source}>
        <div className="table-wrap"><table><thead><tr><th>지표</th><th>목표치</th><th>산식</th><th>분모</th><th>증빙 방법</th><th>RFP 근거</th><th /></tr></thead>
          <tbody>{a.kpis.map((k) => <tr key={k.id}><td>{k.name}<div className="small muted">{k.id}</div></td><td className="en">{k.target}</td><td className="small">{k.formula}</td><td className="small">{k.denominator}</td><td className="small">{k.evidence}</td><td><RfpRefView r={k.rfpRef} /></td><td>{E('kpis', k, [{ key: 'formula', label: '산식', multiline: true }, { key: 'denominator', label: '분모' }])}</td></tr>)}</tbody></table></div>
      </Sec>
    </>
  );
}
