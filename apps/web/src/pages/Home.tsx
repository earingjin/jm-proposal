import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isImminent, daysUntil } from '@jm/shared';
import type { Bid, BidListItem } from '@jm/shared';
import { api, ApiError } from '../api/client';
import { useGet, useMutate } from '../api/hooks';
import { Async, Chip, Field, Modal, fmtDate } from '../components/ui';
import { STAGE_STATUS_LABEL, STAGES } from '../routes';

function NewBidModal({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', client: '', rfpYear: String(new Date().getFullYear()), deadline: '', announceDate: '' });
  const [err, setErr] = useState<ApiError | null>(null);
  const create = useMutate((b: typeof f) => api.post<Bid>('/bids', b), (b) => { onClose(); nav(`/bids/${b.id}/sources`); });
  const fe = err?.fields ?? {};
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="새 입찰 만들기" onClose={onClose}>
      <div className="grid2">
        <Field label="입찰 이름 (필수)" error={fe.name}><input type="text" value={f.name} onChange={set('name')} /></Field>
        <Field label="발주처"><input type="text" value={f.client} onChange={set('client')} /></Field>
        <Field label="RFP 판(연도)"><input type="text" value={f.rfpYear} onChange={set('rfpYear')} /></Field>
        <Field label="마감일 (필수)" error={fe.deadline}><input type="date" value={f.deadline} onChange={set('deadline')} /></Field>
        <Field label="발표일"><input type="date" value={f.announceDate} onChange={set('announceDate')} /></Field>
      </div>
      {err && !Object.keys(fe).length && <div className="err-text mt1" role="alert">{err.message}</div>}
      {err && Object.keys(fe).length > 0 && <div className="err-text mt1" role="alert">저장되지 않았습니다. 이름과 마감일을 입력하세요.</div>}
      <div className="row mt2"><button className="btn primary" disabled={create.isPending} onClick={() => { setErr(null); create.mutate(f, { onError: setErr }); }}>저장</button><button className="btn" onClick={onClose}>취소</button></div>
    </Modal>
  );
}

export default function Home() {
  const nav = useNavigate();
  const q = useGet<BidListItem[]>('/bids');
  const [creating, setCreating] = useState(false);
  const sample = useMutate(() => api.post<Bid>('/bids/sample'), (b) => nav(`/bids/${b.id}/analysis`));
  const last = localStorage.getItem('jm-last-route');
  return (
    <>
      <div className="page-title">
        <h1>입찰 목록</h1>
        <span className="right" />
        <button className="btn primary" onClick={() => sample.mutate(undefined)} disabled={sample.isPending}>예시자료로 시작</button>
        <button className="btn" onClick={() => setCreating(true)}>새 입찰</button>
      </div>
      {sample.isError && <div className="err-text mb2" role="alert">{sample.error.message}</div>}
      {last && last !== '/' && <div className="muted small mb2">마지막으로 열었던 화면: <Link to={last}>{last}</Link></div>}
      <Async q={q} empty={<div><p><strong>아직 입찰이 없습니다.</strong></p><p>「예시자료로 시작」을 누르면 2026 관광일자리센터 예시 입찰이 만들어집니다. 파일 등록은 필요 없습니다.</p></div>}>
        {(bids) => (
          <div className="table-wrap">
            <table>
              <thead><tr><th>입찰</th><th>발주처</th><th>마감일</th><th>현재 단계</th><th>다음 할 일</th><th /></tr></thead>
              <tbody>
                {bids.map((b) => {
                  const imminent = isImminent(b.deadline);
                  const left = daysUntil(b.deadline);
                  const st = STAGE_STATUS_LABEL[b.stageStatus[String(b.stage) as '1']] ?? STAGE_STATUS_LABEL.waiting;
                  return (
                    <tr key={b.id}>
                      <td><Link to={`/bids/${b.id}`}><strong>{b.name}</strong></Link> {b.isSample && <Chip tone="info">내장 예시</Chip>}</td>
                      <td>{b.client || '-'}</td>
                      <td className="nowrap">{fmtDate(b.deadline)} {imminent && <Chip tone="error">마감임박 D-{left}</Chip>} {left < 0 && <Chip tone="neutral">마감 지남</Chip>}</td>
                      <td className="nowrap">{b.closed ? <Chip tone="neutral">종료</Chip> : <><span className="en">{b.stage}</span> {STAGES[b.stage - 1].label} <Chip tone={st.tone}>{st.text}</Chip></>}</td>
                      <td>{b.nextLabel}</td>
                      <td><Link className="btn sm" to={`/bids/${b.id}`}>열기</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Async>
      {creating && <NewBidModal onClose={() => setCreating(false)} />}
    </>
  );
}
