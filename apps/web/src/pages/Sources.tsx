import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { BidSource, Memo, SourceKind } from '@jm/shared';
import { api, ApiError } from '../api/client';
import { useGet, useMutate } from '../api/hooks';
import { Async, Banner, Chip, Field } from '../components/ui';
import { JobButton } from '../components/job';
import { useBid } from './BidLayout';

const STATUS = { pending: { t: '대기', tone: 'neutral' }, done: { t: '완료', tone: 'success' }, partial: { t: '부분', tone: 'warning' }, failed: { t: '실패', tone: 'error' } } as const;
export const hasRfp = (s: BidSource[] | undefined) => !!s?.some((x) => x.kind === 'RFP' && x.status !== 'failed' && x.status !== 'pending');

export default function Sources() {
  const { bidId, locked } = useBid();
  const q = useGet<BidSource[]>(`/bids/${bidId}/sources`);
  const memoQ = useGet<Memo>(`/bids/${bidId}/memo`);
  const [kind, setKind] = useState<SourceKind>('RFP');
  const [over, setOver] = useState(false);
  const [msgs, setMsgs] = useState<{ ok: boolean; text: string }[]>([]);
  const [memo, setMemo] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutate((f: File) => { const fd = new FormData(); fd.append('file', f); fd.append('kind', kind); return api.upload<BidSource>(`/bids/${bidId}/sources`, fd); });
  const saveMemo = useMutate((text: string) => api.put(`/bids/${bidId}/memo`, { text }));

  const addFiles = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      const hwp = f.name.toLowerCase().endsWith('.hwp');
      try { await upload.mutateAsync(f); setMsgs((m) => [...m, { ok: true, text: `${f.name}: 등록했습니다.${hwp ? ' HWP는 추출하지 않습니다. PDF 변환본도 함께 올려 주세요.' : ''}` }]); }
      catch (e) { setMsgs((m) => [...m, { ok: false, text: `${f.name}: ${(e as ApiError).message}` }]); }
    }
  };
  const rfpOk = hasRfp(q.data);
  return (
    <>
      <div className="page-title"><h1>자료 등록</h1><span className="muted small">RFP(필수)와 선택 자료를 올립니다</span></div>
      <Banner tone="warning"><strong>개인정보·가격 원본·실명 자료를 올리지 마세요.</strong> 인력 성명은 마스킹(김**)한 자료만 사용합니다.</Banner>

      <section className="card">
        <div className="row mb1">
          <Field label="자료 종류"><select value={kind} onChange={(e) => setKind(e.target.value as SourceKind)} disabled={locked}>{['RFP', '공고문', '과업지시서', '기타'].map((k) => <option key={k}>{k}</option>)}</select></Field>
        </div>
        <div className={`drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (!locked) void addFiles(e.dataTransfer.files); }}>
          <p>파일을 여기로 끌어다 놓거나</p>
          <button className="btn primary" onClick={() => input.current?.click()} disabled={locked}>파일 선택</button>
          <input ref={input} type="file" multiple hidden data-testid="file-input" onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ''; }} />
          <p className="small muted mt1">PDF · DOCX · PPTX · HWP, 파일당 최대 30MB. HWP는 추출하지 않으므로 <strong>PDF 변환본도 함께 올려 주세요</strong>.</p>
        </div>
        {msgs.length > 0 && <ul className="small" aria-live="polite">{msgs.slice(-5).map((m, i) => <li key={i} className={m.ok ? 'ok-text' : 'err-text'}>{m.text}</li>)}</ul>}
      </section>

      <section className="card">
        <h2 className="mb1">자료 목록</h2>
        <Async q={q} empty="등록된 자료가 없습니다. RFP를 올려 주세요.">
          {(list) => (
            <div className="table-wrap"><table><thead><tr><th>파일</th><th>종류</th><th>판</th><th>쪽수</th><th>추출 상태</th><th>비고</th></tr></thead>
              <tbody>{list.map((s) => (
                <tr key={s.id}><td>{s.fileName}</td><td>{s.kind}</td><td>{s.edition}</td><td>{s.pageCount ?? '-'}</td>
                  <td><Chip tone={STATUS[s.status].tone}>{STATUS[s.status].t}</Chip>
                    {s.status === 'partial' && <details><summary>미추출 쪽 {s.missingPages.length}개</summary><span className="small">{s.missingPages.map((p) => `${p}쪽`).join(', ')} — 이미지로만 된 쪽은 「미추출」로 표시하고 다른 값으로 채우지 않습니다</span></details>}</td>
                  <td className="small">{s.note}</td></tr>))}</tbody></table></div>
          )}
        </Async>
      </section>

      <section className="card">
        <div className="card-h"><h2>담당자 메모</h2><span className="muted small">현장 정보·경쟁 상황·하고 싶은 전략 — 저장하면 적합도 판정의 「경쟁 상황」 칸에 이어집니다</span></div>
        <textarea rows={4} aria-label="담당자 메모" value={memo ?? memoQ.data?.text ?? ''} onChange={(e) => setMemo(e.target.value)} disabled={locked} placeholder="예: 현 수행기관은 ○○, 예상 경쟁사는 …" />
        <div className="row mt1"><button className="btn" disabled={memo === null || locked || saveMemo.isPending} onClick={() => saveMemo.mutate(memo ?? '', { onSuccess: () => setMemo(null) })}>메모 저장</button>{saveMemo.isSuccess && memo === null && <span className="ok-text">저장했습니다</span>}</div>
      </section>

      <section className="card">
        <h2 className="mb1">분석 실행</h2>
        <JobButton bidId={bidId} kind="analyze" label="분석 실행" locked={locked} disabledReason={rfpOk ? null : 'RFP가 등록되지 않았습니다. 위에서 RFP를 올려 주세요'} />
        <div className="mt1"><Link to={`/bids/${bidId}/analysis`}>분석 결과 보기 →</Link></div>
      </section>
    </>
  );
}
