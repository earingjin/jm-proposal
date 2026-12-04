import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { DecisionKind, Bid } from '@jm/shared';
import { api, ApiError } from '../api/client';
import { useMutate } from '../api/hooks';
import { Chip, Field, Modal, fmtDate, fmtTime } from '../components/ui';
import { KIND_TITLE, currentOf } from '../components/decision';
import { JobStatus } from '../components/job';
import { routeFor, SCREENS, STAGE_STATUS_LABEL, STAGES } from '../routes';
import { useBid } from './BidLayout';

const LEVEL = { risk: { label: '위험', tone: 'error' as const }, supplement: { label: '보완', tone: 'warning' as const }, other: { label: '기타', tone: 'neutral' as const } };
const RESULT_TONE = { 승인: 'success', 보류: 'warning', 반려: 'error' } as const;

function EditBid({ bid, onClose }: { bid: Bid; onClose: () => void }) {
  const [f, setF] = useState({ name: bid.name, client: bid.client, deadline: bid.deadline, announceDate: bid.announceDate ?? '' });
  const [err, setErr] = useState<ApiError | null>(null);
  const save = useMutate((b: typeof f) => api.patch(`/bids/${bid.id}`, b), onClose);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="입찰 정보 수정" onClose={onClose}>
      <div className="grid2">
        <Field label="입찰 이름"><input type="text" value={f.name} onChange={set('name')} /></Field>
        <Field label="발주처"><input type="text" value={f.client} onChange={set('client')} /></Field>
        <Field label="마감일"><input type="date" value={f.deadline} onChange={set('deadline')} /></Field>
        <Field label="발표일"><input type="date" value={f.announceDate} onChange={set('announceDate')} /></Field>
      </div>
      {err && <div className="err-text mt1" role="alert">{err.message}</div>}
      <div className="row mt2"><button className="btn primary" onClick={() => { setErr(null); save.mutate(f, { onError: setErr }); }}>저장</button></div>
    </Modal>
  );
}

export default function Overview() {
  const { bidId, ov, locked } = useBid();
  const [edit, setEdit] = useState(false);
  const { bid, decisions } = ov;
  const decisionRows: { kind: DecisionKind; sub?: '제출' | '발표' }[] = [{ kind: 'G1' }, { kind: 'G2' }, { kind: 'G3' }, { kind: 'G4' }, { kind: 'G5', sub: '제출' }, { kind: 'G5', sub: '발표' }];
  return (
    <>
      <div className="page-title">
        <h1>{bid.name}</h1>
        {bid.isSample && <Chip tone="info">내장 예시</Chip>}
        <span className="muted small">{bid.client} · 마감 {fmtDate(bid.deadline)}{bid.announceDate && ` · 발표 ${fmtDate(bid.announceDate)}`}</span>
        <button className="btn sm right" onClick={() => setEdit(true)} disabled={locked}>입찰 정보 수정</button>
      </div>

      <div className="grid2" style={{ gridTemplateColumns: '2fr 1fr' }}>
        <div>
          <section className="card">
            <h2 className="mb1">단계별 진행 상태</h2>
            <div className="grid2">
              {STAGES.map((s) => {
                const st = STAGE_STATUS_LABEL[bid.stageStatus[String(s.n) as '1']];
                const first = SCREENS.find((x) => x.stage === s.n)!;
                return <Link key={s.n} to={routeFor(bidId, first.key)} className="card" style={{ color: 'inherit', textDecoration: 'none' }}><div className="row"><span className="chip primary en">{s.n}</span><strong>{s.label}</strong><Chip tone={st.tone}>{st.text}</Chip></div></Link>;
              })}
            </div>
          </section>
          <section className="card">
            <div className="card-h"><h2>확인 필요 목록</h2><span className="muted small">감점·실격 위험 → 보완 → 기타 순</span></div>
            {ov.attention.length === 0 ? <div className="muted">확인할 항목이 없습니다.</div> : (
              <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                {ov.attention.map((a, i) => <li key={i} className="row mb1"><Chip tone={LEVEL[a.level].tone}>{LEVEL[a.level].label}</Chip><span>{a.text}</span><Link className="btn sm right" to={routeFor(bidId, a.route)}>이동</Link></li>)}
              </ul>
            )}
          </section>
          <section className="card">
            <h2 className="mb1">결정 이력</h2>
            {decisions.history.length === 0 ? <div className="muted">아직 결정이 없습니다.</div> : (
              <div className="table-wrap"><table><thead><tr><th>일시</th><th>종류</th><th>결과</th><th>결정자</th><th>대상 판</th><th>이유</th></tr></thead>
                <tbody>{decisions.history.map((d) => <tr key={d.id}><td className="nowrap">{fmtTime(d.decidedAt)}</td><td>{d.kind}{d.sub && ` (${d.sub})`}</td><td><Chip tone={RESULT_TONE[d.result]}>{d.result}</Chip></td><td>{d.decider}</td><td>{d.targetVersion}</td><td>{d.reason}</td></tr>)}</tbody></table></div>
            )}
          </section>
        </div>
        <div>
          <section className="card">
            <h2 className="mb1">결정 현황</h2>
            <table><tbody>
              {decisionRows.map((r) => {
                const cur = currentOf(decisions, r.kind, r.sub);
                return <tr key={r.kind + (r.sub ?? '')}><td>{KIND_TITLE[r.kind]}{r.sub && ` · ${r.sub}`}</td><td>{cur ? <Chip tone={RESULT_TONE[cur.result]}>{cur.result}</Chip> : <Chip tone="neutral">미결정</Chip>} {decisions.recheck.includes(r.kind) && <Chip tone="warning">⚠ 재확인 필요</Chip>}</td></tr>;
              })}
            </tbody></table>
            <p className="disclaimer small mt1">사내 공식 결재를 대신하지 않습니다.</p>
          </section>
          <section className="card">
            <h2 className="mb1">최근 작업</h2>
            {ov.recentJobs.length === 0 ? <div className="muted">실행한 작업이 없습니다.</div> : <div className="col">{ov.recentJobs.map((j) => <JobStatus key={j.id} job={j} />)}</div>}
          </section>
        </div>
      </div>
      {edit && <EditBid bid={bid} onClose={() => setEdit(false)} />}
    </>
  );
}
